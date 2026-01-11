-- Add content_hash column to documents table for duplicate detection
ALTER TABLE public.documents 
ADD COLUMN IF NOT EXISTS content_hash text;

-- Add content_hash column to chat_documents table
ALTER TABLE public.chat_documents 
ADD COLUMN IF NOT EXISTS content_hash text;

-- Add index for faster duplicate lookups
CREATE INDEX IF NOT EXISTS idx_documents_content_hash 
ON public.documents(content_hash) WHERE content_hash IS NOT NULL;