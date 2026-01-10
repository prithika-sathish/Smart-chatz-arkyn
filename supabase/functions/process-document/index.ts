import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function extractTextWithGemini(fileData: Blob, mimeType: string): Promise<string> {
  const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY');
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not configured');
  }

  // Convert blob to base64
  const arrayBuffer = await fileData.arrayBuffer();
  const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { 
              inline_data: { 
                mime_type: mimeType, 
                data: base64 
              } 
            },
            { 
              text: 'Extract ALL text content from this document. Return only the plain text, preserving structure and paragraphs where possible. Do not add any commentary or formatting - just the document text.' 
            }
          ]
        }]
      })
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Gemini API error:', response.status, errorText);
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const result = await response.json();
  const extractedText = result.candidates?.[0]?.content?.parts?.[0]?.text;
  
  if (!extractedText) {
    throw new Error('No text extracted from document');
  }
  
  return extractedText;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { documentId } = await req.json();
    
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Get document
    const { data: doc, error: docError } = await supabase
      .from('documents')
      .select('*')
      .eq('id', documentId)
      .single();

    if (docError || !doc) {
      console.error('Document not found:', docError);
      return new Response(JSON.stringify({ error: 'Document not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log('Processing document:', doc.name, 'Type:', doc.file_type);

    // Update status to processing
    await supabase.from('documents').update({ status: 'processing' }).eq('id', documentId);

    // Download file
    const { data: fileData, error: fileError } = await supabase.storage
      .from('documents')
      .download(doc.file_path);

    if (fileError) {
      console.error('Failed to download file:', fileError);
      await supabase.from('documents').update({ status: 'failed' }).eq('id', documentId);
      return new Response(JSON.stringify({ error: 'Failed to download file' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Extract text based on file type
    let text = '';
    const isPdf = doc.file_type.includes('pdf') || doc.name.toLowerCase().endsWith('.pdf');
    const isDocx = doc.file_type.includes('document') || doc.name.toLowerCase().endsWith('.docx') || doc.name.toLowerCase().endsWith('.doc');
    const isTxt = doc.file_type.includes('text') || doc.name.toLowerCase().endsWith('.txt');

    try {
      if (isTxt) {
        // Plain text files - read directly
        text = await fileData.text();
        console.log('Extracted text file, length:', text.length);
      } else if (isPdf || isDocx) {
        // Use Gemini to extract text from PDFs and DOCX
        console.log('Using Gemini to extract text from:', doc.file_type);
        const mimeType = isPdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        text = await extractTextWithGemini(fileData, mimeType);
        console.log('Gemini extracted text, length:', text.length);
      } else {
        // For other formats, try to read as text or store basic info
        try {
          text = await fileData.text();
        } catch {
          text = `Document: ${doc.name} (Unable to extract text from this format)`;
        }
      }
    } catch (extractError) {
      console.error('Text extraction error:', extractError);
      // Don't fail completely - store what we can
      text = `Document: ${doc.name}\n\nNote: Full text extraction failed. Error: ${extractError instanceof Error ? extractError.message : 'Unknown error'}`;
    }

    if (!text || text.trim().length === 0) {
      text = `Document: ${doc.name} (Empty or unreadable content)`;
    }

    // Split into chunks (larger chunks for better context)
    const chunkSize = 2000;
    const overlap = 200;
    const chunks: string[] = [];
    
    for (let i = 0; i < text.length; i += (chunkSize - overlap)) {
      const chunk = text.slice(i, i + chunkSize);
      if (chunk.trim().length > 0) {
        chunks.push(chunk);
      }
    }

    console.log('Created', chunks.length, 'chunks');

    // Delete existing chunks for this document (in case of reprocessing)
    await supabase.from('document_chunks').delete().eq('document_id', documentId);

    // Store chunks
    for (let i = 0; i < chunks.length; i++) {
      const { error: chunkError } = await supabase.from('document_chunks').insert({
        document_id: documentId,
        folder_id: doc.folder_id,
        user_id: doc.user_id,
        content: chunks[i],
        chunk_index: i,
      });
      
      if (chunkError) {
        console.error('Error storing chunk', i, ':', chunkError);
      }
    }

    // Update status to completed
    await supabase.from('documents').update({ status: 'completed' }).eq('id', documentId);

    console.log('Document processing complete:', doc.name, 'chunks:', chunks.length);

    return new Response(JSON.stringify({ success: true, chunks: chunks.length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('Process document error:', e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
