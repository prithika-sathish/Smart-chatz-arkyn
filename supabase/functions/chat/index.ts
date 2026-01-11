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

const MAX_CONTEXT_CHARS = 12000;
const MAX_CHUNKS = 18;

function getProviderFromModel(model: string): 'openai' | 'google' | 'xai' | 'perplexity' {
  if (model.startsWith('gpt')) return 'openai';
  if (model.startsWith('gemini')) return 'google';
  if (model.startsWith('grok')) return 'xai';
  if (model.startsWith('sonar')) return 'perplexity';
  return 'openai'; // default
}

function extractKeywords(text: string): string[] {
  // Extract meaningful keywords from user query for relevance matching
  const stopWords = new Set(['the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'but', 'in', 'with', 'to', 'for', 'of', 'it', 'this', 'that', 'what', 'how', 'why', 'when', 'where', 'who', 'can', 'will', 'do', 'does', 'did', 'have', 'has', 'had', 'be', 'been', 'being', 'are', 'was', 'were', 'would', 'could', 'should', 'may', 'might', 'must', 'shall', 'about', 'from', 'into', 'through', 'during', 'before', 'after', 'above', 'below', 'between', 'under', 'again', 'further', 'then', 'once', 'here', 'there', 'all', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just', 'also', 'now', 'me', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'i', 'you', 'he', 'she', 'we', 'they', 'tell', 'give', 'get', 'make', 'know', 'think', 'take', 'see', 'come', 'want', 'look', 'use', 'find', 'go', 'say']);
  
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !stopWords.has(word))
    .slice(0, 8);
}

async function fetchDocumentContext(
  supabase: any,
  userId: string,
  folderId?: string,
  chatId?: string,
  userQuery?: string
): Promise<DocumentContextResult> {
  const contexts: string[] = [];
  const chunkIds: string[] = [];
  let totalChars = 0;

  // Extract keywords from user's latest message for relevance
  const keywords = userQuery ? extractKeywords(userQuery) : [];
  console.log('Search keywords:', keywords);

  // Fetch folder-level document chunks (max 12)
  if (folderId) {
    let folderChunks: any[] = [];
    
    if (keywords.length > 0) {
      // Try text search for relevance
      const searchQuery = keywords.join(' | ');
      const { data, error } = await supabase
        .from('document_chunks')
        .select('id, content, documents(name)')
        .eq('folder_id', folderId)
        .eq('user_id', userId)
        .textSearch('content', searchQuery, { type: 'websearch', config: 'english' })
        .limit(12);
      
      if (!error && data?.length) {
        folderChunks = data;
        console.log(`Text search found ${folderChunks.length} relevant folder chunks`);
      }
    }
    
    // Fallback to regular query if text search found nothing
    if (folderChunks.length === 0) {
      const { data } = await supabase
        .from('document_chunks')
        .select('id, content, documents(name)')
        .eq('folder_id', folderId)
        .eq('user_id', userId)
        .order('chunk_index', { ascending: true })
        .limit(12);
      
      if (data?.length) {
        folderChunks = data;
        console.log(`Fallback query found ${folderChunks.length} folder chunks`);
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

  // Fetch chat-level document chunks (max 6)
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
        .limit(6);
      
      if (!error && data?.length) {
        chatChunks = data;
        console.log(`Text search found ${chatChunks.length} relevant chat chunks`);
      }
    }
    
    // Fallback
    if (chatChunks.length === 0) {
      const { data } = await supabase
        .from('chat_document_chunks')
        .select('id, content, chat_documents(name)')
        .eq('chat_id', chatId)
        .eq('user_id', userId)
        .order('chunk_index', { ascending: true })
        .limit(6);
      
      if (data?.length) {
        chatChunks = data;
        console.log(`Fallback query found ${chatChunks.length} chat chunks`);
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

  console.log(`Document context: ${chunkIds.length} chunks, ${finalContext.length} chars`);
  
  return { context: finalContext, chunkIds };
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
    }),
  });
  
  // Check for quota/billing errors specifically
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
  // Convert messages to Gemini format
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
    }),
  });
  return response;
}

