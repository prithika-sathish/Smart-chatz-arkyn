import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface DocumentContextResult {
  context: string;
  chunkIds: string[];
}

interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

interface ModelTask {
  model: string;
  task: string;
}

const MAX_CONTEXT_CHARS = 24000; // Increased for better document coverage
const MAX_CHUNKS = 30; // Increased for semantic search
const EMBEDDING_MODEL = 'text-embedding-3-small';

function getProviderFromModel(model: string): 'openai' | 'google' | 'xai' | 'perplexity' {
  if (model.startsWith('gpt')) return 'openai';
  if (model.startsWith('gemini')) return 'google';
  if (model.startsWith('grok')) return 'xai';
  if (model.startsWith('sonar')) return 'perplexity';
  return 'openai'; // default
}

function extractKeywords(text: string): string[] {
  const stopWords = new Set(['the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'but', 'in', 'with', 'to', 'for', 'of', 'it', 'this', 'that', 'what', 'how', 'why', 'when', 'where', 'who', 'can', 'will', 'do', 'does', 'did', 'have', 'has', 'had', 'be', 'been', 'being', 'are', 'was', 'were', 'would', 'could', 'should', 'may', 'might', 'must', 'shall', 'about', 'from', 'into', 'through', 'during', 'before', 'after', 'above', 'below', 'between', 'under', 'again', 'further', 'then', 'once', 'here', 'there', 'all', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just', 'also', 'now', 'me', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'i', 'you', 'he', 'she', 'we', 'they', 'tell', 'give', 'get', 'make', 'know', 'think', 'take', 'see', 'come', 'want', 'look', 'use', 'find', 'go', 'say']);
  
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !stopWords.has(word))
    .slice(0, 8);
}

// Parse user prompt to extract model-specific tasks
// Supports patterns like: "@gpt do X @grok do Y", "GPT: X, Grok: Y", "grok tell me X, perplexity check Y"
function parseModelTasks(userMessage: string, models: string[]): Map<string, string> {
  const modelTasks = new Map<string, string>();
  
  // Model aliases to actual model names
  const modelAliases: Record<string, string[]> = {
    'gpt-4o': ['gpt', 'chatgpt', 'openai'],
    'gpt-4o-mini': ['gpt', 'chatgpt', 'openai'],
    'gemini-2.0-flash': ['gemini', 'google'],
    'gemini-1.5-pro': ['gemini', 'google'],
    'grok-3': ['grok', 'xai'],
    'grok-3-mini': ['grok', 'xai'],
    'sonar': ['sonar', 'perplexity'],
    'sonar-pro': ['sonar', 'perplexity'],
  };
  
  // Build reverse lookup: alias -> model (only for models in the current request)
  const aliasToModel: Record<string, string> = {};
  for (const model of models) {
    const aliases = modelAliases[model] || [];
    for (const alias of aliases) {
      aliasToModel[alias.toLowerCase()] = model;
    }
  }
  
  // All known model aliases for pattern matching
  const allAliases = 'gpt|chatgpt|openai|gemini|google|grok|xai|sonar|perplexity';
  
  // Enhanced pattern for natural language:
  // Matches: "@gpt write X", "gpt: do X", "grok tell me X", "perplexity, check Y"
  // Also handles: "hey grok", casual commas, periods between tasks
  // Uses lookahead to find task boundaries (next model mention or end of string)
  const pattern = new RegExp(
    `(?:^|[,;.]\\s*|\\s+)(?:hey\\s+)?@?(${allAliases})\\s*[,:.]?\\s+(.+?)(?=(?:[,;.]\\s*|\\s+)(?:hey\\s+)?@?(?:${allAliases})\\s|$)`,
    'gi'
  );
  
  const matches = [...userMessage.matchAll(pattern)];
  
  console.log('[parseModelTasks] Input:', userMessage);
  console.log('[parseModelTasks] Models in request:', models);
  console.log('[parseModelTasks] Matches found:', matches.length);
  
  for (const match of matches) {
    const alias = match[1].toLowerCase();
    const task = match[2]?.trim();
    
    console.log('[parseModelTasks] Match:', { alias, task });
    
    if (!task) continue;
    
    const targetModel = aliasToModel[alias];
    if (targetModel) {
      modelTasks.set(targetModel, task);
      console.log('[parseModelTasks] Assigned:', targetModel, '->', task);
    }
  }
  
  // If we found tasks, mark unmentioned models with a special flag
  if (modelTasks.size > 0) {
    for (const model of models) {
      if (!modelTasks.has(model)) {
        // Model wasn't specifically addressed - give it a note
        modelTasks.set(model, `[NO_SPECIFIC_TASK]`);
      }
    }
    return modelTasks;
  }
  
  // No model-specific tasks found - all models get the same message
  for (const model of models) {
    modelTasks.set(model, userMessage);
  }
  
  return modelTasks;
}

