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

const MAX_CONTEXT_CHARS = 24000;
const MAX_CHUNKS = 30;
const EMBEDDING_MODEL = 'text-embedding-3-small';

// Provider routing - explicit prefix matching
// OpenRouter: anthropic/, qwen/, mistralai/, meta-llama/, google/gemini-*
// Direct: gpt-*, grok-*, sonar-*
// DISABLED: Direct Google Gemini (payment blocked) - use OpenRouter instead
function getProviderFromModel(model: string): 'openai' | 'google' | 'xai' | 'perplexity' | 'openrouter' {
  // OpenRouter prefixes ONLY - explicit list (NO openai/ prefix)
  if (model.startsWith('anthropic/')) return 'openrouter';
  if (model.startsWith('qwen/')) return 'openrouter';
  if (model.startsWith('mistralai/')) return 'openrouter';
  if (model.startsWith('meta-llama/')) return 'openrouter';
  if (model.startsWith('google/gemini')) return 'openrouter';  // Explicit: google/gemini-* → OpenRouter
  
  // Safety net: route any direct gemini-* to OpenRouter (in case old model IDs are used)
  if (model.startsWith('gemini')) return 'openrouter';
  
  // Direct providers - NO prefix routing
  if (model.startsWith('gpt')) return 'openai';          // gpt-4o → direct OpenAI
  if (model.startsWith('grok')) return 'xai';            // grok-3 → direct xAI
  if (model.startsWith('sonar')) return 'perplexity';    // sonar → direct Perplexity
  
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

// Regex escape helper
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// All alias words that can refer to each canonical model family
const ALIAS_WORDS: Record<string, string[]> = {
  'claude': ['claude', 'anthropic'],
  'gemini': ['gemini', 'google'],
  'qwen': ['qwen'],
  'grok': ['grok', 'xai'],
  'openai': ['gpt', 'chatgpt', 'openai'],
  'perplexity': ['perplexity', 'sonar'],
};

// Map actual model ID to canonical alias
function getCanonicalAlias(modelId: string): string | null {
  const lower = modelId.toLowerCase();
  if (lower.includes('claude') || lower.includes('anthropic')) return 'claude';
  if (lower.includes('gemini') || lower.startsWith('google/')) return 'gemini';
  if (lower.includes('qwen')) return 'qwen';
  if (lower.includes('grok')) return 'grok';
  if (lower.startsWith('gpt') || lower.includes('openai')) return 'openai';
  if (lower.includes('sonar') || lower.includes('perplexity')) return 'perplexity';
  return null;
}

// Parse user prompt to extract model-specific tasks using rule-based block/inline parsing
function parseModelTasks(userMessage: string, models: string[]): Map<string, string> {
  const modelTasks = new Map<string, string>();
  
  console.log('[parseModelTasks] Input:', userMessage);
  console.log('[parseModelTasks] Models in request:', models);
  
  // Build canonical alias -> modelId mapping
  const aliasToModel = new Map<string, string>();
  for (const modelId of models) {
    const alias = getCanonicalAlias(modelId);
    if (alias) aliasToModel.set(alias, modelId);
  }
  
  // Build regex pattern from ALL alias words (escaped)
  const allAliasWords: string[] = [];
  for (const alias of aliasToModel.keys()) {
    const words = ALIAS_WORDS[alias] || [alias];
    allAliasWords.push(...words.map(escapeRegex));
  }
  
  if (allAliasWords.length === 0) {
    // No recognized models, return original message for all
    for (const model of models) {
      modelTasks.set(model, userMessage);
    }
    return modelTasks;
  }
  
  const aliasPattern = allAliasWords.join('|');
  console.log('[parseModelTasks] Alias pattern:', aliasPattern);
  
  // Helper: map any alias word to its modelId
  const wordToModelId = (word: string): string | null => {
    const lower = word.toLowerCase();
    for (const [canonical, words] of Object.entries(ALIAS_WORDS)) {
      if (words.includes(lower) && aliasToModel.has(canonical)) {
        return aliasToModel.get(canonical)!;
      }
    }
    return null;
  };
  
  // === STRATEGY A: Block format ===
  // "Gemini: do something" or "Claude:\ndo something" at line start
  const blockRegex = new RegExp(
    `^\\s*(${aliasPattern})\\s*:\\s*([\\s\\S]*?)(?=^\\s*(?:${aliasPattern})\\s*:|$)`,
    'gim'
  );
  
  const blockAssignments = new Map<string, string>();
  let blockMatch;
  while ((blockMatch = blockRegex.exec(userMessage)) !== null) {
    const aliasWord = blockMatch[1].toLowerCase();
    const task = blockMatch[2].trim();
    const modelId = wordToModelId(aliasWord);
    if (modelId && task) {
      blockAssignments.set(modelId, task);
    }
  }
  
  console.log('[parseModelTasks] Block assignments:', Object.fromEntries(blockAssignments));
  
  // Block format: trigger with >=1 assignment
  if (blockAssignments.size >= 1) {
    for (const [modelId, task] of blockAssignments) {
      modelTasks.set(modelId, task);
    }
    // Mark unassigned selected models
    for (const modelId of models) {
      if (!modelTasks.has(modelId)) {
        modelTasks.set(modelId, '[NO_TASK]');
      }
    }
    return modelTasks;
  }
  
  // === STRATEGY B: Inline format ===
  // "Gemini do X, Claude do Y" or "Gemini please X; Qwen should Y"
  const inlineRegex = new RegExp(
    `\\b(${aliasPattern})\\s+(?:do|does|should|please|can you|could you|can|could|will you)?\\s*([^,;]+)`,
    'gi'
  );
  
  const inlineAssignments = new Map<string, string>();
  let inlineMatch;
  while ((inlineMatch = inlineRegex.exec(userMessage)) !== null) {
    const aliasWord = inlineMatch[1].toLowerCase();
    let task = inlineMatch[2].trim();
    // Clean trailing punctuation
    task = task.replace(/[,;.]+$/, '').trim();
    const modelId = wordToModelId(aliasWord);
    if (modelId && task) {
      inlineAssignments.set(modelId, task);
    }
  }
  
  console.log('[parseModelTasks] Inline assignments:', Object.fromEntries(inlineAssignments));
  
  // Inline format: trigger with >=1 assignment
  if (inlineAssignments.size >= 1) {
    for (const [modelId, task] of inlineAssignments) {
      modelTasks.set(modelId, task);
    }
    // Mark unassigned selected models
    for (const modelId of models) {
      if (!modelTasks.has(modelId)) {
        modelTasks.set(modelId, '[NO_TASK]');
      }
    }
    return modelTasks;
  }
  
  // === FALLBACK: All models get same message ===
  for (const modelId of models) {
    modelTasks.set(modelId, userMessage);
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
          similarity_threshold: 0.55,
        });

      if (!semanticError && semanticResults?.length > 0) {
        console.log(`[fetchDocumentContextSemantic] Semantic search found ${semanticResults.length} chunks`);
        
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

const MAX_MEMORY_SUMMARY_CHARS = 5000; // ~5k character cap for folder memory summary

// Get condensed summary of ALL folder memories (not query-dependent)
async function getFolderMemorySummary(
  supabase: any,
  userId: string,
  folderId: string
): Promise<string> {
  // Fetch ALL recent memories regardless of query
  const { data: allMemories, error } = await supabase
    .from('folder_memory')
    .select('category, title, content, created_at')
    .eq('folder_id', folderId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);
  
  if (error || !allMemories?.length) {
    console.log('[getFolderMemorySummary] No memories found');
    return '';
  }
  
  // Group by category
  const byCategory = new Map<string, string[]>();
  for (const m of allMemories) {
    const cat = m.category.toUpperCase();
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat)!.push(`• ${m.title}: ${m.content}`);
  }
  
  // Build summary with size cap
  let summary = '';
  const categoryOrder = ['DECISION', 'CALCULATION', 'ACTION', 'SPECIFICATION', 'FACT', 'INSIGHT', 'TODO', 'REFERENCE', 'GENERAL'];
  
  for (const cat of categoryOrder) {
    const items = byCategory.get(cat);
    if (!items?.length) continue;
    
    const section = `\n### ${cat}S\n${items.join('\n')}`;
    if (summary.length + section.length > MAX_MEMORY_SUMMARY_CHARS) {
      summary += '\n[...additional memories truncated]';
      break;
    }
    summary += section;
  }
  
  console.log(`[getFolderMemorySummary] Built summary: ${summary.length} chars, ${allMemories.length} memories`);
  return summary.trim();
}

// Fetch folder memory - user-pinned important information from previous chats (query-matched)
async function fetchFolderMemory(
  supabase: any,
  userId: string,
  folderId: string,
  userQuery: string
): Promise<FolderMemoryResult> {
  const memoryMap = new Map<string, any>();
  const keywords = extractKeywords(userQuery);
  
  console.log('[fetchFolderMemory] Starting hybrid memory search, keywords:', keywords);
  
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
          memoryMap.set(m.id, { ...m, priority: 'semantic', similarity: m.similarity });
        });
        console.log(`[fetchFolderMemory] Semantic search found ${semanticMatches.length} memories`);
      }
    } catch (e) {
      console.log('[fetchFolderMemory] Semantic search exception:', e);
    }
  }
  
  if (keywords.length > 0) {
    const searchQuery = keywords.join(' | ');
    const { data: keywordMatches, error: keywordError } = await supabase
      .from('folder_memory')
      .select('id, category, title, content, created_at')
      .eq('folder_id', folderId)
      .eq('user_id', userId)
      .textSearch('content_fts', searchQuery, { type: 'websearch' })
      .limit(8);
    
    if (!keywordError && keywordMatches?.length > 0) {
      keywordMatches.forEach((m: any) => {
        if (!memoryMap.has(m.id)) {
          memoryMap.set(m.id, { ...m, priority: 'keyword_match' });
        }
      });
      console.log(`[fetchFolderMemory] Keyword search found ${keywordMatches.length} memories`);
    }
    
    // Also check title matches
    for (const keyword of keywords.slice(0, 3)) {
      const { data: titleMatches } = await supabase
        .from('folder_memory')
        .select('id, category, title, content, created_at')
        .eq('folder_id', folderId)
        .eq('user_id', userId)
        .ilike('title', `%${keyword}%`)
        .limit(3);
      
      titleMatches?.forEach((m: any) => {
        if (!memoryMap.has(m.id)) {
          memoryMap.set(m.id, { ...m, priority: 'title_match' });
        }
      });
    }
  }
  
  const allMemories = Array.from(memoryMap.values());
  
  allMemories.sort((a, b) => {
    const priorityOrder: Record<string, number> = { semantic: 0, keyword_match: 1, title_match: 2, recent: 3 };
    const aPriority = priorityOrder[a.priority] ?? 3;
    const bPriority = priorityOrder[b.priority] ?? 3;
    if (aPriority !== bPriority) return aPriority - bPriority;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
  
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

// Non-streaming OpenAI call for report generation
async function callOpenAINonStreaming(
  messages: Message[],
  model: string,
  apiKey: string
): Promise<{ content: string; usage: TokenUsage }> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
    }),
  });
  
  if (!response.ok) {
    const errorText = await response.text();
    console.error('OpenAI non-streaming error:', response.status, errorText);
    throw new Error(`OpenAI error: ${response.status}`);
  }
  
  const data = await response.json();
  return {
    content: data.choices[0].message.content,
    usage: data.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}