async function streamPerplexity(
  messages: Message[],
  model: string,
  apiKey: string
): Promise<Response> {
  console.log('Calling Perplexity API with model:', model);
  console.log('API key present:', !!apiKey, 'length:', apiKey?.length);
  
  const response = await fetch('https://api.perplexity.ai/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
    }),
  });
  
  console.log('Perplexity response status:', response.status);
  
  if (response.status === 401) {
    const errorText = await response.text();
    console.error('Perplexity 401 error (invalid API key):', errorText);
    throw new Error('INVALID_API_KEY');
  }
  if (response.status === 429) {
    const errorText = await response.text();
    console.error('Perplexity 429 error:', errorText);
    throw new Error('RATE_LIMITED');
  }
  if (response.status === 402 || response.status === 403) {
    const errorText = await response.text();
    console.error('Perplexity payment/quota error:', errorText);
    throw new Error('QUOTA_EXCEEDED');
  }
  if (!response.ok) {
    const errorText = await response.text();
    console.error('Perplexity error:', response.status, errorText);
    throw new Error(`PERPLEXITY_ERROR: ${response.status}`);
  }
  
  return response;
}

// Transform Gemini streaming response to OpenAI format
function createGeminiTransformStream(): TransformStream {
  let buffer = '';
  
  return new TransformStream({
    transform(chunk, controller) {
      const text = new TextDecoder().decode(chunk);
      buffer += text;
      
      // Gemini returns JSON array chunks
      try {
        // Try to parse complete JSON objects
        const lines = buffer.split('\n');
        buffer = '';
        
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === '[' || trimmed === ']' || trimmed === ',') continue;
          
          // Remove leading comma if present
          const jsonStr = trimmed.startsWith(',') ? trimmed.slice(1) : trimmed;
          
          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (content) {
              // Convert to OpenAI SSE format
              const sseData = {
                choices: [{ delta: { content } }]
              };
              controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(sseData)}\n\n`));
            }
          } catch {
            // Incomplete JSON, add back to buffer
            buffer += line + '\n';
          }
        }
      } catch {
        // Keep accumulating
      }
    },
    flush(controller) {
      controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
    }
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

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

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { messages, model = 'gpt-4o', folderId, chatId, reuseChunkIds } = await req.json();
    console.log('[chat] Request received - model:', model, 'chatId:', chatId, 'folderId:', folderId);
    const provider = getProviderFromModel(model);
    console.log('[chat] Provider detected:', provider);

    // Get API key based on provider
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

    // Get user's latest message for keyword extraction
    const latestUserMessage = [...messages].reverse().find((m: Message) => m.role === 'user')?.content || '';

    // Fetch document context with keyword-based relevance
    const { context: documentContext, chunkIds } = await fetchDocumentContext(
      supabase, 
      user.id, 
      folderId, 
      chatId,
      latestUserMessage
    );

    // Build system prompt with document context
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

    if (documentContext) {
      systemPrompt += `\n\nYou have access to the following document context. Use this information to answer questions when relevant:\n\n${documentContext}`;
    }

    // Build context from last 20 messages
    const contextMessages: Message[] = [
      { role: 'system', content: systemPrompt },
      ...messages.slice(-20),
    ];

    // Route to appropriate provider with error handling
    let response: Response;
    try {
      switch (provider) {
        case 'openai':
          response = await streamOpenAI(contextMessages, model, apiKey);
          break;
        case 'google':
          response = await streamGemini(contextMessages, model, apiKey);
          break;
        case 'xai':
          response = await streamGrok(contextMessages, model, apiKey);
          break;
        case 'perplexity':
          response = await streamPerplexity(contextMessages, model, apiKey);
          break;
        default:
          response = await streamOpenAI(contextMessages, model, apiKey);
      }
    } catch (e) {
      console.error('Provider error:', e);
      
      // Handle specific error types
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

    // Add chunk IDs to response headers for client to store in metadata
    const responseHeaders = { 
      ...corsHeaders, 
      'Content-Type': 'text/event-stream',
      'X-Chunk-Ids': JSON.stringify(chunkIds),
    };

    // Transform Gemini response to OpenAI format for consistent client handling
    if (provider === 'google' && response.body) {
      const transformedStream = response.body.pipeThrough(createGeminiTransformStream());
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