// Generate embedding for a query using OpenAI
async function generateQueryEmbedding(text: string): Promise<number[] | null> {
  const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
  if (!OPENAI_API_KEY) {
    console.log('[generateQueryEmbedding] No OpenAI API key');
    return null;
  }

  try {
    const response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: text.slice(0, 8000),
      }),
    });

    if (!response.ok) {
      console.error('[generateQueryEmbedding] OpenAI error:', response.status);
      return null;
    }

    const result = await response.json();
    return result.data?.[0]?.embedding || null;
  } catch (e) {
    console.error('[generateQueryEmbedding] Error:', e);
    return null;
  }
}

// Semantic search using vector embeddings
async function fetchDocumentContextSemantic(
  supabase: any,
  userId: string,
  folderId?: string,
  chatId?: string,
  userQuery?: string
): Promise<DocumentContextResult> {
  const contexts: string[] = [];
  const chunkIds: string[] = [];
  let totalChars = 0;

  console.log('[fetchDocumentContextSemantic] Starting semantic search for:', userQuery?.slice(0, 100));

  // Try semantic search first if we have a query
  if (userQuery && folderId) {
    const queryEmbedding = await generateQueryEmbedding(userQuery);
    
    if (queryEmbedding) {
      console.log('[fetchDocumentContextSemantic] Generated query embedding, calling semantic_search...');
      
      const { data: semanticResults, error: semanticError } = await supabase
        .rpc('semantic_search', {
          query_embedding: queryEmbedding,
          match_folder_id: folderId,
          match_user_id: userId,
          match_chat_id: chatId || null,
          match_count: MAX_CHUNKS,
          similarity_threshold: 0.55, // Lower threshold for better recall
        });

      if (!semanticError && semanticResults?.length > 0) {
        console.log(`[fetchDocumentContextSemantic] Semantic search found ${semanticResults.length} chunks`);
        
        // Group by source type for better organization
        const folderChunks = semanticResults.filter((c: any) => c.source_type === 'folder');
        const chatChunks = semanticResults.filter((c: any) => c.source_type === 'chat');

        if (folderChunks.length > 0) {
          contexts.push('=== Folder Documents (Most Relevant) ===');
          for (const chunk of folderChunks) {
            if (chunkIds.length >= MAX_CHUNKS || totalChars >= MAX_CONTEXT_CHARS) break;
            const pageInfo = chunk.page_number ? ` - Page ${chunk.page_number}` : '';
            const text = `[${chunk.document_name}${pageInfo}] (relevance: ${Math.round(chunk.similarity * 100)}%): ${chunk.content}`;
            contexts.push(text);
            chunkIds.push(chunk.id);
            totalChars += text.length;
          }
        }

        if (chatChunks.length > 0 && totalChars < MAX_CONTEXT_CHARS) {
          contexts.push('=== Chat Documents (Most Relevant) ===');
          for (const chunk of chatChunks) {
            if (chunkIds.length >= MAX_CHUNKS || totalChars >= MAX_CONTEXT_CHARS) break;
            const pageInfo = chunk.page_number ? ` - Page ${chunk.page_number}` : '';
            const text = `[${chunk.document_name}${pageInfo}] (relevance: ${Math.round(chunk.similarity * 100)}%): ${chunk.content}`;
            contexts.push(text);
            chunkIds.push(chunk.id);
            totalChars += text.length;
          }
        }

        // If we got good semantic results, return them
        if (chunkIds.length > 0) {
          const fullContext = contexts.join('\n');
          const finalContext = fullContext.length > MAX_CONTEXT_CHARS 
            ? fullContext.substring(0, MAX_CONTEXT_CHARS) + '\n[...truncated]' 
            : fullContext;
          
          console.log(`[fetchDocumentContextSemantic] Returning semantic results: ${chunkIds.length} chunks, ${finalContext.length} chars`);
          return { context: finalContext, chunkIds };
        }
      } else if (semanticError) {
        console.log('[fetchDocumentContextSemantic] Semantic search error:', semanticError);
      }
    }
  }

  // Fall back to keyword search if semantic search didn't work or no embeddings
  console.log('[fetchDocumentContextSemantic] Falling back to keyword search...');
  return fetchDocumentContextKeyword(supabase, userId, folderId, chatId, userQuery);
}

