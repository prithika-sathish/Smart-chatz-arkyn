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
    // Track this specific message as streaming
    setStreamingMessageIds(prev => new Set([...prev, assistantId]));

    try {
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
          model: allModels || model, // Send all models for task parsing context
          currentModel: model, // This specific request is for this model
          folderId,
          chatId,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errorMessage = errorData.error || 'Failed to get response';
        console.error(`API error for ${model}:`, response.status, errorMessage);
        
        if (response.status === 401) {
          toast.error(`Invalid API key for ${model}. Please check your configuration.`, { duration: 8000 });
        } else if (response.status === 429) {
          toast.error(`${model}: Rate limit exceeded. Please wait or try a different model.`, { duration: 5000 });
        } else if (response.status === 402) {
          toast.error(`${model}: ${errorMessage}`, { duration: 8000 });
        } else {
          toast.error(`${model}: ${errorMessage}`);
        }
        
        setMessages(prev => prev.filter(m => m.id !== assistantId));
        return null;
      }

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
            
            // Check for context_used event from backend
            if (parsed.type === 'context_used') {
              setUsedFolderMemoryIds(parsed.folderMemoryIds || []);
              setUsedDocuments(parsed.documentsUsed || []);
              console.log(`[useChat] Context used - memories: ${parsed.folderMemoryIds?.length || 0}, docs: ${parsed.documentsUsed?.length || 0}`);
              continue;
            }
            
            // Check for usage event from backend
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

      // Save to DB with token usage
      const savedMsg = await saveMessage('assistant', assistantContent, model, parentMessageId, tokenUsage?.total_tokens);
      
      // Update local state with tokens
      if (savedMsg && tokenUsage) {
        setMessages(prev => prev.map(m => 
          m.id === assistantId ? { ...m, id: savedMsg.id, tokens_used: tokenUsage!.total_tokens } : m
        ));
      }

      // Trigger automatic memory extraction (fire and forget)
      if (folderId && assistantContent.length > 100) {
        triggerMemoryExtraction(folderId, chatId, [...previousMessages, userMessage], assistantContent, model);
      }
      
      return assistantContent;

    } catch (error: any) {
      if (error.name === 'AbortError') {
        console.log('Request aborted for model:', model);
      } else {
        console.error('Error streaming:', error);
        toast.error(`Failed to get response from ${model}`);
        setMessages(prev => prev.filter(m => m.id !== assistantId));
      }
      return null;
    } finally {
      abortControllersRef.current.delete(assistantId);
      setStreamingModels(prev => prev.filter(m => m !== model));
      // Remove this message from streaming set
      setStreamingMessageIds(prev => {
        const next = new Set(prev);
        next.delete(assistantId);
        return next;
      });
    }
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

    // Add user message with temporary ID
    const tempUserMsgId = crypto.randomUUID();
    const userMessage: Message = {
      id: tempUserMsgId,
      role: 'user',
      content,
      created_at: new Date().toISOString(),
    };
    setMessages(prev => [...prev, userMessage]);

    // Save user message to DB and get actual ID
    const savedUserMsg = await saveMessage('user', content);
    if (!savedUserMsg) {
      toast.error('Failed to save message');
      setIsLoading(false);
      setIsStreaming(false);
      return;
    }
    
    const userMsgId = savedUserMsg.id;
    console.log('[useChat] User message saved with ID:', userMsgId);
    
    // Update the temp ID to the real one in state
    setMessages(prev => prev.map(m => 
      m.id === tempUserMsgId ? { ...m, id: userMsgId } : m
    ));
    userMessage.id = userMsgId; // Update for streaming context

    // Create placeholders for ALL assistant messages at once
    const assistantPlaceholders: Message[] = modelList.map(model => ({
      id: crypto.randomUUID(),
      role: 'assistant' as const,
      content: '',
      model,
      created_at: new Date().toISOString(),
      parent_message_id: userMsgId,
    }));

    console.log('[useChat] Created', assistantPlaceholders.length, 'assistant placeholders for models:', modelList);
    console.log('[useChat] Placeholders:', assistantPlaceholders.map(p => ({ id: p.id, model: p.model, parent: p.parent_message_id })));
    
    // Add all placeholders at once
    setMessages(prev => [...prev, ...assistantPlaceholders]);

    // Get previous messages for context (excluding our new user msg and placeholders)
    const previousMessages = messages;

    // Stream all responses in parallel - use Promise.allSettled to handle failures
    console.log('[useChat] Starting parallel streams for', modelList.length, 'models');
    const results = await Promise.allSettled(
      assistantPlaceholders.map((placeholder, index) =>
        streamResponse(
          userMessage,
          modelList[index],
          placeholder.id,
          previousMessages,
          userMsgId,
          modelList // Pass all models for task routing context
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

  // Helper to detect mentioned models from user message content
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
    // Match model mentions: @gpt, gpt:, hey grok, grok tell me, etc.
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

    // Find the user message this was a response to
    const targetMessage = messages[messageIndex];
    let userMessageIndex = messageIndex - 1;
    
    // If it has a parent_message_id, find that message
    if (targetMessage.parent_message_id) {
      userMessageIndex = messages.findIndex(m => m.id === targetMessage.parent_message_id);
    } else {
      // Otherwise find the last user message before this one
      while (userMessageIndex >= 0 && messages[userMessageIndex].role !== 'user') {
        userMessageIndex--;
      }
    }

    if (userMessageIndex < 0) return;

    const userMessage = messages[userMessageIndex];
    const previousMessages = messages.slice(0, userMessageIndex);

    // Find sibling assistant responses that share this parent user message
    const siblingResponses = messages.filter(m => 
      m.role === 'assistant' && m.parent_message_id === userMessage.id
    );
    
    // Get models from siblings
    let allModelsInRequest = siblingResponses
      .map(m => m.model)
      .filter((m): m is string => !!m);
    
    // FALLBACK: If siblings don't give us enough context (e.g., after regeneration),
    // parse the user message content to detect mentioned models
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

    // Create new placeholder
    const assistantId = crypto.randomUUID();
    setMessages(prev => [...prev, {
      id: assistantId,
      role: 'assistant',
      content: '',
      model,
      created_at: new Date().toISOString(),
      parent_message_id: userMessage.id,
    }]);

    // Pass allModelsInRequest so backend can properly parse task routing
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
  };
};
