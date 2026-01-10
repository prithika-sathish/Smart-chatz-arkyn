import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function splitIntoChunks(text: string, chunkSize = 1000, overlap = 200): string[] {
  const chunks: string[] = [];
  let start = 0;
  
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end));
    start = end - overlap;
    if (start >= text.length - overlap) break;
  }
  
  return chunks;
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

    const { documentId } = await req.json();
    if (!documentId) {
      return new Response(JSON.stringify({ error: 'documentId required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Fetch chat document
    const { data: doc, error: docError } = await supabase
      .from('chat_documents')
      .select('*')
      .eq('id', documentId)
      .eq('user_id', user.id)
      .single();

    if (docError || !doc) {
      console.error('Document fetch error:', docError);
      return new Response(JSON.stringify({ error: 'Document not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Update status to processing
    await supabase
      .from('chat_documents')
      .update({ status: 'processing' })
      .eq('id', documentId);

    // Download file from storage
    const { data: fileData, error: downloadError } = await supabase.storage
      .from('chat-documents')
      .download(doc.file_path);

    if (downloadError || !fileData) {
      console.error('File download error:', downloadError);
      await supabase
        .from('chat_documents')
        .update({ status: 'failed' })
        .eq('id', documentId);
      return new Response(JSON.stringify({ error: 'Failed to download file' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Extract text based on file type
    let textContent = '';
    const fileType = doc.file_type.toLowerCase();

    if (fileType === 'text/plain' || doc.name.endsWith('.txt')) {
      textContent = await fileData.text();
    } else if (fileType === 'application/pdf' || doc.name.endsWith('.pdf')) {
      // For PDFs, store metadata for now (full parsing would need additional libraries)
      textContent = `[PDF Document: ${doc.name}]\nThis is a PDF file. Content extraction is limited.`;
    } else if (
      fileType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      doc.name.endsWith('.docx')
    ) {
      textContent = `[Word Document: ${doc.name}]\nThis is a DOCX file. Content extraction is limited.`;
    } else {
      textContent = `[Document: ${doc.name}]\nFile type: ${fileType}`;
    }

    // Split into chunks
    const chunks = splitIntoChunks(textContent);

    // Insert chunks
    const chunkInserts = chunks.map((content, index) => ({
      chat_document_id: documentId,
      chat_id: doc.chat_id,
      user_id: user.id,
      content,
      chunk_index: index,
    }));

    const { error: chunksError } = await supabase
      .from('chat_document_chunks')
      .insert(chunkInserts);

    if (chunksError) {
      console.error('Chunks insert error:', chunksError);
      await supabase
        .from('chat_documents')
        .update({ status: 'failed' })
        .eq('id', documentId);
      return new Response(JSON.stringify({ error: 'Failed to save chunks' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Update status to completed
    await supabase
      .from('chat_documents')
      .update({ status: 'completed' })
      .eq('id', documentId);

    console.log(`Processed chat document ${documentId}: ${chunks.length} chunks created`);

    return new Response(JSON.stringify({ success: true, chunks: chunks.length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('Process chat document error:', e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
