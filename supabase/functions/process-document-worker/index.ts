import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding/base64";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-worker-secret',
};

const WORKER_SECRET = Deno.env.get('WORKER_SECRET');
const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');

// Hard guardrails
const MAX_FILE_SIZE_MB = 20;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const EXTRACTION_TIMEOUT_MS = 120000; // 2 minutes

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

// Extract text from DOCX using mammoth
async function extractTextFromDocx(fileData: Blob): Promise<string | null> {
  try {
    const mammoth = await import("https://esm.sh/mammoth@1.8.0");
    const buffer = await fileData.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    
    const text = result.value?.trim() || '';
    
    if (text.length > 50) {
      console.log('[Worker] mammoth extracted', text.length, 'chars from DOCX');
      return text;
    }
    return null;
  } catch (error) {
    console.error('[Worker] mammoth DOCX extraction failed:', error);
    return null;
  }
}

// Extract text using OpenAI Responses API with proper PDF handling
async function extractTextWithOpenAI(fileData: Blob, fileName: string): Promise<string> {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY not configured');
  }

  const startTime = Date.now();
  
  // Convert blob to Uint8Array and encode with Deno std (safe, no string concat)
  const buffer = await fileData.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const base64Data = encodeBase64(bytes);
  
  console.log(`[Worker] Base64 encoding took ${Date.now() - startTime}ms for ${bytes.length} bytes`);

  // Create AbortController for timeout (hard cancel)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    console.log('[Worker] Aborting OpenAI request due to timeout');
    controller.abort();
  }, EXTRACTION_TIMEOUT_MS);

  try {
    // Use OpenAI Responses API with inline input_file (documented approach)
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        input: [
          {
            role: 'user',
            content: [
              {
                type: 'input_file',
                filename: fileName,
                file_data: `data:application/pdf;base64,${base64Data}`,
              },
              {
                type: 'input_text',
                text: 'Extract all text content from this PDF document. Return only the extracted text, preserving structure and formatting. Do not add any commentary.',
              },
            ],
          },
        ],
      }),
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[Worker] OpenAI Responses API error:', response.status, errorText);
      throw new Error(`OpenAI extraction failed: ${response.status} - ${errorText.slice(0, 200)}`);
    }

    const data = await response.json();
    
    // Responses API returns output_text directly or in output array
    const extractedText = data.output_text || 
                         data.output?.[0]?.content?.[0]?.text || 
                         data.output?.find((o: any) => o.type === 'message')?.content?.find((c: any) => c.type === 'output_text')?.text ||
                         '';
    
    const duration = Date.now() - startTime;
    console.log(`[Worker] OpenAI extraction took ${duration}ms, extracted ${extractedText.length} chars`);
    
    if (extractedText.length < 50) {
      throw new Error('OpenAI returned insufficient text from PDF');
    }
    
    return extractedText;
  } catch (error) {
    clearTimeout(timeoutId);
    
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`PDF extraction timed out after ${EXTRACTION_TIMEOUT_MS / 1000} seconds`);
    }
    throw error;
  }
}

// Generator function to stream chunks one at a time (memory-efficient)
function* generateChunks(text: string, chunkSize = 2000, overlap = 200): Generator<string> {
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    yield text.slice(start, end);
    
    // If we reached the end of the text, stop immediately
    if (end === text.length) break;
    
    // Move start forward for proper overlap
    start = end - overlap;
  }
}

