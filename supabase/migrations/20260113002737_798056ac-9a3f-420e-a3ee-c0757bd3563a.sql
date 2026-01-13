-- Add embedding column to chat_document_chunks (document_chunks already has it)
ALTER TABLE public.chat_document_chunks 
ADD COLUMN IF NOT EXISTS embedding vector(1536);

-- Create index for fast similarity search on chat_document_chunks
CREATE INDEX IF NOT EXISTS idx_chat_document_chunks_embedding 
ON public.chat_document_chunks 
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 100);

-- Create index for fast similarity search on document_chunks (may already exist partially)
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding 
ON public.document_chunks 
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 100);

-- Create semantic_search function that searches both document and chat document chunks
CREATE OR REPLACE FUNCTION public.semantic_search(
  query_embedding vector(1536),
  match_folder_id uuid,
  match_user_id uuid,
  match_chat_id uuid DEFAULT NULL,
  match_count int DEFAULT 20,
  similarity_threshold float DEFAULT 0.65
)
RETURNS TABLE (
  id uuid,
  content text,
  document_name text,
  source_type text,
  similarity float
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  -- Search folder document chunks
  SELECT 
    dc.id,
    dc.content,
    d.name as document_name,
    'folder'::text as source_type,
    1 - (dc.embedding <=> query_embedding) as similarity
  FROM document_chunks dc
  JOIN documents d ON dc.document_id = d.id
  WHERE dc.folder_id = match_folder_id
    AND dc.user_id = match_user_id
    AND dc.embedding IS NOT NULL
    AND 1 - (dc.embedding <=> query_embedding) > similarity_threshold
  
  UNION ALL
  
  -- Search chat document chunks (if chat_id provided)
  SELECT 
    cdc.id,
    cdc.content,
    cd.name as document_name,
    'chat'::text as source_type,
    1 - (cdc.embedding <=> query_embedding) as similarity
  FROM chat_document_chunks cdc
  JOIN chat_documents cd ON cdc.chat_document_id = cd.id
  WHERE (match_chat_id IS NULL OR cdc.chat_id = match_chat_id)
    AND cdc.user_id = match_user_id
    AND cdc.embedding IS NOT NULL
    AND 1 - (cdc.embedding <=> query_embedding) > similarity_threshold
  
  ORDER BY similarity DESC
  LIMIT match_count;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.semantic_search(vector, uuid, uuid, uuid, int, float) TO authenticated;