import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding/base64";
import { extractText } from "https://esm.sh/unpdf@0.12.1";
import mammoth from "https://esm.sh/mammoth@1.8.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB
const MIN_TEXT_LENGTH = 100; // Minimum characters for valid extraction
const CHUNK_BATCH_SIZE = 20; // Process chunks in parallel batches

// Fast local PDF extraction using unpdf (Deno-compatible) - returns pages separately
async function extractTextFromPdfFast(fileData: Blob): Promise<{ pages: string[], totalPages: number } | null> {
  try {
    console.log('Attempting fast local PDF extraction with unpdf...');
    const startTime = Date.now();
    const arrayBuffer = await fileData.arrayBuffer();
    
    const { text, totalPages } = await extractText(new Uint8Array(arrayBuffer));
    
    // unpdf returns text as array of strings (one per page)
    const pages = Array.isArray(text) ? text.map(t => String(t).trim()) : [String(text).trim()];
    const totalChars = pages.reduce((sum, p) => sum + p.length, 0);
    
    if (totalChars > MIN_TEXT_LENGTH) {
      console.log(`Fast PDF extraction successful in ${Date.now() - startTime}ms, extracted ${totalChars} characters from ${totalPages} pages`);
      return { pages, totalPages };
    }
    
    console.log('Fast extraction returned insufficient text, falling back to AI...');
    return null;
  } catch (err) {
    console.log('Fast PDF extraction failed, falling back to AI:', err instanceof Error ? err.message : err);
    return null;
  }
}

