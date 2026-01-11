import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-worker-secret',
};

const WORKER_SECRET = Deno.env.get('WORKER_SECRET');
const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');

interface Job {
  job_id: string;
  job_document_id: string | null;
  job_chat_document_id: string | null;
  job_scope: string;
  job_attempts: number;
  job_user_id: string;
}

// Simple text extraction for plain text files
function extractPlainText(content: string): string {
  return content.trim();
}

// Extract text from PDF using unpdf (fast local extraction)
async function extractTextFromPdfFast(fileData: Blob): Promise<string | null> {
  try {
    const { extractText } = await import("https://esm.sh/unpdf@0.12.1");
    const buffer = await fileData.arrayBuffer();
    const result = await extractText(new Uint8Array(buffer));
    
    // Handle result from unpdf - cast to any to handle various return types
    const resultText = (result as any).text;
    let text = '';
    if (typeof resultText === 'string') {
      text = resultText.trim();
    } else if (Array.isArray(resultText)) {
      text = resultText.join('\n').trim();
    }
    
    // Check if extraction was successful
    if (text.length > 100) {
      console.log('[Worker] unpdf extracted', text.length, 'chars');
      return text;
    }
    return null;
  } catch (error) {
    console.error('[Worker] unpdf extraction failed:', error);
    return null;
  }
}

// Extract text using OpenAI for complex documents
async function extractTextWithOpenAI(fileData: Blob, fileName: string): Promise<string> {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY not configured');
  }

  const base64Data = await blobToBase64(fileData);
  const fileType = fileName.split('.').pop()?.toLowerCase() || '';
  
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: 'Extract all text content from this document. Return only the extracted text, preserving structure where possible. Do not add any commentary.',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `Extract all text from this ${fileType.toUpperCase()} document named "${fileName}":`,
            },
            {
              type: 'image_url',
              image_url: {
                url: `data:application/octet-stream;base64,${base64Data}`,
              },
            },
          ],
        },
      ],
      max_tokens: 8000,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[Worker] OpenAI extraction error:', errorText);
    throw new Error(`OpenAI extraction failed: ${response.status}`);
  }

  const data = await response.json();
  return data.choices[0]?.message?.content || '';
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// Split text into chunks
function splitIntoChunks(text: string, chunkSize = 2000, overlap = 200): string[] {
  const chunks: string[] = [];
  let start = 0;
  
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end));
    start = end - overlap;
    if (start >= text.length) break;
  }
  
  return chunks;
}

// Process a folder document
async function processFolderDocument(
  serviceSupabase: any,
  job: Job
): Promise<{ method: string; chunks: number }> {
  console.log('[Worker] Processing folder document:', job.job_document_id);
  
  // Get document details
  const { data: doc, error: docError } = await serviceSupabase
    .from('documents')
    .select('*')
    .eq('id', job.job_document_id)
    .single();
  
  if (docError || !doc) {
    throw new Error(`Document not found: ${docError?.message}`);
  }
  
  // Update status to processing
  await serviceSupabase.from('documents').update({
    status: 'processing',
    processing_stage: 'parsing',
  }).eq('id', doc.id);
  
  // Download the file
  const { data: fileData, error: downloadError } = await serviceSupabase.storage
    .from('documents')
    .download(doc.file_path);
  
  if (downloadError || !fileData) {
    throw new Error(`Failed to download file: ${downloadError?.message}`);
  }
  
  // Extract text based on file type
  let extractedText = '';
  let extractionMethod = 'unknown';
  const fileExt = doc.file_type?.split('/').pop() || doc.name.split('.').pop()?.toLowerCase();
  
  if (fileExt === 'txt' || fileExt === 'md' || fileExt === 'plain') {
    extractedText = await fileData.text();
    extractionMethod = 'plain';
  } else if (fileExt === 'pdf') {
    // Try fast local extraction first
    extractedText = await extractTextFromPdfFast(fileData) || '';
    extractionMethod = 'unpdf';
    
    // Fall back to OpenAI if needed
    if (extractedText.length < 100) {
      extractedText = await extractTextWithOpenAI(fileData, doc.name);
      extractionMethod = 'openai';
    }
  } else {
    // Use OpenAI for other formats
    extractedText = await extractTextWithOpenAI(fileData, doc.name);
    extractionMethod = 'openai';
  }
  
  if (!extractedText || extractedText.length < 10) {
    throw new Error('No text could be extracted from document');
  }
  
  // Update to chunking stage
  await serviceSupabase.from('documents').update({
    processing_stage: 'chunking',
  }).eq('id', doc.id);
  
  // Split into chunks
  const chunks = splitIntoChunks(extractedText);
  console.log('[Worker] Created', chunks.length, 'chunks');
  
  // Delete old chunks
  await serviceSupabase
    .from('document_chunks')
    .delete()
    .eq('document_id', doc.id);
  
  // Insert new chunks
  const chunkRecords = chunks.map((content, index) => ({
    document_id: doc.id,
    folder_id: doc.folder_id,
    user_id: doc.user_id,
    content,
    chunk_index: index,
  }));
  
  const { error: insertError } = await serviceSupabase
    .from('document_chunks')
    .insert(chunkRecords);
  
  if (insertError) {
    throw new Error(`Failed to insert chunks: ${insertError.message}`);
  }
  
  // Mark document as completed
  await serviceSupabase.from('documents').update({
    status: 'completed',
    processing_stage: 'complete',
    error_message: null,
  }).eq('id', doc.id);
  
  return { method: extractionMethod, chunks: chunks.length };
}