// Process a folder document
async function processFolderDocument(
  serviceSupabase: any,
  job: Job
): Promise<{ method: string; chunks: number; duration_ms: number }> {
  console.log('[Worker] Processing folder document:', job.job_document_id);
  const extractionStartTime = Date.now();
  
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
  
  // HARD GUARDRAIL: Validate file size before extraction
  if (fileData.size > MAX_FILE_SIZE_BYTES) {
    const sizeMB = (fileData.size / 1024 / 1024).toFixed(1);
    throw new Error(`File too large (${sizeMB}MB). Maximum allowed is ${MAX_FILE_SIZE_MB}MB.`);
  }
  
  console.log(`[Worker] Downloaded ${doc.name}, size: ${(fileData.size / 1024).toFixed(1)}KB`);
  
  // Extract text based on file type
  let extractedText = '';
  let extractionMethod = 'unknown';
  const fileExt = doc.file_type?.split('/').pop() || doc.name.split('.').pop()?.toLowerCase();
  
  if (fileExt === 'txt' || fileExt === 'md' || fileExt === 'plain') {
    extractedText = await fileData.text();
    extractionMethod = 'plain';
  } else if (fileExt === 'pdf') {
    // Try fast local extraction first
    console.log('[Worker] Attempting unpdf extraction...');
    extractedText = await extractTextFromPdfFast(fileData) || '';
    extractionMethod = 'unpdf';
    
    // Fall back to OpenAI if needed
    if (extractedText.length < 100) {
      console.log('[Worker] unpdf insufficient, falling back to OpenAI...');
      extractedText = await extractTextWithOpenAI(fileData, doc.name);
      extractionMethod = 'openai';
    }
  } else if (fileExt === 'docx' || fileExt === 'vnd.openxmlformats-officedocument.wordprocessingml.document') {
    // Handle DOCX files with mammoth
    console.log('[Worker] Attempting mammoth DOCX extraction...');
    extractedText = await extractTextFromDocx(fileData) || '';
    extractionMethod = 'mammoth';
    
    // Fall back to OpenAI if mammoth fails
    if (extractedText.length < 50) {
      console.log('[Worker] mammoth insufficient, falling back to OpenAI...');
      extractedText = await extractTextWithOpenAI(fileData, doc.name);
      extractionMethod = 'openai';
    }
  } else {
    // Use OpenAI for other formats
    console.log('[Worker] Using OpenAI for non-PDF format:', fileExt);
    extractedText = await extractTextWithOpenAI(fileData, doc.name);
    extractionMethod = 'openai';
  }
  
  const extractionDuration = Date.now() - extractionStartTime;
  console.log(`[Worker] Extraction complete: method=${extractionMethod}, chars=${extractedText.length}, duration=${extractionDuration}ms`);
  
  if (!extractedText || extractedText.length < 10) {
    throw new Error('No text could be extracted from document');
  }
  
  // Update to chunking stage
  await serviceSupabase.from('documents').update({
    processing_stage: 'chunking',
  }).eq('id', doc.id);
  
  // Store text length before streaming
  const textLength = extractedText.length;
  console.log('[Worker] Starting streaming chunk insertion for', textLength, 'chars');
  
  // Delete old chunks before inserting new ones
  await serviceSupabase
    .from('document_chunks')
    .delete()
    .eq('document_id', doc.id);
  
  // Stream chunks and insert in small batches to minimize memory usage
  const BATCH_SIZE = 5;
  let chunkIndex = 0;
  let batch: { document_id: string; folder_id: string; user_id: string; content: string; chunk_index: number }[] = [];
  
  for (const content of generateChunks(extractedText)) {
    batch.push({
      document_id: doc.id,
      folder_id: doc.folder_id,
      user_id: doc.user_id,
      content,
      chunk_index: chunkIndex++,
    });
    
    if (batch.length >= BATCH_SIZE) {
      const { error: insertError } = await serviceSupabase
        .from('document_chunks')
        .insert(batch);
      
      if (insertError) {
        throw new Error(`Failed to insert chunk batch at index ${chunkIndex - BATCH_SIZE}: ${insertError.message}`);
      }
      batch = []; // Clear batch from memory
    }
  }
  
  // Insert remaining chunks
  if (batch.length > 0) {
    const { error: insertError } = await serviceSupabase
      .from('document_chunks')
      .insert(batch);
    
    if (insertError) {
      throw new Error(`Failed to insert final chunk batch: ${insertError.message}`);
    }
  }
  
  // Free extracted text from memory
  extractedText = '';
  
  console.log('[Worker] Inserted', chunkIndex, 'chunks successfully');
  
  // Mark document as completed
  await serviceSupabase.from('documents').update({
    status: 'completed',
    processing_stage: 'complete',
    error_message: null,
  }).eq('id', doc.id);
  
  return { method: extractionMethod, chunks: chunkIndex, duration_ms: extractionDuration };
}

