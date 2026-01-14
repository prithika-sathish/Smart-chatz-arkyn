import { useState, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
  created_at: string;
  parent_message_id?: string | null;
  tokens_used?: number;
}

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chat`;
const EXTRACT_MEMORY_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/extract-memory`;

// Retry configuration
const MAX_RETRIES = 3;
const RETRY_DELAYS = [1000, 2000, 4000]; // Exponential backoff in ms

// Response cache entry type
interface CachedResponse {
  content: string;
  model: string;
  parentId: string;
  timestamp: number;
}

export const useChat = (chatId: string, folderId?: string) => {
  const { session } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingModels, setStreamingModels] = useState<string[]>([]);
  const [streamingMessageIds, setStreamingMessageIds] = useState<Set<string>>(new Set());
  const [isExtractingMemory, setIsExtractingMemory] = useState(false);
  const [usedFolderMemoryIds, setUsedFolderMemoryIds] = useState<string[]>([]);
  const [usedDocuments, setUsedDocuments] = useState<string[]>([]);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const regeneratingIdRef = useRef<string | null>(null);
  
  // Response cache - stores last successful response per model+parent combination
  const responseCacheRef = useRef<Map<string, CachedResponse>>(new Map());

  // Trigger automatic memory extraction in the background
  const triggerMemoryExtraction = useCallback((
    targetFolderId: string,
    targetChatId: string,
    previousMessages: Message[],
    assistantResponse: string,
    model: string
  ) => {
    if (!session?.access_token) return;
    
    // Fire and forget - but track state for UI
    setIsExtractingMemory(true);
    fetch(EXTRACT_MEMORY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        folderId: targetFolderId,
        chatId: targetChatId,
        messages: previousMessages.slice(-8).map(m => ({ role: m.role, content: m.content })),
        assistantResponse,
        model,
      }),
    }).then(res => {
      if (res.ok) {
        console.log('[useChat] Memory extraction triggered successfully');
      } else {
        console.log('[useChat] Memory extraction response:', res.status);
      }
    }).catch(err => {
      console.log('[useChat] Memory extraction error (non-critical):', err);
    }).finally(() => {
      setIsExtractingMemory(false);
    });
  }, [session?.access_token]);

  const loadMessages = useCallback(async () => {
    if (!chatId) return;
    
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('chat_id', chatId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error loading messages:', error);
      toast.error('Failed to load messages');
      return;
    }

    setMessages(data?.map(m => ({
      id: m.id,
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
      model: m.model || undefined,
      created_at: m.created_at,
      parent_message_id: m.parent_message_id,
      tokens_used: m.tokens_used || undefined,
    })) || []);
  }, [chatId]);

  const saveMessage = async (
    role: 'user' | 'assistant', 
    content: string, 
    model?: string,
    parentMessageId?: string,
    tokensUsed?: number
  ) => {
    const { data, error } = await supabase
      .from('messages')
      .insert({
        chat_id: chatId,
        user_id: session?.user?.id,
        role,
        content,
        model,
        parent_message_id: parentMessageId || null,
        tokens_used: tokensUsed || null,
      })
      .select()
      .single();

    if (error) {
      console.error('Error saving message:', error);
      return null;
    }

    return data;
  };

  const updateMessageTokens = async (messageId: string, tokensUsed: number) => {
    const { error } = await supabase
      .from('messages')
      .update({ tokens_used: tokensUsed })
      .eq('id', messageId);

    if (error) {
      console.error('Error updating message tokens:', error);
    }
  };

  // Helper to show error state in message instead of deleting
  const showErrorState = (assistantId: string, model: string, attempts: number) => {
    setMessages(prev => prev.map(m => 
      m.id === assistantId 
        ? { 
            ...m, 
            content: `⚠️ Failed to get response from ${model} after ${attempts} attempt${attempts > 1 ? 's' : ''}. Click retry to try again.`
          }
        : m
    ));
  };

  const streamResponse = async (
    userMessage: Message,
    model: string,
    assistantId: string,
    previousMessages: Message[],
    parentMessageId?: string,
    allModels?: string[]
  ) => {
    const controller = new AbortController();
    abortControllersRef.current.set(assistantId, controller);
    setStreamingModels(prev => [...prev, model]);
    setStreamingMessageIds(prev => new Set([...prev, assistantId]));

    let lastError: Error | null = null;
    let attempt = 0;

    // Retry loop with exponential backoff
    while (attempt < MAX_RETRIES) {
      try {
        console.log(`[streamResponse] Attempt ${attempt + 1}/${MAX_RETRIES} for ${model}`);
        
        const response = await fetch(CHAT_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session!.access_token}`,
          },
          body: JSON.stringify({
            messages: [...previousMessages, userMessage].map(m => ({
              role: m.role,
              content: m.content,
            })),
            model: allModels || model,
            currentModel: model,
            folderId,
            chatId,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          const errorMessage = errorData.error || 'Failed to get response';
          console.error(`API error for ${model}:`, response.status, errorMessage);
          
          // 4xx errors - don't retry (client errors are permanent)
          if (response.status >= 400 && response.status < 500) {
            if (response.status === 401) {
              toast.error(`Invalid API key for ${model}. Please check your configuration.`, { duration: 8000 });
            } else if (response.status === 429) {
              toast.error(`${model}: Rate limit exceeded. Please wait or try a different model.`, { duration: 5000 });
            } else if (response.status === 402) {
              toast.error(`${model}: ${errorMessage}`, { duration: 8000 });
            } else {
              toast.error(`${model}: ${errorMessage}`);
            }
            
            // Show error state instead of deleting
            showErrorState(assistantId, model, attempt + 1);
            return null;
          }
          
          // 5xx errors - retry
          throw new Error(`Server error ${response.status}: ${errorMessage}`);
        }

        // Success - process the stream
        const reader = response.body?.getReader();
        if (!reader) throw new Error('No response body');

        const decoder = new TextDecoder();
        let assistantContent = '';
        let textBuffer = '';
        let tokenUsage: { prompt_tokens: number; completion_tokens: number; total_tokens: number } | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          textBuffer += decoder.decode(value, { stream: true });

          let newlineIndex: number;
          while ((newlineIndex = textBuffer.indexOf('\n')) !== -1) {
            let line = textBuffer.slice(0, newlineIndex);
            textBuffer = textBuffer.slice(newlineIndex + 1);

            if (line.endsWith('\r')) line = line.slice(0, -1);
            if (line.startsWith(':') || line.trim() === '') continue;
            if (!line.startsWith('data: ')) continue;

            const jsonStr = line.slice(6).trim();
            if (jsonStr === '[DONE]') break;

            try {
              const parsed = JSON.parse(jsonStr);
              
              if (parsed.type === 'context_used') {
                setUsedFolderMemoryIds(parsed.folderMemoryIds || []);
                setUsedDocuments(parsed.documentsUsed || []);
                console.log(`[useChat] Context used - memories: ${parsed.folderMemoryIds?.length || 0}, docs: ${parsed.documentsUsed?.length || 0}`);
                continue;
              }
              
              if (parsed.type === 'usage' && parsed.usage) {
                tokenUsage = parsed.usage;
                console.log(`[useChat] Received token usage for ${model}:`, tokenUsage);
                continue;
              }
              
              const content = parsed.choices?.[0]?.delta?.content;
              if (content) {
                assistantContent += content;
                setMessages(prev => prev.map(m => 
                  m.id === assistantId ? { ...m, content: assistantContent } : m
                ));
              }
            } catch {
              textBuffer = line + '\n' + textBuffer;
              break;
            }
          }
        }

        // Success! Save to DB with token usage
        const savedMsg = await saveMessage('assistant', assistantContent, model, parentMessageId, tokenUsage?.total_tokens);
        
        if (savedMsg && tokenUsage) {
          setMessages(prev => prev.map(m => 
            m.id === assistantId ? { ...m, id: savedMsg.id, tokens_used: tokenUsage!.total_tokens } : m
          ));
        }

        // Cache successful response
        if (assistantContent && parentMessageId) {
          const cacheKey = `${model}-${parentMessageId}`;
          responseCacheRef.current.set(cacheKey, {
            content: assistantContent,
            model,
            parentId: parentMessageId,
            timestamp: Date.now(),
          });
          console.log(`[useChat] Cached response for ${model}`);
        }

        // Trigger automatic memory extraction
        if (folderId && assistantContent.length > 0) {
          triggerMemoryExtraction(folderId, chatId, [...previousMessages, userMessage], assistantContent, model);
        }
        
        return assistantContent;

      } catch (error: any) {
        if (error.name === 'AbortError') {
          console.log('Request aborted for model:', model);
          // On abort, show error state instead of deleting
          showErrorState(assistantId, model, attempt + 1);
          return null;
        }
        
        lastError = error;
        attempt++;
        
        if (attempt < MAX_RETRIES) {
          const delay = RETRY_DELAYS[attempt - 1];
          console.log(`[streamResponse] Retry ${attempt}/${MAX_RETRIES} for ${model} in ${delay}ms - Error: ${error.message}`);
          
          // Update message to show retry status
          setMessages(prev => prev.map(m => 
            m.id === assistantId 
              ? { ...m, content: `⏳ Retrying... (attempt ${attempt + 1}/${MAX_RETRIES})` }
              : m
          ));
          
          await new Promise(r => setTimeout(r, delay));
        }
      }
    }

    // All retries exhausted - show error state
    console.error(`[streamResponse] All ${MAX_RETRIES} retries failed for ${model}:`, lastError?.message);
    toast.error(`Failed to get response from ${model} after ${MAX_RETRIES} attempts`);
    showErrorState(assistantId, model, MAX_RETRIES);
    
    // Cleanup
    abortControllersRef.current.delete(assistantId);
    setStreamingModels(prev => prev.filter(m => m !== model));
    setStreamingMessageIds(prev => {
      const next = new Set(prev);
      next.delete(assistantId);
      return next;
    });
    
    return null;
  };

  // Send message to multiple models simultaneously
  const sendMessage = async (content: string, models: string | string[] = 'gpt-4o') => {
    if (!content.trim() || !session) return;

    const modelList = Array.isArray(models) ? models : [models];
    console.log('[useChat] sendMessage called with models:', modelList);
    console.log('[useChat] Number of models:', modelList.length);
    
    if (modelList.length === 0) {
      toast.error('Please select at least one model');
      return;
    }

    setIsLoading(true);
    setIsStreaming(true);

    const tempUserMsgId = crypto.randomUUID();
    const userMessage: Message = {
      id: tempUserMsgId,
      role: 'user',
      content,
      created_at: new Date().toISOString(),
    };
    setMessages(prev => [...prev, userMessage]);

    const savedUserMsg = await saveMessage('user', content);
    if (!savedUserMsg) {
      toast.error('Failed to save message');
      setIsLoading(false);
      setIsStreaming(false);
      return;
    }
    
    const userMsgId = savedUserMsg.id;
    console.log('[useChat] User message saved with ID:', userMsgId);
    
    setMessages(prev => prev.map(m => 
      m.id === tempUserMsgId ? { ...m, id: userMsgId } : m
    ));
    userMessage.id = userMsgId;

    const assistantPlaceholders: Message[] = modelList.map(model => ({
      id: crypto.randomUUID(),
      role: 'assistant' as const,
      content: '',
      model,
      created_at: new Date().toISOString(),
      parent_message_id: userMsgId,
    }));

    console.log('[useChat] Created', assistantPlaceholders.length, 'assistant placeholders for models:', modelList);
    setMessages(prev => [...prev, ...assistantPlaceholders]);

    const previousMessages = messages;

    console.log('[useChat] Starting parallel streams for', modelList.length, 'models');
    const results = await Promise.allSettled(
      assistantPlaceholders.map((placeholder, index) =>
        streamResponse(
          userMessage,
          modelList[index],
          placeholder.id,
          previousMessages,
          userMsgId,
          modelList
        )
      )
    );
    
    console.log('[useChat] Stream results:', results.map((r, i) => ({
      model: modelList[i],
      status: r.status,
      value: r.status === 'fulfilled' ? (r.value ? 'success' : 'null') : 'rejected'
    })));

    setIsLoading(false);
    setIsStreaming(false);
  };

  const detectMentionedModels = (content: string): string[] => {
    const aliases: Record<string, string> = {
      'gpt': 'gpt-4o', 'gpt-4o': 'gpt-4o', 'gpt-4o-mini': 'gpt-4o-mini',
      'chatgpt': 'gpt-4o', 'openai': 'gpt-4o',
      'gemini': 'gemini-2.0-flash', 'gemini-2.0-flash': 'gemini-2.0-flash',
      'gemini-1.5-pro': 'gemini-1.5-pro', 'google': 'gemini-2.0-flash',
      'grok': 'grok-3', 'grok-3': 'grok-3', 'grok-3-mini': 'grok-3-mini', 'xai': 'grok-3',
      'sonar': 'sonar', 'sonar-pro': 'sonar-pro', 'perplexity': 'sonar'
    };
    
    const found = new Set<string>();
    const pattern = /(?:@|hey\s+)?(gpt(?:-4o(?:-mini)?)?|chatgpt|openai|gemini(?:-2\.0-flash|-1\.5-pro)?|google|grok(?:-3(?:-mini)?)?|xai|sonar(?:-pro)?|perplexity)(?:\s*[,:.]|\s+)/gi;
    
    for (const match of content.matchAll(pattern)) {
      const alias = match[1].toLowerCase();
      if (aliases[alias]) {
        found.add(aliases[alias]);
      }
    }
    
    return Array.from(found);
  };

  const regenerate = async (messageId: string, model: string) => {
    regeneratingIdRef.current = messageId;
    
    const messageIndex = messages.findIndex(m => m.id === messageId);
    if (messageIndex === -1) return;

    const targetMessage = messages[messageIndex];
    let userMessageIndex = messageIndex - 1;
    
    if (targetMessage.parent_message_id) {
      userMessageIndex = messages.findIndex(m => m.id === targetMessage.parent_message_id);
    } else {
      while (userMessageIndex >= 0 && messages[userMessageIndex].role !== 'user') {
        userMessageIndex--;
      }
    }

    if (userMessageIndex < 0) return;

    const userMessage = messages[userMessageIndex];
    const previousMessages = messages.slice(0, userMessageIndex);

    // Cache the current response before deleting (for potential restoration)
    const currentContent = targetMessage.content;
    if (currentContent && !currentContent.startsWith('⚠️') && !currentContent.startsWith('⏳')) {
      const cacheKey = `${model}-${userMessage.id}`;
      responseCacheRef.current.set(cacheKey, {
        content: currentContent,
        model: targetMessage.model || model,
        parentId: userMessage.id,
        timestamp: Date.now(),
      });
      console.log(`[regenerate] Cached previous response for ${model} before retry`);
    }

    const siblingResponses = messages.filter(m => 
      m.role === 'assistant' && m.parent_message_id === userMessage.id
    );
    
    let allModelsInRequest = siblingResponses
      .map(m => m.model)
      .filter((m): m is string => !!m);
    
    if (allModelsInRequest.length <= 1) {
      const mentionedModels = detectMentionedModels(userMessage.content);
      if (mentionedModels.length > 1) {
        allModelsInRequest = mentionedModels;
        console.log('[regenerate] Detected models from user message:', allModelsInRequest);
      }
    }
    
    console.log('[regenerate] All models in request:', allModelsInRequest);

    // Remove the old assistant message from UI and DB
    setMessages(prev => prev.filter(m => m.id !== messageId));
    await supabase.from('messages').delete().eq('id', messageId);

    setIsLoading(true);
    setIsStreaming(true);

    const assistantId = crypto.randomUUID();
    setMessages(prev => [...prev, {
      id: assistantId,
      role: 'assistant',
      content: '',
      model,
      created_at: new Date().toISOString(),
      parent_message_id: userMessage.id,
    }]);

    await streamResponse(
      userMessage,
      model,
      assistantId,
      previousMessages,
      userMessage.id,
      allModelsInRequest.length > 1 ? allModelsInRequest : undefined
    );

    setIsLoading(false);
    setIsStreaming(false);
    regeneratingIdRef.current = null;
  };

  // Restore a previously cached response
  const restorePreviousResponse = async (model: string, parentMessageId: string): Promise<boolean> => {
    const cacheKey = `${model}-${parentMessageId}`;
    const cached = responseCacheRef.current.get(cacheKey);
    
    if (!cached) {
      console.log(`[restorePreviousResponse] No cache found for ${cacheKey}`);
      toast.error('No previous response available to restore');
      return false;
    }
    
    // Find and remove any error message for this model/parent
    setMessages(prev => {
      const filtered = prev.filter(m => 
        !(m.role === 'assistant' && 
          m.model === model && 
          m.parent_message_id === parentMessageId && 
          (m.content.startsWith('⚠️') || m.content.startsWith('⏳')))
      );
      
      const restoredId = crypto.randomUUID();
      return [...filtered, {
        id: restoredId,
        role: 'assistant' as const,
        content: cached.content,
        model: cached.model,
        created_at: new Date().toISOString(),
        parent_message_id: cached.parentId,
      }];
    });
    
    // Save restored message to DB
    await saveMessage('assistant', cached.content, cached.model, cached.parentId);
    
    console.log(`[restorePreviousResponse] Restored cached response for ${model}`);
    toast.success('Previous response restored');
    return true;
  };

  const stopStreaming = () => {
    abortControllersRef.current.forEach(controller => controller.abort());
    abortControllersRef.current.clear();
  };

  return {
    messages,
    isLoading,
    isStreaming,
    streamingModels,
    streamingMessageIds,
    isExtractingMemory,
    usedFolderMemoryIds,
    usedDocuments,
    loadMessages,
    sendMessage,
    regenerate,
    stopStreaming,
    setMessages,
    restorePreviousResponse,
  };
};