// Process a chat document
async function processChatDocument(
  serviceSupabase: any,
  job: Job
): Promise<{ method: string; chunks: number }> {
  console.log('[Worker] Processing chat document:', job.job_chat_document_id);
  
  // Get document details
  const { data: doc, error: docError } = await serviceSupabase
    .from('chat_documents')
    .select('*')
    .eq('id', job.job_chat_document_id)
    .single();
  
  if (docError || !doc) {
    throw new Error(`Chat document not found: ${docError?.message}`);
  }
  
  // Update status to processing
  await serviceSupabase.from('chat_documents').update({
    status: 'processing',
    processing_stage: 'parsing',
  }).eq('id', doc.id);
  
  // Download the file
  const { data: fileData, error: downloadError } = await serviceSupabase.storage
    .from('chat-documents')
    .download(doc.file_path);
  
  if (downloadError || !fileData) {
    throw new Error(`Failed to download file: ${downloadError?.message}`);
  }
  
  // Extract text based on file type
  let extractedText = '';
  let extractionMethod = 'unknown';
  const fileExt = doc.file_type?.split('/').pop() || doc.name.split('.').pop()?.toLowerCase();
  
  if (fileExt === 'txt' || fileExt === 'md' || fileExt === 'plain') {
    extractedText = await fileData.text();
    extractionMethod = 'plain';
  } else if (fileExt === 'pdf') {
    extractedText = await extractTextFromPdfFast(fileData) || '';
    extractionMethod = 'unpdf';
    
    if (extractedText.length < 100) {
      extractedText = await extractTextWithOpenAI(fileData, doc.name);
      extractionMethod = 'openai';
    }
  } else {
    extractedText = await extractTextWithOpenAI(fileData, doc.name);
    extractionMethod = 'openai';
  }
  
  if (!extractedText || extractedText.length < 10) {
    throw new Error('No text could be extracted from document');
  }
  
  // Update to chunking stage
  await serviceSupabase.from('chat_documents').update({
    processing_stage: 'chunking',
  }).eq('id', doc.id);
  
  // Split into chunks
  const chunks = splitIntoChunks(extractedText);
  console.log('[Worker] Created', chunks.length, 'chunks for chat doc');
  
  // Delete old chunks
  await serviceSupabase
    .from('chat_document_chunks')
    .delete()
    .eq('chat_document_id', doc.id);
  
  // Insert new chunks
  const chunkRecords = chunks.map((content, index) => ({
    chat_document_id: doc.id,
    chat_id: doc.chat_id,
    user_id: doc.user_id,
    content,
    chunk_index: index,
  }));
  
  const { error: insertError } = await serviceSupabase
    .from('chat_document_chunks')
    .insert(chunkRecords);
  
  if (insertError) {
    throw new Error(`Failed to insert chunks: ${insertError.message}`);
  }
  
  // Mark document as completed
  await serviceSupabase.from('chat_documents').update({
    status: 'completed',
    processing_stage: 'complete',
    error_message: null,
  }).eq('id', doc.id);
  
  return { method: extractionMethod, chunks: chunks.length };
}

