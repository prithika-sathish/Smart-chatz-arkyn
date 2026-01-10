-- Create chat_documents table for chat-specific document uploads
CREATE TABLE public.chat_documents (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  chat_id UUID NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size INTEGER,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create chat_document_chunks table for chat-specific knowledge
CREATE TABLE public.chat_document_chunks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  chat_document_id UUID NOT NULL REFERENCES public.chat_documents(id) ON DELETE CASCADE,
  chat_id UUID NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  content TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS on both tables
ALTER TABLE public.chat_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_document_chunks ENABLE ROW LEVEL SECURITY;

-- RLS policies for chat_documents
CREATE POLICY "Users can view own chat documents" 
ON public.chat_documents FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Users can create own chat documents" 
ON public.chat_documents FOR INSERT 
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own chat documents" 
ON public.chat_documents FOR UPDATE 
USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own chat documents" 
ON public.chat_documents FOR DELETE 
USING (auth.uid() = user_id);

-- RLS policies for chat_document_chunks
CREATE POLICY "Users can view own chat document chunks" 
ON public.chat_document_chunks FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Users can create own chat document chunks" 
ON public.chat_document_chunks FOR INSERT 
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own chat document chunks" 
ON public.chat_document_chunks FOR DELETE 
USING (auth.uid() = user_id);

-- Add indexes for performance
CREATE INDEX idx_chat_documents_chat_id ON public.chat_documents(chat_id);
CREATE INDEX idx_chat_documents_user_id ON public.chat_documents(user_id);
CREATE INDEX idx_chat_document_chunks_chat_id ON public.chat_document_chunks(chat_id);
CREATE INDEX idx_chat_document_chunks_document_id ON public.chat_document_chunks(chat_document_id);