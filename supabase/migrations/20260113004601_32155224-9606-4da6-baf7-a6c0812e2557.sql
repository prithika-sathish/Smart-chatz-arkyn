-- Add page_number column to document_chunks
ALTER TABLE public.document_chunks ADD COLUMN IF NOT EXISTS page_number integer;

-- Add page_number column to chat_document_chunks
ALTER TABLE public.chat_document_chunks ADD COLUMN IF NOT EXISTS page_number integer;

-- Create index for page number queries
CREATE INDEX IF NOT EXISTS idx_document_chunks_page ON public.document_chunks(document_id, page_number);
CREATE INDEX IF NOT EXISTS idx_chat_document_chunks_page ON public.chat_document_chunks(chat_document_id, page_number);