// Log processing events
async function logProcessingEvent(
  serviceSupabase: any,
  data: {
    user_id: string;
    job_id?: string;
    document_id?: string;
    event_type: string;
    extraction_method?: string;
    duration_ms?: number;
    chunk_count?: number;
    error_message?: string;
    provider?: string;
    model?: string;
    tokens_used?: number;
  }
) {
  try {
    await serviceSupabase.from('processing_logs').insert(data);
  } catch (e) {
    console.error('[Worker] Failed to log event:', e);
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  console.log('[Worker] Invoked at', new Date().toISOString());

  // Validate worker secret
  const workerAuth = req.headers.get('X-Worker-Secret');
  if (workerAuth !== WORKER_SECRET) {
    console.error('[Worker] Invalid worker secret');
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // Use service role for worker operations (bypasses RLS)
  const serviceSupabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  try {
    // Step 1: Claim next job atomically via RPC
    const { data: jobs, error: claimError } = await serviceSupabase
      .rpc('claim_next_document_job');

    if (claimError) {
      console.error('[Worker] Failed to claim job:', claimError);
      return new Response(JSON.stringify({ error: 'Failed to claim job', details: claimError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!jobs || jobs.length === 0) {
      console.log('[Worker] No jobs to process');
      return new Response(JSON.stringify({ message: 'No jobs available' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const job: Job = jobs[0];
    const startTime = Date.now();
    console.log(`[Worker] Processing job ${job.job_id}, attempt ${job.job_attempts}, scope ${job.job_scope}`);

    // Step 2: Check usage limits (atomic get)
    const { data: usage, error: usageError } = await serviceSupabase
      .rpc('get_user_usage', { p_user_id: job.job_user_id });

    if (usageError) {
      console.error('[Worker] Failed to get usage:', usageError);
    }

    if (usage && usage.doc_processing_today >= usage.doc_processing_limit) {
      // Re-queue with backoff to tomorrow
      const tomorrow = new Date();
      tomorrow.setHours(24, 0, 0, 0);
      
      await serviceSupabase.from('document_jobs').update({
        status: 'queued',
        attempts: job.job_attempts - 1, // Don't count this as an attempt
        last_error: 'Daily processing limit reached',
        next_run_at: tomorrow.toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', job.job_id);
      
      console.log('[Worker] User hit daily limit, re-queued for tomorrow');
      return new Response(JSON.stringify({ error: 'Daily processing limit reached' }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    try {
      // Step 3: Process document based on scope
      let result: { method: string; chunks: number };
      
      if (job.job_scope === 'folder') {
        result = await processFolderDocument(serviceSupabase, job);
      } else {
        result = await processChatDocument(serviceSupabase, job);
      }

      // Step 4: Mark job completed
      await serviceSupabase.from('document_jobs').update({
        status: 'completed',
        processing_completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', job.job_id);

      // Atomic increment usage
      await serviceSupabase.rpc('increment_doc_processing', { p_user_id: job.job_user_id });

      // Log success
      await logProcessingEvent(serviceSupabase, {
        user_id: job.job_user_id,
        job_id: job.job_id,
        document_id: job.job_document_id || job.job_chat_document_id || undefined,
        event_type: 'doc_complete',
        extraction_method: result.method,
        duration_ms: Date.now() - startTime,
        chunk_count: result.chunks,
      });

      console.log(`[Worker] Job ${job.job_id} completed in ${Date.now() - startTime}ms using ${result.method}`);
      return new Response(JSON.stringify({ 
        success: true, 
        job_id: job.job_id,
        duration_ms: Date.now() - startTime,
        chunks: result.chunks,
        method: result.method,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } catch (processError) {
      const errorMsg = processError instanceof Error ? processError.message : 'Unknown error';
      console.error(`[Worker] Job ${job.job_id} failed:`, errorMsg);

      // Calculate backoff: 1 min, 5 min, 15 min based on attempts
      const backoffMinutes = [1, 5, 15][Math.min(job.job_attempts - 1, 2)];
      const nextRunAt = new Date(Date.now() + backoffMinutes * 60 * 1000);
      
      // Dead after max attempts
      const newStatus = job.job_attempts >= 3 ? 'dead' : 'queued';
      console.log(`[Worker] Job ${job.job_id} -> ${newStatus}, next_run_at: ${nextRunAt.toISOString()}`);

      await serviceSupabase.from('document_jobs').update({
        status: newStatus,
        last_error: errorMsg,
        next_run_at: nextRunAt.toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', job.job_id);

      // Update document status to failed
      const docTable = job.job_scope === 'folder' ? 'documents' : 'chat_documents';
      const docId = job.job_document_id || job.job_chat_document_id;
      await serviceSupabase.from(docTable).update({
        status: 'failed',
        error_message: errorMsg,
      }).eq('id', docId);

      // Log failure
      await logProcessingEvent(serviceSupabase, {
        user_id: job.job_user_id,
        job_id: job.job_id,
        document_id: docId || undefined,
        event_type: 'doc_fail',
        error_message: errorMsg,
        duration_ms: Date.now() - startTime,
      });

      return new Response(JSON.stringify({ 
        error: errorMsg,
        job_id: job.job_id,
        status: newStatus,
        next_attempt: newStatus === 'queued' ? nextRunAt.toISOString() : null,
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

  } catch (e) {
    console.error('[Worker] Fatal error:', e);
    return new Response(JSON.stringify({ error: 'Worker error', details: e instanceof Error ? e.message : 'Unknown' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