// Original keyword-based search as fallback
async function fetchDocumentContextKeyword(
  supabase: any,
  userId: string,
  folderId?: string,
  chatId?: string,
  userQuery?: string
): Promise<DocumentContextResult> {
  const contexts: string[] = [];
  const chunkIds: string[] = [];
  let totalChars = 0;

  const keywords = userQuery ? extractKeywords(userQuery) : [];
  console.log('[fetchDocumentContextKeyword] Search keywords:', keywords);

  if (folderId) {
    let folderChunks: any[] = [];
    
    if (keywords.length > 0) {
      const searchQuery = keywords.join(' | ');
      const { data, error } = await supabase
        .from('document_chunks')
        .select('id, content, documents(name)')
        .eq('folder_id', folderId)
        .eq('user_id', userId)
        .textSearch('content', searchQuery, { type: 'websearch', config: 'english' })
        .limit(15);
      
      if (!error && data?.length) {
        folderChunks = data;
        console.log(`[fetchDocumentContextKeyword] Text search found ${folderChunks.length} relevant folder chunks`);
      }
    }
    
    if (folderChunks.length === 0) {
      const { data } = await supabase
        .from('document_chunks')
        .select('id, content, documents(name)')
        .eq('folder_id', folderId)
        .eq('user_id', userId)
        .order('chunk_index', { ascending: true })
        .limit(15);
      
      if (data?.length) {
        folderChunks = data;
        console.log(`[fetchDocumentContextKeyword] Fallback query found ${folderChunks.length} folder chunks`);
      }
    }

    if (folderChunks.length > 0) {
      contexts.push('=== Folder Documents ===');
      for (const chunk of folderChunks) {
        if (chunkIds.length >= MAX_CHUNKS || totalChars >= MAX_CONTEXT_CHARS) break;
        const docName = chunk.documents?.name || 'Unknown';
        const text = `[${docName}]: ${chunk.content}`;
        contexts.push(text);
        chunkIds.push(chunk.id);
        totalChars += text.length;
      }
    }
  }

  if (chatId && chunkIds.length < MAX_CHUNKS && totalChars < MAX_CONTEXT_CHARS) {
    let chatChunks: any[] = [];
    
    if (keywords.length > 0) {
      const searchQuery = keywords.join(' | ');
      const { data, error } = await supabase
        .from('chat_document_chunks')
        .select('id, content, chat_documents(name)')
        .eq('chat_id', chatId)
        .eq('user_id', userId)
        .textSearch('content', searchQuery, { type: 'websearch', config: 'english' })
        .limit(10);
      
      if (!error && data?.length) {
        chatChunks = data;
        console.log(`[fetchDocumentContextKeyword] Text search found ${chatChunks.length} relevant chat chunks`);
      }
    }
    
    if (chatChunks.length === 0) {
      const { data } = await supabase
        .from('chat_document_chunks')
        .select('id, content, chat_documents(name)')
        .eq('chat_id', chatId)
        .eq('user_id', userId)
        .order('chunk_index', { ascending: true })
        .limit(10);
      
      if (data?.length) {
        chatChunks = data;
        console.log(`[fetchDocumentContextKeyword] Fallback query found ${chatChunks.length} chat chunks`);
      }
    }

    if (chatChunks.length > 0) {
      contexts.push('=== Chat Documents ===');
      for (const chunk of chatChunks) {
        if (chunkIds.length >= MAX_CHUNKS || totalChars >= MAX_CONTEXT_CHARS) break;
        const docName = chunk.chat_documents?.name || 'Unknown';
        const text = `[${docName}]: ${chunk.content}`;
        contexts.push(text);
        chunkIds.push(chunk.id);
        totalChars += text.length;
      }
    }
  }

  const fullContext = contexts.join('\n');
  const finalContext = fullContext.length > MAX_CONTEXT_CHARS 
    ? fullContext.substring(0, MAX_CONTEXT_CHARS) + '\n[...truncated]' 
    : fullContext;

  console.log(`[fetchDocumentContextKeyword] Document context: ${chunkIds.length} chunks, ${finalContext.length} chars`);
  
  return { context: finalContext, chunkIds };
}

