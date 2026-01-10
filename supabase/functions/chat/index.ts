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

function getProviderFromModel(model: string): 'openai' | 'google' | 'xai' {
  if (model.startsWith('gpt')) return 'openai';
  if (model.startsWith('gemini')) return 'google';
  if (model.startsWith('grok')) return 'xai';
  return 'openai'; // default
}

async function fetchDocumentContext(
  supabase: any,
  userId: string,
  folderId?: string,
  chatId?: string
): Promise<string> {
  const contexts: string[] = [];

  // Fetch folder-level document chunks
  if (folderId) {
    const { data: folderChunks } = await supabase
      .from('document_chunks')
      .select('content, documents(name)')
      .eq('folder_id', folderId)
      .eq('user_id', userId)
      .limit(20);

    if (folderChunks?.length) {
      contexts.push('=== Folder Documents ===');
      folderChunks.forEach((chunk: any) => {
        const docName = chunk.documents?.name || 'Unknown';
        contexts.push(`[${docName}]: ${chunk.content}`);
      });
    }
  }

  // Fetch chat-level document chunks
  if (chatId) {
    const { data: chatChunks } = await supabase
      .from('chat_document_chunks')
      .select('content, chat_documents(name)')
      .eq('chat_id', chatId)
      .eq('user_id', userId)
      .limit(20);

    if (chatChunks?.length) {
      contexts.push('=== Chat Documents ===');
      chatChunks.forEach((chunk: any) => {
        const docName = chunk.chat_documents?.name || 'Unknown';
        contexts.push(`[${docName}]: ${chunk.content}`);
      });
    }
  }

  return contexts.join('\n');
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

    const { messages, model = 'gpt-4o', folderId, chatId } = await req.json();
    const provider = getProviderFromModel(model);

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
    }

    if (!apiKey) {
      console.error(`API key not configured for provider: ${provider}`);
      return new Response(JSON.stringify({ error: `${provider.toUpperCase()}_API_KEY not configured` }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Fetch document context
    const documentContext = await fetchDocumentContext(supabase, user.id, folderId, chatId);
    console.log('Document context length:', documentContext?.length || 0);
    if (documentContext) {
      console.log('Document context preview:', documentContext.substring(0, 200));
    }

    // Build system prompt with document context
    let systemPrompt = `You are a helpful AI assistant. Be concise, accurate, and friendly.

IMPORTANT FORMATTING RULES:
- Never use markdown formatting in your responses
- Do not use asterisks (*) for emphasis or bold text
- Do not use hashtags (#) for headers
- Do not use backticks for code blocks
- Write in plain, natural conversational text
- Use line breaks and paragraphs for structure instead of markdown symbols
- Speak naturally like a human would in conversation`;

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
        default:
          response = await streamOpenAI(contextMessages, model, apiKey);
      }
    } catch (e) {
      console.error('Provider error:', e);
      
      // Handle specific error types
      if (e instanceof Error) {
        if (e.message === 'QUOTA_EXCEEDED') {
          return new Response(JSON.stringify({ 
            error: 'OpenAI API quota exceeded. Please add billing credits at platform.openai.com/account/billing' 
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

    // Transform Gemini response to OpenAI format for consistent client handling
    if (provider === 'google' && response.body) {
      const transformedStream = response.body.pipeThrough(createGeminiTransformStream());
      return new Response(transformedStream, {
        headers: { ...corsHeaders, 'Content-Type': 'text/event-stream' },
      });
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, 'Content-Type': 'text/event-stream' },
    });
  } catch (e) {
    console.error('Chat error:', e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
