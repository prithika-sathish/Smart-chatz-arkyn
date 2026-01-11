-- Fix 1: Convert hybrid_search to SECURITY INVOKER to rely on RLS policies
CREATE OR REPLACE FUNCTION public.hybrid_search(
  query_text text,
  query_embedding vector,
  match_folder_id uuid,
  match_count integer DEFAULT 10
)
RETURNS TABLE (
  id uuid,
  content text,
  document_id uuid,
  similarity double precision,
  keyword_rank real
)
LANGUAGE plpgsql
SECURITY INVOKER  -- Run with caller's privileges, RLS applies automatically
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    dc.id,
    dc.content,
    dc.document_id,
    1 - (dc.embedding <=> query_embedding) AS similarity,
    ts_rank(to_tsvector('english', dc.content), plainto_tsquery('english', query_text)) AS keyword_rank
  FROM public.document_chunks dc
  WHERE dc.folder_id = match_folder_id
    -- RLS policies automatically enforce user_id = auth.uid()
  ORDER BY 
    (1 - (dc.embedding <=> query_embedding)) * 0.7 + 
    ts_rank(to_tsvector('english', dc.content), plainto_tsquery('english', query_text)) * 0.3 DESC
  LIMIT match_count;
END;
$$;

-- Fix 2: Update profiles RLS policies to require authenticated role (not anonymous)
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;

-- Recreate policies with explicit authenticated role requirement
CREATE POLICY "Users can view own profile" 
ON public.profiles 
FOR SELECT 
TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can update own profile" 
ON public.profiles 
FOR UPDATE 
TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own profile" 
ON public.profiles 
FOR INSERT 
TO authenticated
WITH CHECK (auth.uid() = user_id);