// Fetch folder memory - user-pinned important information from previous chats
async function fetchFolderMemory(
  supabase: any,
  userId: string,
  folderId: string,
  userQuery: string
): Promise<string> {
  const keywords = extractKeywords(userQuery);
  
  if (keywords.length === 0) {
    // If no keywords, get recent memories
    const { data: memories, error } = await supabase
      .from('folder_memory')
      .select('category, title, content, model, created_at')
      .eq('folder_id', folderId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(8);
    
    if (error || !memories?.length) {
      console.log('[fetchFolderMemory] No memories found or error:', error);
      return '';
    }
    
    console.log(`[fetchFolderMemory] Found ${memories.length} recent memories`);
    return memories.map((m: any) => 
      `[${m.category.toUpperCase()}] ${m.title}: ${m.content}`
    ).join('\n\n');
  }
  
  // Search folder memory with relevance
  const searchQuery = keywords.join(' | ');
  const { data: memories, error } = await supabase
    .from('folder_memory')
    .select('category, title, content, model, created_at')
    .eq('folder_id', folderId)
    .eq('user_id', userId)
    .textSearch('content_fts', searchQuery, { type: 'websearch' })
    .order('created_at', { ascending: false })
    .limit(10);
  
  if (error || !memories?.length) {
    console.log('[fetchFolderMemory] No matching memories found or error:', error);
    return '';
  }
  
  console.log(`[fetchFolderMemory] Found ${memories.length} relevant memories`);
  
  return memories.map((m: any) => 
    `[${m.category.toUpperCase()}] ${m.title}: ${m.content}`
  ).join('\n\n');
}

async function streamOpenAI(
  messages: Message[],
  model: string,
  apiKey: string
): Promise<Response> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
    }),
  });
  
  if (response.status === 429) {
    const errorText = await response.text();
    console.error('OpenAI 429 error:', errorText);
    
    try {
      const errorData = JSON.parse(errorText);
      if (errorData?.error?.code === 'insufficient_quota' || 
          errorData?.error?.message?.includes('quota') ||
          errorData?.error?.message?.includes('billing')) {
        throw new Error('QUOTA_EXCEEDED');
      }
    } catch (parseError) {
      if (parseError instanceof Error && parseError.message === 'QUOTA_EXCEEDED') {
        throw parseError;
      }
    }
    throw new Error('RATE_LIMITED');
  }
  
  return response;
}

async function streamGemini(
  messages: Message[],
  model: string,
  apiKey: string
): Promise<Response> {
  const contents = messages
    .filter(m => m.role !== 'system')
    .map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  const systemInstruction = messages.find(m => m.role === 'system')?.content;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents,
        systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 8192,
        },
      }),
    }
  );
  return response;
}

async function streamGrok(
  messages: Message[],
  model: string,
  apiKey: string
): Promise<Response> {
  const response = await fetch('https://api.x.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
    }),
  });
  return response;
}

