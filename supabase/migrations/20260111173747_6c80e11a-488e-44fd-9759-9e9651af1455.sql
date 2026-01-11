-- Add processing_stage column for progress tracking
ALTER TABLE documents 
ADD COLUMN IF NOT EXISTS processing_stage TEXT DEFAULT 'pending';

-- Add processing_stage column to chat_documents as well
ALTER TABLE chat_documents 
ADD COLUMN IF NOT EXISTS processing_stage TEXT DEFAULT 'pending';

COMMENT ON COLUMN documents.processing_stage IS 'Processing progress: pending, parsing, chunking, complete';
COMMENT ON COLUMN chat_documents.processing_stage IS 'Processing progress: pending, parsing, chunking, complete';