-- Create chat-documents storage bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('chat-documents', 'chat-documents', false)
ON CONFLICT (id) DO NOTHING;

-- RLS policies for chat-documents bucket
CREATE POLICY "Users can upload chat documents"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'chat-documents' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Users can read own chat documents"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'chat-documents' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Users can delete own chat documents"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'chat-documents' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

-- Add metadata column to messages for chunk ID tracking
ALTER TABLE public.messages 
ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}';

COMMENT ON COLUMN public.messages.metadata IS 'Stores chunk IDs used for response generation to enable consistent regeneration';