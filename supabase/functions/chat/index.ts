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
  documentsUsed: string[];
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
// Uses simple position-based splitting for natural language like "gpt do X and grok do Y"
function parseModelTasks(userMessage: string, models: string[]): Map<string, string> {
  const modelTasks = new Map<string, string>();
  
  // Model name patterns (case-insensitive) - maps patterns to model IDs
  const modelPatterns: Record<string, RegExp> = {
    'gpt-4o': /\b(?:gpt|chatgpt|openai)\b/i,
    'gpt-4o-mini': /\bgpt[-\s]?(?:4o[-\s]?)?mini\b/i,
    'gemini-2.0-flash': /\b(?:gemini|google)\b/i,
    'gemini-1.5-pro': /\bgemini[-\s]?1\.?5[-\s]?pro\b/i,
    'grok-3': /\b(?:grok|xai)\b/i,
    'grok-3-mini': /\bgrok[-\s]?(?:3[-\s]?)?mini\b/i,
    'sonar': /\b(?:sonar|perplexity)\b/i,
    'sonar-pro': /\bsonar[-\s]?pro\b/i,
  };
  
  console.log('[parseModelTasks] Input:', userMessage);
  console.log('[parseModelTasks] Models in request:', models);
  
  // Find all model mentions with their positions
  interface ModelMention {
    model: string;
    start: number;
    end: number;
    matchText: string;
  }
  
  const mentions: ModelMention[] = [];
  
  for (const model of models) {
    const pattern = modelPatterns[model];
    if (!pattern) continue;
    
    const match = userMessage.match(pattern);
    if (match && match.index !== undefined) {
      mentions.push({
        model,
        start: match.index,
        end: match.index + match[0].length,
        matchText: match[0]
      });
    }
  }
  
  // Sort by position in message
  mentions.sort((a, b) => a.start - b.start);
  
  console.log('[parseModelTasks] Mentions found:', mentions.map(m => ({ model: m.model, pos: m.start })));
  
  // If we found at least 2 different model mentions, split tasks between them
  if (mentions.length >= 2) {
    for (let i = 0; i < mentions.length; i++) {
      const current = mentions[i];
      const next = mentions[i + 1];
      
      // Extract text from after this model mention to before the next one
      const taskStart = current.end;
      const taskEnd = next ? next.start : userMessage.length;
      
      let task = userMessage.slice(taskStart, taskEnd).trim();
      
      // Clean up leading connectors like ":", ",", "and", "i want you to", etc.
      task = task
        .replace(/^[\s,;:.]+/, '')
        .replace(/^(and|or|also|then|i want you to|please|can you|could you)\s+/i, '')
        .replace(/[\s,;:.]+$/, '')
        .trim();
      
      if (task) {
        modelTasks.set(current.model, task);
        console.log('[parseModelTasks] Assigned:', current.model, '->', task.slice(0, 50) + (task.length > 50 ? '...' : ''));
      }
    }
  }
  
  // If we found tasks for at least one model, mark others as no specific task
  if (modelTasks.size > 0) {
    for (const model of models) {
      if (!modelTasks.has(model)) {
        modelTasks.set(model, '[NO_SPECIFIC_TASK]');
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
  const documentsUsed = new Set<string>();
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
            documentsUsed.add(chunk.document_name);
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
            documentsUsed.add(chunk.document_name);
            totalChars += text.length;
          }
        }

        // If we got good semantic results, return them
        if (chunkIds.length > 0) {
          const fullContext = contexts.join('\n');
          const finalContext = fullContext.length > MAX_CONTEXT_CHARS 
            ? fullContext.substring(0, MAX_CONTEXT_CHARS) + '\n[...truncated]' 
            : fullContext;
          
          console.log(`[fetchDocumentContextSemantic] Returning semantic results: ${chunkIds.length} chunks, ${finalContext.length} chars, documents: ${Array.from(documentsUsed).join(', ')}`);
          return { context: finalContext, chunkIds, documentsUsed: Array.from(documentsUsed) };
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
  const documentsUsed = new Set<string>();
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
        documentsUsed.add(docName);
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
        documentsUsed.add(docName);
        totalChars += text.length;
      }
    }
  }

  const fullContext = contexts.join('\n');
  const finalContext = fullContext.length > MAX_CONTEXT_CHARS 
    ? fullContext.substring(0, MAX_CONTEXT_CHARS) + '\n[...truncated]' 
    : fullContext;

  console.log(`[fetchDocumentContextKeyword] Document context: ${chunkIds.length} chunks, ${finalContext.length} chars, documents: ${Array.from(documentsUsed).join(', ')}`);
  
  return { context: finalContext, chunkIds, documentsUsed: Array.from(documentsUsed) };
}

interface FolderMemoryResult {
  context: string;
  memoryIds: string[];
}

