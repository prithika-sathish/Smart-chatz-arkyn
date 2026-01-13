-- Add embedding column for semantic search on folder memories
ALTER TABLE public.folder_memory 
ADD COLUMN IF NOT EXISTS embedding vector(1536);

-- Create index for fast similarity search
CREATE INDEX IF NOT EXISTS idx_folder_memory_embedding 
ON public.folder_memory USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 100);

-- Create semantic search function for folder memory
CREATE OR REPLACE FUNCTION public.semantic_search_folder_memory(
  query_embedding vector(1536),
  match_folder_id uuid,
  match_user_id uuid,
  match_count int DEFAULT 10,
  similarity_threshold float DEFAULT 0.6
)
RETURNS TABLE (
  id uuid,
  category text,
  title text,
  content text,
  created_at timestamptz,
  similarity float
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    fm.id,
    fm.category,
    fm.title,
    fm.content,
    fm.created_at,
    1 - (fm.embedding <=> query_embedding) as similarity
  FROM folder_memory fm
  WHERE fm.folder_id = match_folder_id
    AND fm.user_id = match_user_id
    AND fm.embedding IS NOT NULL
    AND 1 - (fm.embedding <=> query_embedding) > similarity_threshold
  ORDER BY similarity DESC
  LIMIT match_count;
END;
$$;