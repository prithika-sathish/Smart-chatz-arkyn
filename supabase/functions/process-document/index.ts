import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding/base64";
import * as pdfjs from "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.0.379/build/pdf.min.mjs";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB
const MIN_TEXT_LENGTH = 100; // Minimum characters for valid extraction

// Fast local PDF extraction using pdf.js
async function extractTextFromPdfFast(fileData: Blob): Promise<string | null> {
  try {
    console.log('Attempting fast local PDF extraction with pdf.js...');
    const startTime = Date.now();
    const arrayBuffer = await fileData.arrayBuffer();
    
    // Load the PDF document
    const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
    const pdfDoc = await loadingTask.promise;
    
    let fullText = '';
    const numPages = pdfDoc.numPages;
    
    // Extract text from each page
    for (let i = 1; i <= numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item: { str?: string }) => item.str || '')
        .join(' ');
      fullText += pageText + '\n\n';
    }
    
    const trimmedText = fullText.trim();
    if (trimmedText.length > MIN_TEXT_LENGTH) {
      console.log(`Fast PDF extraction successful in ${Date.now() - startTime}ms, extracted ${trimmedText.length} characters from ${numPages} pages`);
      return trimmedText;
    }
    
    console.log('Fast extraction returned insufficient text, falling back to AI...');
    return null;
  } catch (err) {
    console.log('Fast PDF extraction failed, falling back to AI:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function extractTextWithOpenAI(fileData: Blob, fileName: string): Promise<string> {
  const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY not configured');
  }

  // Validate file size
  if (fileData.size > MAX_FILE_SIZE) {
    throw new Error(`File too large (${Math.round(fileData.size / 1024 / 1024)}MB). Maximum: 15MB`);
  }

  // Safe base64 encoding using Deno standard library
  const arrayBuffer = await fileData.arrayBuffer();
  const base64 = encodeBase64(new Uint8Array(arrayBuffer));
  
  const isPdf = fileName.toLowerCase().endsWith('.pdf');
  const mimeType = isPdf 
    ? 'application/pdf' 
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  console.log(`Extracting text from ${fileName} (${Math.round(fileData.size / 1024)}KB) using OpenAI`);

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      messages: [{
        role: 'user',
        content: [
          { 
            type: 'file', 
            file: { 
              filename: fileName,
              file_data: `data:${mimeType};base64,${base64}` 
            } 
          },
          { 
            type: 'text', 
            text: 'Extract ALL text content from this document. Return only the plain text, preserving structure and paragraphs. Do not add any commentary or formatting - just the document text.' 
          }
        ]
      }],
      max_tokens: 16000,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('OpenAI API error:', response.status, errorText);
    throw new Error(`OpenAI API error: ${response.status}`);
  }

  const result = await response.json();
  const extractedText = result.choices?.[0]?.message?.content;
  
  if (!extractedText) {
    throw new Error('No text extracted from document');
  }
  
  console.log(`OpenAI extracted ${extractedText.length} characters`);
  return extractedText;
}

function splitIntoChunks(text: string, chunkSize = 2000, overlap = 200): string[] {
  const chunks: string[] = [];
  
  for (let i = 0; i < text.length; i += (chunkSize - overlap)) {
    const chunk = text.slice(i, i + chunkSize);
    if (chunk.trim().length > 0) {
      chunks.push(chunk);
    }
  }
  
  return chunks;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // 1. Require Authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      console.error('Missing Authorization header');
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Create client with user context for RLS
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    // 3. Verify user identity
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      console.error('Auth error:', authError);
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

    // 4. Verify document ownership through RLS-protected query
    const { data: doc, error: docError } = await supabase
      .from('documents')
      .select('*')
      .eq('id', documentId)
      .eq('user_id', user.id)
      .single();

    if (docError || !doc) {
      console.error('Document not found or access denied:', docError);
      return new Response(JSON.stringify({ error: 'Document not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log('Processing document:', doc.name, 'Type:', doc.file_type, 'Size:', doc.file_size, 'User:', user.id);

    // Update status to processing and clear any previous error
    await supabase.from('documents').update({ status: 'processing', error_message: null }).eq('id', documentId);

    // Download file - use service role only for storage access after ownership is verified
    const serviceSupabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { data: fileData, error: fileError } = await serviceSupabase.storage
      .from('documents')
      .download(doc.file_path);

    if (fileError) {
      console.error('Failed to download file:', fileError);
      await supabase.from('documents').update({ 
        status: 'failed', 
        error_message: 'Failed to download file from storage' 
      }).eq('id', documentId);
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
      } else if (isPdf) {
        // Try fast local extraction first, fall back to AI if needed
        const fastText = await extractTextFromPdfFast(fileData);
        if (fastText) {
          text = fastText;
        } else {
          text = await extractTextWithOpenAI(fileData, doc.name);
        }
      } else if (isDocx) {
        // DOCX still needs AI extraction
        console.log('Using OpenAI to extract text from DOCX:', doc.file_type);
        text = await extractTextWithOpenAI(fileData, doc.name);
      } else {
        // For other formats, try to read as text or store basic info
        try {
          text = await fileData.text();
        } catch {
          text = `Document: ${doc.name} (Unable to extract text from this format)`;
        }
      }
    } catch (extractError) {
      const errorMsg = extractError instanceof Error ? extractError.message : 'Unknown extraction error';
      console.error('Text extraction error:', extractError);
      
      // If extraction completely fails, save the error and mark as failed
      await supabase.from('documents').update({ 
        status: 'failed', 
        error_message: `Text extraction failed: ${errorMsg}` 
      }).eq('id', documentId);
      
      return new Response(JSON.stringify({ error: errorMsg }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!text || text.trim().length === 0) {
      await supabase.from('documents').update({ 
        status: 'failed', 
        error_message: 'Document appears to be empty or unreadable' 
      }).eq('id', documentId);
      
      return new Response(JSON.stringify({ error: 'Empty document' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Split into chunks (2000 chars with 200 overlap)
    const chunks = splitIntoChunks(text);
    console.log('Created', chunks.length, 'chunks from', text.length, 'characters');

    // Delete existing chunks for this document (in case of reprocessing)
    await supabase.from('document_chunks').delete().eq('document_id', documentId);

    // Store chunks
    const chunkInserts = chunks.map((content, index) => ({
      document_id: documentId,
      folder_id: doc.folder_id,
      user_id: user.id,
      content,
      chunk_index: index,
    }));

    const { error: chunksError } = await supabase.from('document_chunks').insert(chunkInserts);
    
    if (chunksError) {
      console.error('Error storing chunks:', chunksError);
      await supabase.from('documents').update({ 
        status: 'failed', 
        error_message: 'Failed to save document chunks' 
      }).eq('id', documentId);
      return new Response(JSON.stringify({ error: 'Failed to save chunks' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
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