// Fetch folder memory - user-pinned important information from previous chats
// Uses hybrid approach: always include recent memories + boost matching/semantic ones
async function fetchFolderMemory(
  supabase: any,
  userId: string,
  folderId: string,
  userQuery: string
): Promise<FolderMemoryResult> {
  const memoryMap = new Map<string, any>();
  const keywords = extractKeywords(userQuery);
  
  console.log('[fetchFolderMemory] Starting hybrid memory search, keywords:', keywords);
  
  // STEP 1: ALWAYS get recent memories as baseline context
  // This ensures the AI always knows what's been pinned, regardless of query
  const { data: recentMemories, error: recentError } = await supabase
    .from('folder_memory')
    .select('id, category, title, content, created_at')
    .eq('folder_id', folderId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(10);
  
  if (recentError) {
    console.error('[fetchFolderMemory] Error fetching recent memories:', recentError);
  } else if (recentMemories?.length > 0) {
    recentMemories.forEach((m: any) => memoryMap.set(m.id, { ...m, priority: 'recent' }));
    console.log(`[fetchFolderMemory] Loaded ${recentMemories.length} recent memories as baseline`);
  }
  
  // STEP 2: Try semantic search if we have embeddings
  const queryEmbedding = await generateQueryEmbedding(userQuery);
  if (queryEmbedding) {
    try {
      const { data: semanticMatches, error: semanticError } = await supabase
        .rpc('semantic_search_folder_memory', {
          query_embedding: queryEmbedding,
          match_folder_id: folderId,
          match_user_id: userId,
          match_count: 8,
          similarity_threshold: 0.5
        });
      
      if (semanticError) {
        console.log('[fetchFolderMemory] Semantic search error:', semanticError);
      } else if (semanticMatches?.length > 0) {
        semanticMatches.forEach((m: any) => {
          // Semantic matches get highest priority
          memoryMap.set(m.id, { ...m, priority: 'semantic', similarity: m.similarity });
        });
        console.log(`[fetchFolderMemory] Semantic search found ${semanticMatches.length} memories`);
      }
    } catch (e) {
      console.log('[fetchFolderMemory] Semantic search exception:', e);
    }
  }
  
  // STEP 3: If we have keywords, also search in content and titles
  if (keywords.length > 0) {
    const searchQuery = keywords.join(' | ');
    
    // Search in content using full-text search
    const { data: matchingContent, error: contentError } = await supabase
      .from('folder_memory')
      .select('id, category, title, content, created_at')
      .eq('folder_id', folderId)
      .eq('user_id', userId)
      .textSearch('content_fts', searchQuery, { type: 'websearch' })
      .limit(8);
    
    if (!contentError && matchingContent?.length > 0) {
      matchingContent.forEach((m: any) => {
        if (!memoryMap.has(m.id) || memoryMap.get(m.id).priority === 'recent') {
          memoryMap.set(m.id, { ...m, priority: 'keyword_match' });
        }
      });
      console.log(`[fetchFolderMemory] Keyword content search found ${matchingContent.length} memories`);
    }
    
    // Also search in titles using ILIKE
    for (const keyword of keywords.slice(0, 3)) {
      const { data: titleMatches } = await supabase
        .from('folder_memory')
        .select('id, category, title, content, created_at')
        .eq('folder_id', folderId)
        .eq('user_id', userId)
        .ilike('title', `%${keyword}%`)
        .limit(5);
      
      if (titleMatches?.length > 0) {
        titleMatches.forEach((m: any) => {
          if (!memoryMap.has(m.id) || memoryMap.get(m.id).priority === 'recent') {
            memoryMap.set(m.id, { ...m, priority: 'title_match' });
          }
        });
      }
    }
  }
  
  // STEP 4: Sort and format - prioritize by match quality, then recency
  const allMemories = Array.from(memoryMap.values());
  
  // Sort: semantic first, then keyword matches, then title matches, then recent
  allMemories.sort((a, b) => {
    const priorityOrder: Record<string, number> = { semantic: 0, keyword_match: 1, title_match: 2, recent: 3 };
    const aPriority = priorityOrder[a.priority] ?? 3;
    const bPriority = priorityOrder[b.priority] ?? 3;
    if (aPriority !== bPriority) return aPriority - bPriority;
    // Within same priority, sort by recency
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
  
  // Limit to prevent context overflow
  const finalMemories = allMemories.slice(0, 12);
  
  if (finalMemories.length === 0) {
    console.log('[fetchFolderMemory] No memories found for folder');
    return { context: '', memoryIds: [] };
  }
  
  const memoryIds = finalMemories.map((m: any) => m.id);
  console.log(`[fetchFolderMemory] Returning ${finalMemories.length} memories (priorities: ${finalMemories.map(m => m.priority).join(', ')})`);
  
  const context = finalMemories.map((m: any) => 
    `[${m.category.toUpperCase()}] ${m.title}: ${m.content}`
  ).join('\n\n');
  
  return { context, memoryIds };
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

    const { context: documentContext, chunkIds, documentsUsed } = await fetchDocumentContextSemantic(
      supabase, 
      user.id, 
      folderId, 
      chatId,
      latestUserMessage
    );

    // Fetch folder memory (pinned insights from previous chats)
    let folderMemoryContext = '';
    let usedFolderMemoryIds: string[] = [];
    if (folderId) {
      const memoryResult = await fetchFolderMemory(supabase, user.id, folderId, latestUserMessage);
      folderMemoryContext = memoryResult.context;
      usedFolderMemoryIds = memoryResult.memoryIds;
    }

    let systemPrompt = `You are a helpful AI assistant. Be concise, accurate, and friendly.

You may use markdown formatting when it helps readability:
- Use **bold** for emphasis on key terms
- Use headers (## or ###) to organize longer responses
- Use bullet points or numbered lists for multiple items
- Use code blocks (\`code\`) for technical terms or code snippets

Keep responses natural and conversational while using formatting to improve clarity.`;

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
      systemPrompt += `\n\n=== FOLDER MEMORY (Knowledge Base for this Project) ===
The following information has been SAVED from previous conversations in this folder.
This is your persistent memory for this project - you HAVE this information.

${folderMemoryContext}

IMPORTANT: When the user asks about previous discussions, calculations, decisions, ideas, 
or anything they mentioned before in this folder, you DO have access to this information.
Do NOT say "I don't have access to previous chats" or "I can't see previous conversations" - 
this IS your memory. Use it when relevant.`;
    }

    if (documentContext) {
      const sourceFilesList = documentsUsed.length > 0 
        ? `\nSOURCE FILES BEING REFERENCED: ${documentsUsed.join(', ')}`
        : '';
      
      systemPrompt += `\n\n=== UPLOADED DOCUMENTS ===${sourceFilesList}
You HAVE ACCESS to the user's uploaded documents. The content has been extracted and is provided below.
When the user asks about their documents, uploaded files, PDFs, DOCXs, or any file content, you CAN and SHOULD reference this content directly.
DO NOT say "I can't access documents" or "I don't have access to files" - you have the extracted content right here.

${documentContext}

IMPORTANT CITATION AND SOURCE ATTRIBUTION REQUIREMENTS:
- When using information from documents, ALWAYS cite the source inline
- Use format: "According to [Document Name, Page X]..." or "(Source: Document Name, Page X)"
- When asked where information came from, provide specific document and page references
- Be precise about citations so users can verify information in the original documents
- If page numbers are shown in the context above, include them in your citations

SOURCE ATTRIBUTION (REQUIRED):
At the END of your response, if you used information from any uploaded documents, add a subtle source line:
---
Source: [document name(s)]

Example: If you answered using content from "spinny.doc", end with:
---
Source: spinny.doc

This helps users know which files contain the information you referenced. Always include this attribution when discussing document content.`;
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

    // Create context_used event to prepend to stream
    const contextUsedEvent = `data: ${JSON.stringify({
      type: 'context_used',
      folderMemoryIds: usedFolderMemoryIds,
      documentsUsed: documentsUsed
    })}\n\n`;
    const contextEventBytes = new TextEncoder().encode(contextUsedEvent);

    // Helper to prepend context_used event to any stream
    const prependContextEvent = (stream: ReadableStream<Uint8Array>) => {
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      let readerAcquired = false;
      
      return new ReadableStream({
        start(controller) {
          // Prepend the context event immediately
          controller.enqueue(contextEventBytes);
        },
        async pull(controller) {
          // Acquire reader only once
          if (!readerAcquired) {
            reader = stream.getReader();
            readerAcquired = true;
          }
          
          if (!reader) {
            controller.close();
            return;
          }
          
          try {
            const { done, value } = await reader.read();
            if (done) {
              controller.close();
              return;
            }
            controller.enqueue(value);
          } catch (e) {
            controller.error(e);
          }
        },
        cancel() {
          if (reader) {
            reader.releaseLock();
          }
          stream.cancel();
        }
      });
    };

    // Transform streams to include usage data
    if (provider === 'google' && response.body) {
      const transformedStream = response.body.pipeThrough(createGeminiTransformStream());
      const withContext = prependContextEvent(transformedStream);
      return new Response(withContext, { headers: responseHeaders });
    }

    // For OpenAI-compatible providers, pipe through usage extraction
    if (response.body && (provider === 'openai' || provider === 'xai' || provider === 'perplexity')) {
      const transformedStream = response.body.pipeThrough(createUsageExtractionStream(provider));
      const withContext = prependContextEvent(transformedStream);
      return new Response(withContext, { headers: responseHeaders });
    }

    if (response.body) {
      const withContext = prependContextEvent(response.body);
      return new Response(withContext, { headers: responseHeaders });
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
