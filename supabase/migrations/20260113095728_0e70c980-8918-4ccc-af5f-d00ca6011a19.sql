-- Make folder_id nullable to support chats without folders (Grok/ChatGPT-like flow)
ALTER TABLE public.chats ALTER COLUMN folder_id DROP NOT NULL;

-- Add index for querying chats without folders
CREATE INDEX IF NOT EXISTS idx_chats_no_folder ON public.chats (user_id, updated_at DESC) WHERE folder_id IS NULL;