// Process a chat document
async function processChatDocument(
  serviceSupabase: any,
  job: Job
): Promise<{ method: string; chunks: number; duration_ms: number }> {
  console.log('[Worker] Processing chat document:', job.job_chat_document_id);
  const extractionStartTime = Date.now();
  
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
  
  // HARD GUARDRAIL: Validate file size before extraction
  if (fileData.size > MAX_FILE_SIZE_BYTES) {
    const sizeMB = (fileData.size / 1024 / 1024).toFixed(1);
    throw new Error(`File too large (${sizeMB}MB). Maximum allowed is ${MAX_FILE_SIZE_MB}MB.`);
  }
  
  console.log(`[Worker] Downloaded ${doc.name}, size: ${(fileData.size / 1024).toFixed(1)}KB`);
  
  // Extract text based on file type
  let extractedText = '';
  let extractionMethod = 'unknown';
  const fileExt = doc.file_type?.split('/').pop() || doc.name.split('.').pop()?.toLowerCase();
  
  if (fileExt === 'txt' || fileExt === 'md' || fileExt === 'plain') {
    extractedText = await fileData.text();
    extractionMethod = 'plain';
  } else if (fileExt === 'pdf') {
    // Try fast local extraction first
    console.log('[Worker] Attempting unpdf extraction...');
    extractedText = await extractTextFromPdfFast(fileData) || '';
    extractionMethod = 'unpdf';
    
    // Fall back to OpenAI if needed
    if (extractedText.length < 100) {
      console.log('[Worker] unpdf insufficient, falling back to OpenAI...');
      extractedText = await extractTextWithOpenAI(fileData, doc.name);
      extractionMethod = 'openai';
    }
  } else if (fileExt === 'docx' || fileExt === 'vnd.openxmlformats-officedocument.wordprocessingml.document') {
    // Handle DOCX files with mammoth
    console.log('[Worker] Attempting mammoth DOCX extraction...');
    extractedText = await extractTextFromDocx(fileData) || '';
    extractionMethod = 'mammoth';
    
    // Fall back to OpenAI if mammoth fails
    if (extractedText.length < 50) {
      console.log('[Worker] mammoth insufficient, falling back to OpenAI...');
      extractedText = await extractTextWithOpenAI(fileData, doc.name);
      extractionMethod = 'openai';
    }
  } else {
    // Use OpenAI for other formats
    console.log('[Worker] Using OpenAI for non-PDF format:', fileExt);
    extractedText = await extractTextWithOpenAI(fileData, doc.name);
    extractionMethod = 'openai';
  }
  
  const extractionDuration = Date.now() - extractionStartTime;
  console.log(`[Worker] Extraction complete: method=${extractionMethod}, chars=${extractedText.length}, duration=${extractionDuration}ms`);
  
  if (!extractedText || extractedText.length < 10) {
    throw new Error('No text could be extracted from document');
  }
  
  // Update to chunking stage
  await serviceSupabase.from('chat_documents').update({
    processing_stage: 'chunking',
  }).eq('id', doc.id);
  
  // Store text length before streaming
  const textLength = extractedText.length;
  console.log('[Worker] Starting streaming chunk insertion for chat doc,', textLength, 'chars');
  
  // Delete old chunks before inserting new ones
  await serviceSupabase
    .from('chat_document_chunks')
    .delete()
    .eq('chat_document_id', doc.id);
  
  // Stream chunks and insert in small batches to minimize memory usage
  const BATCH_SIZE = 5;
  let chunkIndex = 0;
  let batch: { chat_document_id: string; chat_id: string; user_id: string; content: string; chunk_index: number }[] = [];
  
  for (const content of generateChunks(extractedText)) {
    batch.push({
      chat_document_id: doc.id,
      chat_id: doc.chat_id,
      user_id: doc.user_id,
      content,
      chunk_index: chunkIndex++,
    });
    
    if (batch.length >= BATCH_SIZE) {
      const { error: insertError } = await serviceSupabase
        .from('chat_document_chunks')
        .insert(batch);
      
      if (insertError) {
        throw new Error(`Failed to insert chunk batch at index ${chunkIndex - BATCH_SIZE}: ${insertError.message}`);
      }
      batch = []; // Clear batch from memory
    }
  }
  
  // Insert remaining chunks
  if (batch.length > 0) {
    const { error: insertError } = await serviceSupabase
      .from('chat_document_chunks')
      .insert(batch);
    
    if (insertError) {
      throw new Error(`Failed to insert final chunk batch: ${insertError.message}`);
    }
  }
  
  // Free extracted text from memory
  extractedText = '';
  
  console.log('[Worker] Inserted', chunkIndex, 'chat chunks successfully');
  
  // Mark document as completed
  await serviceSupabase.from('chat_documents').update({
    status: 'completed',
    processing_stage: 'complete',
    error_message: null,
  }).eq('id', doc.id);
  
  return { method: extractionMethod, chunks: chunkIndex, duration_ms: extractionDuration };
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
    metadata?: Record<string, any>;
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

    // Log job start
    await logProcessingEvent(serviceSupabase, {
      user_id: job.job_user_id,
      job_id: job.job_id,
      document_id: job.job_document_id || job.job_chat_document_id || undefined,
      event_type: 'doc_start',
      metadata: { attempt: job.job_attempts, scope: job.job_scope },
    });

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
      let result: { method: string; chunks: number; duration_ms: number };
      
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

      // Log success with extraction details
      await logProcessingEvent(serviceSupabase, {
        user_id: job.job_user_id,
        job_id: job.job_id,
        document_id: job.job_document_id || job.job_chat_document_id || undefined,
        event_type: 'doc_complete',
        extraction_method: result.method,
        duration_ms: Date.now() - startTime,
        chunk_count: result.chunks,
        metadata: { extraction_duration_ms: result.duration_ms },
      });

      console.log(`[Worker] Job ${job.job_id} completed in ${Date.now() - startTime}ms using ${result.method}`);
      return new Response(JSON.stringify({ 
        success: true, 
        job_id: job.job_id,
        duration_ms: Date.now() - startTime,
        extraction_duration_ms: result.duration_ms,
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

      // Update document status to failed with clear error message
      const docTable = job.job_scope === 'folder' ? 'documents' : 'chat_documents';
      const docId = job.job_document_id || job.job_chat_document_id;
      await serviceSupabase.from(docTable).update({
        status: 'failed',
        error_message: errorMsg,
      }).eq('id', docId);

      // Log failure with details
      await logProcessingEvent(serviceSupabase, {
        user_id: job.job_user_id,
        job_id: job.job_id,
        document_id: docId || undefined,
        event_type: 'doc_fail',
        error_message: errorMsg,
        duration_ms: Date.now() - startTime,
        metadata: { attempt: job.job_attempts, new_status: newStatus },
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