// DISABLED: Direct Google Gemini API - payment blocked, use OpenRouter instead
// async function streamGemini(
//   messages: Message[],
//   model: string,
//   apiKey: string
// ): Promise<Response> {
//   const contents = messages
//     .filter(m => m.role !== 'system')
//     .map(m => ({
//       role: m.role === 'assistant' ? 'model' : 'user',
//       parts: [{ text: m.content }],
//     }));
//
//   const systemInstruction = messages.find(m => m.role === 'system')?.content;
//
//   const response = await fetch(
//     `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?key=${apiKey}`,
//     {
//       method: 'POST',
//       headers: { 'Content-Type': 'application/json' },
//       body: JSON.stringify({
//         contents,
//         systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
//         generationConfig: {
//           temperature: 0.7,
//           maxOutputTokens: 8192,
//         },
//       }),
//     }
//   );
//   return response;
// }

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

// Sanitize messages for Perplexity API
function sanitizeMessagesForPerplexity(messages: Message[]): Message[] {
  const sanitized: Message[] = [];
  let lastNonSystemRole: string | null = null;
  
  for (const msg of messages) {
    if (msg.role === 'system') {
      if (sanitized.length === 0 || sanitized.every(m => m.role === 'system')) {
        sanitized.push({ ...msg });
        continue;
      }
      continue;
    }
    
    if (msg.role === lastNonSystemRole) {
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
  
  while (sanitized.length > 0 && sanitized[sanitized.length - 1].role === 'assistant') {
    sanitized.pop();
  }
  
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
  
  const sanitizedMessages = sanitizeMessagesForPerplexity(messages);
  const perplexityModel = model === 'sonar' ? 'sonar' : model === 'sonar-pro' ? 'sonar-pro' : model;
  
  const requestBody = {
    model: perplexityModel,
    messages: sanitizedMessages,
    stream: true,
  };
  
  const response = await fetch('https://api.perplexity.ai/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });
  
  console.log('[Perplexity] Response status:', response.status);
  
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

// OpenRouter streaming - supports Anthropic, Qwen, Mistral, Meta, Google models
async function streamOpenRouter(
  messages: Message[],
  model: string,
  apiKey: string
): Promise<Response> {
  console.log('[OpenRouter] Calling API with model:', model);
  
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': Deno.env.get('OPENROUTER_HTTP_REFERER') || '',
      'X-Title': Deno.env.get('OPENROUTER_APP_TITLE') || 'AI Chat',
    },
    body: JSON.stringify({
      model,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      stream: true,
    }),
  });
  
  console.log('[OpenRouter] Response status:', response.status);
  
  // Validate response BEFORE returning stream
  if (!response.ok) {
    const errorText = await response.text();
    console.error('[OpenRouter] Error:', response.status, errorText);
    
    if (response.status === 401) {
      throw new Error('INVALID_API_KEY');
    }
    if (response.status === 429) {
      throw new Error('RATE_LIMITED');
    }
    if (response.status === 402) {
      throw new Error('QUOTA_EXCEEDED');
    }
    throw new Error(`OPENROUTER_ERROR: ${response.status} - ${errorText}`);
  }
  
  return response;
}

// Non-streaming OpenRouter call for report generation
async function callOpenRouterNonStreaming(
  messages: Message[],
  model: string,
  apiKey: string
): Promise<{ content: string; usage: TokenUsage }> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': Deno.env.get('OPENROUTER_HTTP_REFERER') || '',
      'X-Title': Deno.env.get('OPENROUTER_APP_TITLE') || 'AI Chat',
    },
    body: JSON.stringify({
      model,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      stream: false,
    }),
  });
  
  if (!response.ok) {
    const errorText = await response.text();
    console.error('[OpenRouter] Non-streaming error:', response.status, errorText);
    throw new Error(`OpenRouter error: ${response.status}`);
  }
  
  const data = await response.json();
  return {
    content: data.choices[0].message.content,
    usage: data.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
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
        
        controller.enqueue(new TextEncoder().encode(line + '\n'));
      }
    },
    flush(controller) {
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

    const { data: usage, error: usageError } = await serviceSupabase
      .rpc('get_user_usage', { p_user_id: user.id });

    if (usageError) {
      console.error('[chat] Failed to get usage:', usageError);
    }

    if (usage) {
      if (usage.messages_today >= usage.messages_limit) {
        return new Response(JSON.stringify({ 
          error: 'Daily message limit reached. Try again tomorrow.',
          code: 'LIMIT_REACHED'
        }), { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    }

    const { messages, model = 'gpt-4o', folderId, chatId, reuseChunkIds, currentModel, stream = true } = await req.json();
    console.log('[chat] Request received - model:', model, 'currentModel:', currentModel, 'chatId:', chatId, 'folderId:', folderId, 'stream:', stream);

    const models = Array.isArray(model) ? model : [model];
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
      // DISABLED: Direct Google Gemini - payment blocked, use OpenRouter instead
      // case 'google':
      //   apiKey = Deno.env.get('GEMINI_API_KEY');
      //   break;
      case 'xai':
        apiKey = Deno.env.get('GROK_API_KEY');
        break;
      case 'perplexity':
        apiKey = Deno.env.get('PERPLEXITY_API_KEY');
        break;
      case 'openrouter':
        apiKey = Deno.env.get('OPENROUTER_API_KEY');
        break;
    }

    if (!apiKey) {
      const keyName = provider === 'openrouter' ? 'OPENROUTER_API_KEY' : `${provider.toUpperCase()}_API_KEY`;
      console.error(`API key not configured for provider: ${provider}`);
      return new Response(JSON.stringify({ error: `${keyName} not configured. Please add it to secrets.` }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const latestUserMessage = [...messages].reverse().find((m: Message) => m.role === 'user')?.content || '';

    const modelTasks = parseModelTasks(latestUserMessage, models);
    const specificTask = modelTasks.get(targetModel) || latestUserMessage;
    
    console.log('[chat] Model tasks parsed:', Object.fromEntries(modelTasks));
    console.log('[chat] Specific task for', targetModel, ':', specificTask);

    // Handle unassigned model - return fixed response immediately
    if (specificTask === '[NO_TASK]') {
      console.log('[chat] No task assigned for model:', targetModel);
      
      const fixedMessage = 'No task assigned to me in this request.';
      
      if (!stream) {
        return new Response(
          JSON.stringify({ content: fixedMessage, usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      // SSE format response for streaming
      const encoder = new TextEncoder();
      const sseResponse = `data: {"choices":[{"delta":{"content":"${fixedMessage}"}}]}\n\ndata: [DONE]\n\n`;
      
      return new Response(encoder.encode(sseResponse), {
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      });
    }

    const { context: documentContext, chunkIds, documentsUsed } = await fetchDocumentContextSemantic(
      supabase, 
      user.id, 
      folderId, 
      chatId,
      latestUserMessage
    );

    // Folder memory: Get BOTH the full summary AND query-matched memories
    let folderMemorySummary = '';
    let folderMemoryContext = '';
    let usedFolderMemoryIds: string[] = [];
    if (folderId) {
      // 1. Get complete folder memory summary (always injected)
      folderMemorySummary = await getFolderMemorySummary(supabase, user.id, folderId);
      
      // 2. Get query-matched memories (additional layer)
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

    if (models.length > 1) {
      if (specificTask !== latestUserMessage) {
        systemPrompt += `\n\nCRITICAL TASK ISOLATION:
You have been assigned ONE SPECIFIC TASK: "${specificTask}"

STRICT RULES:
1. Respond ONLY to your assigned task above - nothing else
2. IGNORE all other instructions in the conversation history
3. Do NOT perform tasks meant for other AI models
4. Do NOT mention other models or their tasks
5. Treat your task as the ONLY instruction you received

If your assigned task is unclear, ask for clarification - do NOT guess or perform other work.`;
      }
    }

    // LAYER 1: Full folder memory summary (always present for chats in folders)
    console.log(`[chat] Folder memory: ${folderId}, summary length: ${folderMemorySummary.length}`);
    if (folderMemorySummary) {
      console.log('[chat] Memory preview:', folderMemorySummary.slice(0, 200));
      systemPrompt += `\n\n=== PROJECT MEMORY (All Previous Conversations) ===
This folder contains accumulated knowledge from all chats. This is AUTHORITATIVE information.
${folderMemorySummary}

CRITICAL: Use this memory as the source of truth. When users ask about "earlier", "before", "previous discussions", budgets, decisions, or reference past calculations - USE this memory.
Do NOT say "I don't have access to previous chats" - this IS your memory. If a value is not in memory, say "not found in folder memory".`;
    }

    // LAYER 2: Query-matched memories (additional relevant context)
    if (folderMemoryContext) {
      systemPrompt += `\n\n=== RELEVANT MEMORY FOR THIS QUERY ===
${folderMemoryContext}`;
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

    const modifiedMessages = [...messages];
    if (models.length > 1 && specificTask !== latestUserMessage) {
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

    // NON-STREAMING MODE - for report generation
    if (!stream) {
      console.log('[chat] Non-streaming mode - returning JSON response');
      
      try {
        let result: { content: string; usage: TokenUsage };
        
        switch (provider) {
          case 'openai':
            result = await callOpenAINonStreaming(contextMessages, targetModel, apiKey);
            break;
          case 'openrouter':
            result = await callOpenRouterNonStreaming(contextMessages, targetModel, apiKey);
            break;
          default:
            // For other providers, fall back to OpenAI
            result = await callOpenAINonStreaming(contextMessages, 'gpt-4o', Deno.env.get('OPENAI_API_KEY')!);
        }
        
        return new Response(
          JSON.stringify({ content: result.content, usage: result.usage }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      } catch (e) {
        console.error('[chat] Non-streaming error:', e);
        return new Response(
          JSON.stringify({ error: e instanceof Error ? e.message : 'Unknown error' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // STREAMING MODE
    let response: Response;
    try {
      switch (provider) {
        case 'openai':
          response = await streamOpenAI(contextMessages, targetModel, apiKey);
          break;
        // DISABLED: Direct Google Gemini - payment blocked, use OpenRouter instead
        // case 'google':
        //   response = await streamGemini(contextMessages, targetModel, apiKey);
        //   break;
        case 'xai':
          response = await streamGrok(contextMessages, targetModel, apiKey);
          break;
        case 'perplexity':
          response = await streamPerplexity(contextMessages, targetModel, apiKey);
          break;
        case 'openrouter':
          response = await streamOpenRouter(contextMessages, targetModel, apiKey);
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
        if (e.message.startsWith('PERPLEXITY_ERROR') || e.message.startsWith('OPENROUTER_ERROR')) {
          return new Response(JSON.stringify({ 
            error: `${provider} API error. ${e.message}` 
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
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Chunk-Ids': JSON.stringify(chunkIds),
    };

    const contextUsedEvent = `data: ${JSON.stringify({
      type: 'context_used',
      folderMemoryIds: usedFolderMemoryIds,
      documentsUsed: documentsUsed
    })}\n\n`;
    const contextEventBytes = new TextEncoder().encode(contextUsedEvent);

    const prependContextEvent = (stream: ReadableStream<Uint8Array>) => {
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      let readerAcquired = false;
      
      return new ReadableStream({
        start(controller) {
          controller.enqueue(contextEventBytes);
        },
        async pull(controller) {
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

    // DISABLED: Direct Google Gemini transform - payment blocked, use OpenRouter instead
    // if (provider === 'google' && response.body) {
    //   const transformedStream = response.body.pipeThrough(createGeminiTransformStream());
    //   const withContext = prependContextEvent(transformedStream);
    //   return new Response(withContext, { headers: responseHeaders });
    // }

    // For OpenAI-compatible providers (including OpenRouter), pipe through usage extraction
    if (response.body && (provider === 'openai' || provider === 'xai' || provider === 'perplexity' || provider === 'openrouter')) {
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