// Fast local DOCX extraction using mammoth
async function extractTextFromDocxFast(fileData: Blob): Promise<string | null> {
  try {
    console.log('Attempting fast local DOCX extraction with mammoth...');
    const startTime = Date.now();
    const arrayBuffer = await fileData.arrayBuffer();
    
    const result = await mammoth.extractRawText({ arrayBuffer });
    const text = result.value.trim();
    
    if (text.length > MIN_TEXT_LENGTH) {
      console.log(`Fast DOCX extraction successful in ${Date.now() - startTime}ms, extracted ${text.length} characters`);
      return text;
    }
    
    console.log('Fast DOCX extraction returned insufficient text, falling back to AI...');
    return null;
  } catch (err) {
    console.log('Fast DOCX extraction failed, falling back to AI:', err instanceof Error ? err.message : err);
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

// Split text into chunks, tracking page numbers
interface ChunkWithPage {
  content: string;
  pageNumber: number | null;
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

function splitPagesIntoChunksWithPageNumbers(pages: string[], chunkSize = 2000, overlap = 200): ChunkWithPage[] {
  const chunks: ChunkWithPage[] = [];
  
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const pageText = pages[pageIndex];
    const pageNumber = pageIndex + 1;
    
    // Split this page's text into chunks
    for (let i = 0; i < pageText.length; i += (chunkSize - overlap)) {
      const chunk = pageText.slice(i, i + chunkSize);
      if (chunk.trim().length > 0) {
        chunks.push({ content: chunk, pageNumber });
      }
    }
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

    const { documentId, scope } = await req.json();
    if (!documentId) {
      return new Response(JSON.stringify({ error: 'documentId required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log('Processing folder document:', documentId, 'scope:', scope);

    // Fetch folder document from 'documents' table
    const { data: doc, error: docError } = await supabase
      .from('documents')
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

    console.log('Processing folder document:', doc.name, 'Type:', doc.file_type, 'Folder:', doc.folder_id);

    // Update status to processing and clear any previous error
    await supabase
      .from('documents')
      .update({ status: 'processing', error_message: null, processing_stage: 'parsing' })
      .eq('id', documentId);

    // Download file from 'documents' storage bucket
    const { data: fileData, error: downloadError } = await supabase.storage
      .from('documents')
      .download(doc.file_path);

    if (downloadError || !fileData) {
      const errorMsg = 'Failed to download file from storage';
      console.error('File download error:', downloadError);
      await supabase
        .from('documents')
        .update({ status: 'failed', error_message: errorMsg })
        .eq('id', documentId);
      return new Response(JSON.stringify({ error: errorMsg }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Extract text based on file type
    let textContent = '';
    let extractionMethod = 'unknown';
    let pagesData: string[] | null = null;
    const fileType = doc.file_type?.toLowerCase() || '';
    const fileName = doc.name?.toLowerCase() || '';
    
    const isPdf = fileType.includes('pdf') || fileName.endsWith('.pdf');
    const isDocx = fileType.includes('document') || fileName.endsWith('.docx') || fileName.endsWith('.doc');
    const isTxt = fileType.includes('text') || fileName.endsWith('.txt');

    try {
      if (isTxt) {
        // Plain text files - read directly
        textContent = await fileData.text();
        extractionMethod = 'direct';
        console.log('Extracted text file, length:', textContent.length);
      } else if (isPdf) {
        // Try fast local extraction first (returns pages separately), fall back to AI if needed
        const fastResult = await extractTextFromPdfFast(fileData);
        if (fastResult) {
          pagesData = fastResult.pages;
          textContent = fastResult.pages.join('\n\n');
          extractionMethod = 'unpdf';
        } else {
          textContent = await extractTextWithOpenAI(fileData, doc.name);
          extractionMethod = 'openai';
        }
      } else if (isDocx) {
        // Try fast local DOCX extraction first, fall back to AI if needed
        const fastText = await extractTextFromDocxFast(fileData);
        if (fastText) {
          textContent = fastText;
          extractionMethod = 'mammoth';
        } else {
          console.log('Using OpenAI to extract text from DOCX:', doc.file_type);
          textContent = await extractTextWithOpenAI(fileData, doc.name);
          extractionMethod = 'openai';
        }
      } else {
        // For other formats, try to read as text
        try {
          textContent = await fileData.text();
          extractionMethod = 'direct';
        } catch {
          textContent = `Document: ${doc.name} (Unable to extract text from this format)`;
          extractionMethod = 'fallback';
        }
      }
    } catch (extractError) {
      const errorMsg = extractError instanceof Error ? extractError.message : 'Unknown extraction error';
      console.error('Text extraction error:', extractError);
      
      await supabase
        .from('documents')
        .update({ status: 'failed', error_message: `Text extraction failed: ${errorMsg}` })
        .eq('id', documentId);
      
      return new Response(JSON.stringify({ error: errorMsg }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!textContent || textContent.trim().length === 0) {
      const errorMsg = 'Document appears to be empty or unreadable';
      await supabase
        .from('documents')
        .update({ status: 'failed', error_message: errorMsg })
        .eq('id', documentId);
      
      return new Response(JSON.stringify({ error: errorMsg }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`Extraction method: ${extractionMethod}, text length: ${textContent.length}`);

    // Update stage to chunking
    await supabase.from('documents').update({ processing_stage: 'chunking' }).eq('id', documentId);

    // Split into chunks with page numbers if available
    let chunkInserts: { document_id: string; folder_id: string; user_id: string; content: string; chunk_index: number; page_number: number | null }[];
    
    if (pagesData) {
      // PDF with page data - use page-aware chunking
      const chunksWithPages = splitPagesIntoChunksWithPageNumbers(pagesData);
      console.log('Created', chunksWithPages.length, 'chunks with page numbers from', textContent.length, 'characters');
      
      chunkInserts = chunksWithPages.map((chunk, index) => ({
        document_id: documentId,
        folder_id: doc.folder_id,
        user_id: user.id,
        content: chunk.content,
        chunk_index: index,
        page_number: chunk.pageNumber,
      }));
    } else {
      // Non-PDF or OpenAI extraction - no page numbers
      const chunks = splitIntoChunks(textContent);
      console.log('Created', chunks.length, 'chunks from', textContent.length, 'characters');
      
      chunkInserts = chunks.map((content, index) => ({
        document_id: documentId,
        folder_id: doc.folder_id,
        user_id: user.id,
        content,
        chunk_index: index,
        page_number: null,
      }));
    }

    // Delete existing chunks for this document (in case of reprocessing)
    const { error: deleteError } = await supabase
      .from('document_chunks')
      .delete()
      .eq('document_id', documentId);
    
    if (deleteError) {
      console.error('Error deleting old chunks:', deleteError);
    }

    // Insert chunks in parallel batches for faster processing
    const insertStartTime = Date.now();
    const insertedChunkIds: string[] = [];
    
    for (let i = 0; i < chunkInserts.length; i += CHUNK_BATCH_SIZE) {
      const batch = chunkInserts.slice(i, i + CHUNK_BATCH_SIZE);
      const { data: insertedData, error: chunksError } = await supabase
        .from('document_chunks')
        .insert(batch)
        .select('id');

      if (chunksError) {
        console.error('Chunks insert error:', chunksError);
        await supabase
          .from('documents')
          .update({ status: 'failed', error_message: 'Failed to save chunks' })
          .eq('id', documentId);
        return new Response(JSON.stringify({ error: 'Failed to save chunks' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      
      if (insertedData) {
        insertedChunkIds.push(...insertedData.map(d => d.id));
      }
    }
    console.log(`Inserted ${chunkInserts.length} chunks in ${Date.now() - insertStartTime}ms`);

    // Update stage to embedding generation
    await supabase.from('documents').update({ processing_stage: 'embedding' }).eq('id', documentId);

    // Generate embeddings for chunks (fire and forget - don't block completion)
    if (insertedChunkIds.length > 0) {
      console.log(`Triggering embedding generation for ${insertedChunkIds.length} chunks...`);
      fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/generate-embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': authHeader,
        },
        body: JSON.stringify({
          chunkIds: insertedChunkIds,
          table: 'document_chunks',
        }),
      }).then(res => {
        if (res.ok) {
          console.log('Embedding generation triggered successfully');
        } else {
          console.error('Embedding generation failed:', res.status);
        }
      }).catch(err => {
        console.error('Embedding generation error:', err);
      });
    }

    // Update status to completed
    await supabase
      .from('documents')
      .update({ status: 'completed', processing_stage: 'complete' })
      .eq('id', documentId);

    console.log(`Successfully processed folder document ${doc.name}: ${chunkInserts.length} chunks created using ${extractionMethod}`);

    return new Response(JSON.stringify({ 
      success: true, 
      chunks: chunkInserts.length,
      method: extractionMethod 
    }), {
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
