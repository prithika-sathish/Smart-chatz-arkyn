import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const BATCH_SIZE = 50; // OpenAI allows up to 2048 inputs, but 50 is safe for size limits
const EMBEDDING_MODEL = 'text-embedding-3-small'; // Fast, cheap, 1536 dimensions

interface ChunkData {
  id: string;
  content: string;
}

async function generateEmbeddings(texts: string[], apiKey: string): Promise<number[][]> {
  console.log(`[generateEmbeddings] Generating embeddings for ${texts.length} texts`);
  
  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: texts,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[generateEmbeddings] OpenAI error:', response.status, errorText);
    throw new Error(`OpenAI API error: ${response.status}`);
  }

  const result = await response.json();
  return result.data.map((item: any) => item.embedding);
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

    const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
    if (!OPENAI_API_KEY) {
      console.error('[generateEmbeddings] OPENAI_API_KEY not configured');
      return new Response(JSON.stringify({ error: 'OPENAI_API_KEY not configured' }), {
        status: 500,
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

    const { chunkIds, table } = await req.json();
    
    if (!chunkIds?.length) {
      return new Response(JSON.stringify({ error: 'chunkIds required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!table || !['document_chunks', 'chat_document_chunks', 'folder_memory'].includes(table)) {
      return new Response(JSON.stringify({ error: 'Invalid table. Must be document_chunks, chat_document_chunks, or folder_memory' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[generateEmbeddings] Processing ${chunkIds.length} chunks from ${table}`);

    // Fetch chunks that need embeddings
    const { data: chunks, error: fetchError } = await supabase
      .from(table)
      .select('id, content')
      .in('id', chunkIds)
      .eq('user_id', user.id);

    if (fetchError) {
      console.error('[generateEmbeddings] Fetch error:', fetchError);
      return new Response(JSON.stringify({ error: 'Failed to fetch chunks' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!chunks?.length) {
      console.log('[generateEmbeddings] No chunks found');
      return new Response(JSON.stringify({ success: true, processed: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[generateEmbeddings] Found ${chunks.length} chunks to process`);

    // Process in batches
    let processedCount = 0;
    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
      const batch = chunks.slice(i, i + BATCH_SIZE) as ChunkData[];
      const texts = batch.map(c => c.content.slice(0, 8000)); // Limit text length for API

      try {
        const embeddings = await generateEmbeddings(texts, OPENAI_API_KEY);
        
        // Update each chunk with its embedding
        for (let j = 0; j < batch.length; j++) {
          const { error: updateError } = await supabase
            .from(table)
            .update({ embedding: embeddings[j] })
            .eq('id', batch[j].id);

          if (updateError) {
            console.error(`[generateEmbeddings] Update error for ${batch[j].id}:`, updateError);
          } else {
            processedCount++;
          }
        }
        
        console.log(`[generateEmbeddings] Batch ${Math.floor(i / BATCH_SIZE) + 1} complete: ${batch.length} embeddings`);
      } catch (batchError) {
        console.error(`[generateEmbeddings] Batch error:`, batchError);
        // Continue with next batch
      }
    }

    console.log(`[generateEmbeddings] Complete: ${processedCount}/${chunks.length} embeddings generated`);

    return new Response(JSON.stringify({ 
      success: true, 
      processed: processedCount,
      total: chunks.length,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('[generateEmbeddings] Error:', e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