// Sanitize messages for Perplexity API - requires strict user/assistant alternation
function sanitizeMessagesForPerplexity(messages: Message[]): Message[] {
  const sanitized: Message[] = [];
  let lastNonSystemRole: string | null = null;
  
  for (const msg of messages) {
    // System messages can appear at the start
    if (msg.role === 'system') {
      // Only allow system messages at the beginning
      if (sanitized.length === 0 || sanitized.every(m => m.role === 'system')) {
        sanitized.push({ ...msg });
        continue;
      }
      // Skip system messages that appear after user/assistant messages
      continue;
    }
    
    // For user/assistant, ensure alternation
    if (msg.role === lastNonSystemRole) {
      // Merge consecutive same-role messages
      const lastIndex = sanitized.length - 1;
      if (lastIndex >= 0 && sanitized[lastIndex].role === msg.role) {
        sanitized[lastIndex] = {
          ...sanitized[lastIndex],
          content: sanitized[lastIndex].content + '\n\n' + msg.content
        };
      }
    } else {
      sanitized.push({ ...msg });
      lastNonSystemRole = msg.role;
    }
  }
  
  // Perplexity requires the conversation to end with a user message
  // Remove trailing assistant messages if any
  while (sanitized.length > 0 && sanitized[sanitized.length - 1].role === 'assistant') {
    sanitized.pop();
  }
  
  // If we have no user message at the end, something is wrong - just return original
  if (sanitized.length === 0 || sanitized[sanitized.length - 1].role !== 'user') {
    console.warn('[Perplexity] Could not sanitize messages to end with user, using original');
    return messages.filter(m => m.role !== 'system' || messages.indexOf(m) === 0);
  }
  
  console.log('[Perplexity] Sanitized messages:', sanitized.length, 'from original:', messages.length);
  return sanitized;
}

