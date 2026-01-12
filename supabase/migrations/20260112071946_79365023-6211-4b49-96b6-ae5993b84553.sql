-- Create folder_memory table to store pinned important information from chats
CREATE TABLE public.folder_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folder_id UUID NOT NULL,
  chat_id UUID NOT NULL,
  user_id UUID NOT NULL,
  model TEXT,
  category TEXT NOT NULL DEFAULT 'general',
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.folder_memory ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Deny anonymous folder_memory"
  ON public.folder_memory FOR ALL
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Users can view own folder memory"
  ON public.folder_memory FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create own folder memory"
  ON public.folder_memory FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own folder memory"
  ON public.folder_memory FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own folder memory"
  ON public.folder_memory FOR DELETE
  USING (auth.uid() = user_id);

-- Indexes for fast lookups
CREATE INDEX idx_folder_memory_folder ON public.folder_memory(folder_id);
CREATE INDEX idx_folder_memory_user ON public.folder_memory(user_id);
CREATE INDEX idx_folder_memory_category ON public.folder_memory(category);

-- Full-text search on content
ALTER TABLE public.folder_memory ADD COLUMN content_fts tsvector
  GENERATED ALWAYS AS (to_tsvector('english', title || ' ' || content)) STORED;
CREATE INDEX idx_folder_memory_fts ON public.folder_memory USING GIN(content_fts);

-- Trigger for updated_at
CREATE TRIGGER update_folder_memory_updated_at
  BEFORE UPDATE ON public.folder_memory
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();