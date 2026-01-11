-- Add error_message columns for better error feedback
ALTER TABLE public.documents 
ADD COLUMN IF NOT EXISTS error_message text;

ALTER TABLE public.chat_documents 
ADD COLUMN IF NOT EXISTS error_message text;

-- Add parent_message_id for multi-model responses (linking multiple assistant messages to one user message)
ALTER TABLE public.messages 
ADD COLUMN IF NOT EXISTS parent_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL;

-- Add index for efficient lookup of related responses
CREATE INDEX IF NOT EXISTS idx_messages_parent ON public.messages(parent_message_id) WHERE parent_message_id IS NOT NULL;