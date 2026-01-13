import "https://deno.land/x/xhr@0.3.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const BATCH_SIZE = 50;
const EMBEDDING_MODEL = 'text-embedding-3-small';

interface BackfillProgress {
  processed: number;
  total: number;
  failed: number;
  status: 'running' | 'completed' | 'error';
}

async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const openaiKey = Deno.env.get('OPENAI_API_KEY');
  if (!openaiKey) throw new Error('OPENAI_API_KEY not configured');

  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${openaiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: texts,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`OpenAI API error: ${error}`);
  }

  const data = await response.json();
  return data.data.map((item: { embedding: number[] }) => item.embedding);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Authenticate user
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { table = 'document_chunks', limit = 100 } = await req.json().catch(() => ({}));

    console.log(`[backfill] Starting backfill for ${table}, limit: ${limit}`);

    // Count total chunks without embeddings
    let totalQuery;
    if (table === 'document_chunks') {
      totalQuery = supabase
        .from('document_chunks')
        .select('id', { count: 'exact', head: true })
        .is('embedding', null)
        .eq('user_id', user.id);
    } else {
      totalQuery = supabase
        .from('chat_document_chunks')
        .select('id', { count: 'exact', head: true })
        .is('embedding', null)
        .eq('user_id', user.id);
    }

    const { count: totalMissing } = await totalQuery;
    console.log(`[backfill] Total chunks without embeddings: ${totalMissing}`);

    // Get chunks to process
    let chunksQuery;
    if (table === 'document_chunks') {
      chunksQuery = supabase
        .from('document_chunks')
        .select('id, content')
        .is('embedding', null)
        .eq('user_id', user.id)
        .limit(Math.min(limit, BATCH_SIZE));
    } else {
      chunksQuery = supabase
        .from('chat_document_chunks')
        .select('id, content')
        .is('embedding', null)
        .eq('user_id', user.id)
        .limit(Math.min(limit, BATCH_SIZE));
    }

    const { data: chunks, error: fetchError } = await chunksQuery;
    if (fetchError) {
      throw new Error(`Failed to fetch chunks: ${fetchError.message}`);
    }

    if (!chunks || chunks.length === 0) {
      return new Response(JSON.stringify({
        message: 'No chunks need backfilling',
        processed: 0,
        total: 0,
        remaining: 0,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[backfill] Processing ${chunks.length} chunks`);

    // Generate embeddings
    const texts = chunks.map(c => c.content);
    const embeddings = await generateEmbeddings(texts);

    console.log(`[backfill] Generated ${embeddings.length} embeddings`);

    // Update chunks with embeddings
    let successCount = 0;
    let failedCount = 0;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const embedding = embeddings[i];
      
      const embeddingString = `[${embedding.join(',')}]`;
      
      const { error: updateError } = await supabase
        .from(table)
        .update({ embedding: embeddingString })
        .eq('id', chunk.id);

      if (updateError) {
        console.error(`[backfill] Failed to update chunk ${chunk.id}:`, updateError);
        failedCount++;
      } else {
        successCount++;
      }
    }

    const remaining = (totalMissing || 0) - successCount;

    console.log(`[backfill] Completed: ${successCount} success, ${failedCount} failed, ${remaining} remaining`);

    return new Response(JSON.stringify({
      message: 'Backfill batch completed',
      processed: successCount,
      failed: failedCount,
      total: totalMissing,
      remaining: Math.max(0, remaining),
      hasMore: remaining > 0,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('[backfill] Error:', error);
    return new Response(JSON.stringify({ 
      error: error instanceof Error ? error.message : 'Unknown error',
      status: 'error',
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