async function streamPerplexity(
  messages: Message[],
  model: string,
  apiKey: string
): Promise<Response> {
  console.log('[Perplexity] Calling API with model:', model);
  console.log('[Perplexity] API key present:', !!apiKey, 'length:', apiKey?.length);
  console.log('[Perplexity] Messages count:', messages.length);
  
  // Sanitize messages to ensure proper alternation
  const sanitizedMessages = sanitizeMessagesForPerplexity(messages);
  
  // Perplexity requires specific model names
  const perplexityModel = model === 'sonar' ? 'sonar' : model === 'sonar-pro' ? 'sonar-pro' : model;
  
  const requestBody = {
    model: perplexityModel,
    messages: sanitizedMessages,
    stream: true,
  };
  
  console.log('[Perplexity] Request body:', JSON.stringify(requestBody, null, 2));
  
  const response = await fetch('https://api.perplexity.ai/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });
  
  console.log('[Perplexity] Response status:', response.status);
  console.log('[Perplexity] Response headers:', Object.fromEntries(response.headers.entries()));
  
  if (response.status === 401) {
    const errorText = await response.text();
    console.error('[Perplexity] 401 error (invalid API key):', errorText);
    throw new Error('INVALID_API_KEY');
  }
  if (response.status === 429) {
    const errorText = await response.text();
    console.error('[Perplexity] 429 error:', errorText);
    throw new Error('RATE_LIMITED');
  }
  if (response.status === 402 || response.status === 403) {
    const errorText = await response.text();
    console.error('[Perplexity] Payment/quota error:', errorText);
    throw new Error('QUOTA_EXCEEDED');
  }
  if (!response.ok) {
    const errorText = await response.text();
    console.error('[Perplexity] Error:', response.status, errorText);
    throw new Error(`PERPLEXITY_ERROR: ${response.status} - ${errorText}`);
  }
  
  return response;
}

// Transform Gemini streaming response to OpenAI format and extract usage
function createGeminiTransformStream(): TransformStream {
  let buffer = '';
  let usage: TokenUsage | null = null;
  
  return new TransformStream({
    transform(chunk, controller) {
      const text = new TextDecoder().decode(chunk);
      buffer += text;
      
      try {
        const lines = buffer.split('\n');
        buffer = '';
        
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === '[' || trimmed === ']' || trimmed === ',') continue;
          
          const jsonStr = trimmed.startsWith(',') ? trimmed.slice(1) : trimmed;
          
          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
            
            // Capture usage metadata from Gemini response
            if (parsed?.usageMetadata) {
              usage = {
                prompt_tokens: parsed.usageMetadata.promptTokenCount || 0,
                completion_tokens: parsed.usageMetadata.candidatesTokenCount || 0,
                total_tokens: parsed.usageMetadata.totalTokenCount || 0,
              };
              console.log('[Gemini] Captured token usage:', usage);
            }
            
            if (content) {
              const sseData = {
                choices: [{ delta: { content } }]
              };
              controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(sseData)}\n\n`));
            }
          } catch {
            buffer += line + '\n';
          }
        }
      } catch {
        // Keep accumulating
      }
    },
    flush(controller) {
      // Send usage data as a special event before DONE
      if (usage) {
        const usageEvent = `data: ${JSON.stringify({ type: 'usage', usage })}\n\n`;
        controller.enqueue(new TextEncoder().encode(usageEvent));
      }
      controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
    }
  });
}

// Transform OpenAI-style streams to extract and append usage data
function createUsageExtractionStream(provider: string): TransformStream {
  let buffer = '';
  let usage: TokenUsage | null = null;
  
  return new TransformStream({
    transform(chunk, controller) {
      const text = new TextDecoder().decode(chunk);
      buffer += text;
      
      // Process line by line
      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(':')) {
          controller.enqueue(new TextEncoder().encode(line + '\n'));
          continue;
        }
        
        if (trimmed.startsWith('data: ')) {
          const jsonStr = trimmed.slice(6).trim();
          
          if (jsonStr === '[DONE]') {
            // Before sending DONE, send usage if we have it
            if (usage) {
              const usageEvent = `data: ${JSON.stringify({ type: 'usage', usage })}\n\n`;
              controller.enqueue(new TextEncoder().encode(usageEvent));
              console.log(`[${provider}] Sent token usage:`, usage);
            }
            controller.enqueue(new TextEncoder().encode(line + '\n'));
            continue;
          }
          
          try {
            const parsed = JSON.parse(jsonStr);
            
            // Capture usage from final chunk (OpenAI/xAI/Perplexity format)
            if (parsed.usage) {
              usage = {
                prompt_tokens: parsed.usage.prompt_tokens || 0,
                completion_tokens: parsed.usage.completion_tokens || 0,
                total_tokens: parsed.usage.total_tokens || 0,
              };
              console.log(`[${provider}] Captured token usage from stream:`, usage);
            }
          } catch {
            // Not valid JSON, pass through
          }
        }
        
        // Pass through the original line
        controller.enqueue(new TextEncoder().encode(line + '\n'));
      }
    },
    flush(controller) {
      // Flush any remaining buffer
      if (buffer.trim()) {
        controller.enqueue(new TextEncoder().encode(buffer));
      }
    }
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    // Service role client for usage tracking
    const serviceSupabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Rate limiting: Get usage atomically
    const { data: usage, error: usageError } = await serviceSupabase
      .rpc('get_user_usage', { p_user_id: user.id });

    if (usageError) {
      console.error('[chat] Failed to get usage:', usageError);
    }

    if (usage) {
      // Check message limit
      if (usage.messages_today >= usage.messages_limit) {
        return new Response(JSON.stringify({ 
          error: 'Daily message limit reached. Try again tomorrow.',
          code: 'LIMIT_REACHED'
        }), { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    }

    const { messages, model = 'gpt-4o', folderId, chatId, reuseChunkIds, currentModel } = await req.json();
    console.log('[chat] Request received - model:', model, 'currentModel:', currentModel, 'chatId:', chatId, 'folderId:', folderId);

    // Check multi-model limit
    const models = Array.isArray(model) ? model : [model];
    
    // Use currentModel if provided (for multi-model task routing), otherwise use first model
    const targetModel = currentModel || models[0];
    console.log('[chat] Target model for this request:', targetModel);
    
    if (usage && models.length > usage.multi_model_limit) {
      const { data: isAdmin } = await serviceSupabase.rpc('is_admin', { p_user_id: user.id });
      if (!isAdmin) {
        return new Response(JSON.stringify({ 
          error: `Maximum ${usage.multi_model_limit} models allowed at once`,
          code: 'MULTI_MODEL_LIMIT'
        }), { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    }

    const provider = getProviderFromModel(targetModel);
    console.log('[chat] Provider detected for', targetModel, ':', provider);

    let apiKey: string | undefined;
    switch (provider) {
      case 'openai':
        apiKey = Deno.env.get('OPENAI_API_KEY');
        break;
      case 'google':
        apiKey = Deno.env.get('GEMINI_API_KEY');
        break;
      case 'xai':
        apiKey = Deno.env.get('GROK_API_KEY');
        break;
      case 'perplexity':
        apiKey = Deno.env.get('PERPLEXITY_API_KEY');
        break;
    }

    if (!apiKey) {
      console.error(`API key not configured for provider: ${provider}`);
      return new Response(JSON.stringify({ error: `${provider.toUpperCase()}_API_KEY not configured` }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const latestUserMessage = [...messages].reverse().find((m: Message) => m.role === 'user')?.content || '';

    // Parse model-specific tasks from the user message
    const modelTasks = parseModelTasks(latestUserMessage, models);
    // Get the specific task for the TARGET model (not models[0])
    const specificTask = modelTasks.get(targetModel) || latestUserMessage;
    
    console.log('[chat] Model tasks parsed:', Object.fromEntries(modelTasks));
    console.log('[chat] Specific task for', targetModel, ':', specificTask);

    const { context: documentContext, chunkIds } = await fetchDocumentContextSemantic(
      supabase, 
      user.id, 
      folderId, 
      chatId,
      latestUserMessage
    );

    // Fetch folder memory (pinned insights from previous chats)
    let folderMemoryContext = '';
    if (folderId) {
      folderMemoryContext = await fetchFolderMemory(supabase, user.id, folderId, latestUserMessage);
    }

    let systemPrompt = `You are a helpful AI assistant. Be concise, accurate, and friendly.

CRITICAL FORMATTING RULES - YOU MUST FOLLOW THESE EXACTLY:
1. NEVER use asterisks (*) for any purpose - no bold, no italics, no bullet points with asterisks
2. NEVER use hash symbols (#) for headers or any other purpose
3. NEVER use backticks (\`) for code - just write code normally
4. NEVER use markdown formatting of any kind
5. Write in plain, natural conversational text only
6. Use numbers (1. 2. 3.) for ordered lists if absolutely necessary
7. Use simple dashes (-) or the word "bullet" for unordered lists if needed
8. Use line breaks and spacing for structure
9. Speak naturally like a human in casual conversation
10. If you need to emphasize something, rephrase it or use CAPS sparingly

DO NOT format text. Just write naturally.`;

    // If using multiple models and tasks were assigned, add context
    if (models.length > 1) {
      if (specificTask === '[NO_SPECIFIC_TASK]') {
        systemPrompt += `\n\nNote: The user addressed other AI models specifically in their message but did not assign you a task. You may provide a brief acknowledgment or stay silent. Do NOT perform tasks meant for other models.`;
      } else if (specificTask !== latestUserMessage) {
        systemPrompt += `\n\nIMPORTANT: The user assigned you a SPECIFIC task. Focus ONLY on this task: "${specificTask}"\n\nDo NOT perform any tasks that were assigned to other AI models. Only respond to YOUR specific assignment.`;
      }
    }

    // Add folder memory context (from previous chats in this folder)
    if (folderMemoryContext) {
      systemPrompt += `\n\n=== FOLDER MEMORY (Important information from previous conversations in this project) ===\n${folderMemoryContext}\n\nYou can reference this information when the user asks about previous discussions or related topics.`;
    }

    if (documentContext) {
      systemPrompt += `\n\n=== UPLOADED DOCUMENTS ===
You HAVE ACCESS to the user's uploaded documents. The content has been extracted and is provided below.
When the user asks about their documents, uploaded files, PDFs, DOCXs, or any file content, you CAN and SHOULD reference this content directly.
DO NOT say "I can't access documents" or "I don't have access to files" - you have the extracted content right here.

${documentContext}

IMPORTANT CITATION REQUIREMENTS:
- When using information from documents, ALWAYS cite the source
- Use format: "According to [Document Name, Page X]..." or "(Source: Document Name, Page X)"
- When asked where information came from, provide specific document and page references
- Be precise about citations so users can verify information in the original documents
- If page numbers are shown in the context above, include them in your citations

Use this document content to answer the user's questions about their files. Quote relevant sections when helpful.`;
    }

    // For multi-model, potentially modify the user message to be task-specific
    const modifiedMessages = [...messages];
    if (models.length > 1 && specificTask !== latestUserMessage) {
      // Find and modify the last user message
      for (let i = modifiedMessages.length - 1; i >= 0; i--) {
        if (modifiedMessages[i].role === 'user') {
          modifiedMessages[i] = { ...modifiedMessages[i], content: specificTask };
          break;
        }
      }
    }

    const contextMessages: Message[] = [
      { role: 'system', content: systemPrompt },
      ...modifiedMessages.slice(-20),
    ];

    let response: Response;
    try {
      switch (provider) {
        case 'openai':
          response = await streamOpenAI(contextMessages, targetModel, apiKey);
          break;
        case 'google':
          response = await streamGemini(contextMessages, targetModel, apiKey);
          break;
        case 'xai':
          response = await streamGrok(contextMessages, targetModel, apiKey);
          break;
        case 'perplexity':
          response = await streamPerplexity(contextMessages, targetModel, apiKey);
          break;
        default:
          response = await streamOpenAI(contextMessages, targetModel, apiKey);
      }
    } catch (e) {
      console.error('Provider error:', e);
      
      if (e instanceof Error) {
        if (e.message === 'INVALID_API_KEY') {
          return new Response(JSON.stringify({ 
            error: `Invalid API key for ${provider}. Please check your ${provider.toUpperCase()}_API_KEY configuration.` 
          }), {
            status: 401,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        if (e.message === 'QUOTA_EXCEEDED') {
          return new Response(JSON.stringify({ 
            error: `${provider} API quota exceeded. Please add billing credits or try a different provider.` 
          }), {
            status: 402,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        if (e.message === 'RATE_LIMITED') {
          return new Response(JSON.stringify({ 
            error: 'Rate limit exceeded. Please wait a moment and try again, or switch to a different model.' 
          }), {
            status: 429,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        if (e.message.startsWith('PERPLEXITY_ERROR')) {
          return new Response(JSON.stringify({ 
            error: `Perplexity API error. ${e.message}` 
          }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }
      
      return new Response(JSON.stringify({ error: 'Failed to connect to AI provider' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`${provider} API error:`, response.status, errorText);
      
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: 'Rate limit exceeded. Please try again later.' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (response.status === 402 || response.status === 403) {
        return new Response(JSON.stringify({ error: 'API quota exceeded or payment required.' }), {
          status: 402,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      
      return new Response(JSON.stringify({ error: `${provider} API error: ${response.status}` }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const responseHeaders = { 
      ...corsHeaders, 
      'Content-Type': 'text/event-stream',
      'X-Chunk-Ids': JSON.stringify(chunkIds),
    };

    // Transform streams to include usage data
    if (provider === 'google' && response.body) {
      const transformedStream = response.body.pipeThrough(createGeminiTransformStream());
      return new Response(transformedStream, { headers: responseHeaders });
    }

    // For OpenAI-compatible providers, pipe through usage extraction
    if (response.body && (provider === 'openai' || provider === 'xai' || provider === 'perplexity')) {
      const transformedStream = response.body.pipeThrough(createUsageExtractionStream(provider));
      return new Response(transformedStream, { headers: responseHeaders });
    }

    return new Response(response.body, { headers: responseHeaders });
  } catch (e) {
    console.error('Chat error:', e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
