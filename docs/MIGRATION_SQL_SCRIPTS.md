# Complete SQL Migration Scripts for New Supabase Project

Run these scripts **in order** in your new Supabase project's SQL Editor.

---

## 01_extensions.sql

```sql
-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
```

---

## 02_enums.sql

```sql
-- Create app_role enum
CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
```

---

## 03_tables.sql

```sql
-- =============================================
-- FOLDERS TABLE
-- =============================================
CREATE TABLE public.folders (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous folders" ON public.folders AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own folders" ON public.folders AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own folders" ON public.folders AS RESTRICTIVE FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own folders" ON public.folders AS RESTRICTIVE FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own folders" ON public.folders AS RESTRICTIVE FOR DELETE USING (auth.uid() = user_id);

-- =============================================
-- CHATS TABLE
-- =============================================
CREATE TABLE public.chats (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  folder_id uuid REFERENCES public.folders(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT 'New Chat',
  default_model text DEFAULT 'google/gemini-3-flash-preview',
  models jsonb DEFAULT '["google/gemini-3-flash-preview"]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.chats ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous chats" ON public.chats AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own chats" ON public.chats AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own chats" ON public.chats AS RESTRICTIVE FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own chats" ON public.chats AS RESTRICTIVE FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own chats" ON public.chats AS RESTRICTIVE FOR DELETE USING (auth.uid() = user_id);

-- =============================================
-- MESSAGES TABLE
-- =============================================
CREATE TABLE public.messages (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  chat_id uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  parent_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  role text NOT NULL,
  content text NOT NULL,
  model text,
  tokens_used integer,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous messages" ON public.messages AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own messages" ON public.messages AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own messages" ON public.messages AS RESTRICTIVE FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own messages" ON public.messages AS RESTRICTIVE FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own messages" ON public.messages AS RESTRICTIVE FOR DELETE USING (auth.uid() = user_id);

-- =============================================
-- DOCUMENTS TABLE
-- =============================================
CREATE TABLE public.documents (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  folder_id uuid NOT NULL REFERENCES public.folders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  name text NOT NULL,
  file_path text NOT NULL,
  file_type text NOT NULL,
  file_size integer,
  content_hash text,
  status text DEFAULT 'pending',
  processing_stage text DEFAULT 'pending',
  error_message text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous documents" ON public.documents AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own documents" ON public.documents AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own documents" ON public.documents AS RESTRICTIVE FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own documents" ON public.documents AS RESTRICTIVE FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own documents" ON public.documents AS RESTRICTIVE FOR DELETE USING (auth.uid() = user_id);

-- =============================================
-- DOCUMENT_CHUNKS TABLE
-- =============================================
CREATE TABLE public.document_chunks (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  folder_id uuid NOT NULL REFERENCES public.folders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  chunk_index integer NOT NULL,
  content text NOT NULL,
  page_number integer,
  embedding vector(1536),
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous document_chunks" ON public.document_chunks AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own chunks" ON public.document_chunks AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own chunks" ON public.document_chunks AS RESTRICTIVE FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own chunks" ON public.document_chunks AS RESTRICTIVE FOR DELETE USING (auth.uid() = user_id);

-- =============================================
-- CHAT_DOCUMENTS TABLE
-- =============================================
CREATE TABLE public.chat_documents (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  chat_id uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  name text NOT NULL,
  file_path text NOT NULL,
  file_type text NOT NULL,
  file_size integer,
  content_hash text,
  status text DEFAULT 'pending',
  processing_stage text DEFAULT 'pending',
  error_message text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous chat_documents" ON public.chat_documents AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own chat documents" ON public.chat_documents AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own chat documents" ON public.chat_documents AS RESTRICTIVE FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own chat documents" ON public.chat_documents AS RESTRICTIVE FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own chat documents" ON public.chat_documents AS RESTRICTIVE FOR DELETE USING (auth.uid() = user_id);

-- =============================================
-- CHAT_DOCUMENT_CHUNKS TABLE
-- =============================================
CREATE TABLE public.chat_document_chunks (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  chat_document_id uuid NOT NULL REFERENCES public.chat_documents(id) ON DELETE CASCADE,
  chat_id uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  chunk_index integer NOT NULL,
  content text NOT NULL,
  page_number integer,
  embedding vector(1536),
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_document_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous chat_document_chunks" ON public.chat_document_chunks AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own chat document chunks" ON public.chat_document_chunks AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own chat document chunks" ON public.chat_document_chunks AS RESTRICTIVE FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own chat document chunks" ON public.chat_document_chunks AS RESTRICTIVE FOR DELETE USING (auth.uid() = user_id);

-- =============================================
-- FOLDER_MEMORY TABLE
-- =============================================
CREATE TABLE public.folder_memory (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  folder_id uuid NOT NULL,
  chat_id uuid NOT NULL,
  user_id uuid NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  model text,
  metadata jsonb DEFAULT '{}'::jsonb,
  content_fts tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  embedding vector(1536),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.folder_memory ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous folder_memory" ON public.folder_memory AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own folder memory" ON public.folder_memory AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own folder memory" ON public.folder_memory AS RESTRICTIVE FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own folder memory" ON public.folder_memory AS RESTRICTIVE FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own folder memory" ON public.folder_memory AS RESTRICTIVE FOR DELETE USING (auth.uid() = user_id);

-- =============================================
-- PROFILES TABLE
-- =============================================
CREATE TABLE public.profiles (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE,
  email text,
  full_name text,
  avatar_url text,
  default_model text DEFAULT 'google/gemini-3-flash-preview',
  theme text DEFAULT 'system',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous profiles" ON public.profiles AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own profile" ON public.profiles AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own profile" ON public.profiles AS RESTRICTIVE FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON public.profiles AS RESTRICTIVE FOR UPDATE USING (auth.uid() = user_id);

-- =============================================
-- USER_ROLES TABLE
-- =============================================
CREATE TABLE public.user_roles (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  role public.app_role NOT NULL,
  created_at timestamp with time zone DEFAULT now()
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous user_roles" ON public.user_roles AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own roles" ON public.user_roles AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);

-- =============================================
-- USER_USAGE TABLE
-- =============================================
CREATE TABLE public.user_usage (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE,
  messages_today integer DEFAULT 0,
  messages_limit integer DEFAULT 100,
  doc_uploads_today integer DEFAULT 0,
  doc_uploads_limit integer DEFAULT 20,
  doc_processing_today integer DEFAULT 0,
  doc_processing_limit integer DEFAULT 20,
  max_upload_size_mb integer DEFAULT 15,
  multi_model_limit integer DEFAULT 2,
  last_reset_date date DEFAULT CURRENT_DATE,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

ALTER TABLE public.user_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny anonymous user_usage" ON public.user_usage AS RESTRICTIVE FOR ALL USING (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own usage" ON public.user_usage AS RESTRICTIVE FOR SELECT USING (auth.uid() = user_id);

-- =============================================
-- USER_EMAIL_MAPPING TABLE (for migration)
-- =============================================
CREATE TABLE public.user_email_mapping (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  old_user_id uuid NOT NULL,
  email text NOT NULL,
  new_user_id uuid,
  migrated_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.user_email_mapping ENABLE ROW LEVEL SECURITY;

-- Service role only - no user access
CREATE POLICY "Service role only" ON public.user_email_mapping FOR ALL USING (false);
```

---

## 04_functions.sql

```sql
-- =============================================
-- HANDLE NEW USER (auto-create profile and usage)
-- =============================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', ''));
  
  INSERT INTO public.user_usage (user_id)
  VALUES (NEW.id);
  
  RETURN NEW;
END;
$$;

-- =============================================
-- IS_ADMIN FUNCTION
-- =============================================
CREATE OR REPLACE FUNCTION public.is_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = p_user_id AND role = 'admin'
  );
END;
$$;

-- =============================================
-- GET_USER_USAGE FUNCTION
-- =============================================
CREATE OR REPLACE FUNCTION public.get_user_usage(p_user_id uuid)
RETURNS SETOF public.user_usage
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Reset counters if new day
  UPDATE public.user_usage
  SET 
    messages_today = 0,
    doc_uploads_today = 0,
    doc_processing_today = 0,
    last_reset_date = CURRENT_DATE,
    updated_at = now()
  WHERE user_id = p_user_id AND last_reset_date < CURRENT_DATE;
  
  RETURN QUERY SELECT * FROM public.user_usage WHERE user_id = p_user_id;
END;
$$;

-- =============================================
-- INCREMENT_MESSAGES FUNCTION
-- =============================================
CREATE OR REPLACE FUNCTION public.increment_messages(p_user_id uuid)
RETURNS SETOF public.user_usage
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Reset if new day
  UPDATE public.user_usage
  SET 
    messages_today = 0,
    doc_uploads_today = 0,
    doc_processing_today = 0,
    last_reset_date = CURRENT_DATE,
    updated_at = now()
  WHERE user_id = p_user_id AND last_reset_date < CURRENT_DATE;
  
  -- Increment
  UPDATE public.user_usage
  SET messages_today = messages_today + 1, updated_at = now()
  WHERE user_id = p_user_id;
  
  RETURN QUERY SELECT * FROM public.user_usage WHERE user_id = p_user_id;
END;
$$;

-- =============================================
-- INCREMENT_DOC_PROCESSING FUNCTION
-- =============================================
CREATE OR REPLACE FUNCTION public.increment_doc_processing(p_user_id uuid)
RETURNS SETOF public.user_usage
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.user_usage
  SET 
    messages_today = 0,
    doc_uploads_today = 0,
    doc_processing_today = 0,
    last_reset_date = CURRENT_DATE,
    updated_at = now()
  WHERE user_id = p_user_id AND last_reset_date < CURRENT_DATE;
  
  UPDATE public.user_usage
  SET doc_processing_today = doc_processing_today + 1, updated_at = now()
  WHERE user_id = p_user_id;
  
  RETURN QUERY SELECT * FROM public.user_usage WHERE user_id = p_user_id;
END;
$$;

-- =============================================
-- SEMANTIC_SEARCH FUNCTION
-- =============================================
CREATE OR REPLACE FUNCTION public.semantic_search(
  query_embedding vector(1536),
  match_user_id uuid,
  match_folder_id uuid,
  match_chat_id uuid DEFAULT NULL,
  match_count int DEFAULT 10,
  similarity_threshold float DEFAULT 0.5
)
RETURNS TABLE (
  id uuid,
  content text,
  similarity float,
  source_type text,
  document_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  -- Document chunks
  SELECT 
    dc.id,
    dc.content,
    (1 - (dc.embedding <=> query_embedding))::float AS similarity,
    'document'::text AS source_type,
    d.name AS document_name
  FROM public.document_chunks dc
  JOIN public.documents d ON d.id = dc.document_id
  WHERE dc.user_id = match_user_id
    AND dc.folder_id = match_folder_id
    AND dc.embedding IS NOT NULL
    AND (1 - (dc.embedding <=> query_embedding)) > similarity_threshold
  
  UNION ALL
  
  -- Chat document chunks
  SELECT 
    cdc.id,
    cdc.content,
    (1 - (cdc.embedding <=> query_embedding))::float AS similarity,
    'chat_document'::text AS source_type,
    cd.name AS document_name
  FROM public.chat_document_chunks cdc
  JOIN public.chat_documents cd ON cd.id = cdc.chat_document_id
  WHERE cdc.user_id = match_user_id
    AND (match_chat_id IS NULL OR cdc.chat_id = match_chat_id)
    AND cdc.embedding IS NOT NULL
    AND (1 - (cdc.embedding <=> query_embedding)) > similarity_threshold
  
  ORDER BY similarity DESC
  LIMIT match_count;
END;
$$;

-- =============================================
-- SEMANTIC_SEARCH_FOLDER_MEMORY FUNCTION
-- =============================================
CREATE OR REPLACE FUNCTION public.semantic_search_folder_memory(
  query_embedding vector(1536),
  match_user_id uuid,
  match_folder_id uuid,
  match_count int DEFAULT 10,
  similarity_threshold float DEFAULT 0.5
)
RETURNS TABLE (
  id uuid,
  title text,
  content text,
  category text,
  similarity float,
  created_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    fm.id,
    fm.title,
    fm.content,
    fm.category,
    (1 - (fm.embedding <=> query_embedding))::float AS similarity,
    fm.created_at
  FROM public.folder_memory fm
  WHERE fm.user_id = match_user_id
    AND fm.folder_id = match_folder_id
    AND fm.embedding IS NOT NULL
    AND (1 - (fm.embedding <=> query_embedding)) > similarity_threshold
  ORDER BY similarity DESC
  LIMIT match_count;
END;
$$;

-- =============================================
-- HYBRID_SEARCH FUNCTION
-- =============================================
CREATE OR REPLACE FUNCTION public.hybrid_search(
  query_embedding vector(1536),
  query_text text,
  match_folder_id uuid,
  match_count int DEFAULT 10
)
RETURNS TABLE (
  id uuid,
  content text,
  document_id uuid,
  similarity float,
  keyword_rank float
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    dc.id,
    dc.content,
    dc.document_id,
    (1 - (dc.embedding <=> query_embedding))::float AS similarity,
    ts_rank(to_tsvector('english', dc.content), plainto_tsquery('english', query_text))::float AS keyword_rank
  FROM public.document_chunks dc
  WHERE dc.folder_id = match_folder_id
    AND dc.embedding IS NOT NULL
  ORDER BY similarity DESC, keyword_rank DESC
  LIMIT match_count;
END;
$$;

-- =============================================
-- REMAP_ALL_USER_DATA FUNCTION (for migration)
-- =============================================
CREATE OR REPLACE FUNCTION public.remap_all_user_data(
  p_old_user_id uuid,
  p_new_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Update all tables atomically
  UPDATE public.folders SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  UPDATE public.chats SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  UPDATE public.messages SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  UPDATE public.documents SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  UPDATE public.document_chunks SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  UPDATE public.chat_documents SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  UPDATE public.chat_document_chunks SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  UPDATE public.folder_memory SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  UPDATE public.user_usage SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  UPDATE public.user_roles SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
  -- Note: profiles will be created fresh by handle_new_user trigger
END;
$$;

-- =============================================
-- UPDATE_FILE_PATHS FUNCTION (for migration)
-- =============================================
CREATE OR REPLACE FUNCTION public.update_file_paths(
  p_old_user_id uuid,
  p_new_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.documents 
  SET file_path = REPLACE(file_path, p_old_user_id::text, p_new_user_id::text)
  WHERE user_id = p_new_user_id;
  
  UPDATE public.chat_documents 
  SET file_path = REPLACE(file_path, p_old_user_id::text, p_new_user_id::text)
  WHERE user_id = p_new_user_id;
END;
$$;

-- =============================================
-- MARK_USER_MIGRATED FUNCTION (for migration)
-- =============================================
CREATE OR REPLACE FUNCTION public.mark_user_migrated(
  p_old_user_id uuid,
  p_new_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.user_email_mapping
  SET new_user_id = p_new_user_id, migrated_at = now()
  WHERE old_user_id = p_old_user_id;
END;
$$;
```

---

## 05_triggers.sql

```sql
-- =============================================
-- AUTH USER CREATED TRIGGER
-- =============================================
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- =============================================
-- UPDATED_AT TRIGGERS
-- =============================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER update_folders_updated_at
  BEFORE UPDATE ON public.folders
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_chats_updated_at
  BEFORE UPDATE ON public.chats
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_documents_updated_at
  BEFORE UPDATE ON public.documents
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_chat_documents_updated_at
  BEFORE UPDATE ON public.chat_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_folder_memory_updated_at
  BEFORE UPDATE ON public.folder_memory
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_user_usage_updated_at
  BEFORE UPDATE ON public.user_usage
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
```

---

## 06_storage.sql

```sql
-- =============================================
-- STORAGE BUCKETS
-- =============================================
INSERT INTO storage.buckets (id, name, public) VALUES ('documents', 'documents', false);
INSERT INTO storage.buckets (id, name, public) VALUES ('chat-documents', 'chat-documents', false);

-- =============================================
-- STORAGE RLS POLICIES - DOCUMENTS BUCKET
-- =============================================
CREATE POLICY "Users can view own document files"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can upload own document files"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can delete own document files"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1]);

-- =============================================
-- STORAGE RLS POLICIES - CHAT-DOCUMENTS BUCKET
-- =============================================
CREATE POLICY "Users can view own chat document files"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'chat-documents' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can upload own chat document files"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'chat-documents' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can delete own chat document files"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'chat-documents' AND auth.uid()::text = (storage.foldername(name))[1]);
```

---

## 07_indexes.sql

```sql
-- =============================================
-- VECTOR INDEXES (for semantic search)
-- =============================================
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding 
  ON public.document_chunks 
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

CREATE INDEX IF NOT EXISTS idx_chat_document_chunks_embedding 
  ON public.chat_document_chunks 
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

CREATE INDEX IF NOT EXISTS idx_folder_memory_embedding 
  ON public.folder_memory 
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- =============================================
-- FULL TEXT SEARCH INDEX
-- =============================================
CREATE INDEX IF NOT EXISTS idx_folder_memory_content_fts 
  ON public.folder_memory 
  USING gin (content_fts);

-- =============================================
-- REGULAR INDEXES
-- =============================================
CREATE INDEX IF NOT EXISTS idx_folders_user_id ON public.folders(user_id);
CREATE INDEX IF NOT EXISTS idx_chats_user_id ON public.chats(user_id);
CREATE INDEX IF NOT EXISTS idx_chats_folder_id ON public.chats(folder_id);
CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON public.messages(chat_id);
CREATE INDEX IF NOT EXISTS idx_messages_user_id ON public.messages(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_folder_id ON public.documents(folder_id);
CREATE INDEX IF NOT EXISTS idx_documents_user_id ON public.documents(user_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_document_id ON public.document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_folder_id ON public.document_chunks(folder_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_user_id ON public.document_chunks(user_id);
CREATE INDEX IF NOT EXISTS idx_chat_documents_chat_id ON public.chat_documents(chat_id);
CREATE INDEX IF NOT EXISTS idx_chat_documents_user_id ON public.chat_documents(user_id);
CREATE INDEX IF NOT EXISTS idx_chat_document_chunks_chat_document_id ON public.chat_document_chunks(chat_document_id);
CREATE INDEX IF NOT EXISTS idx_chat_document_chunks_chat_id ON public.chat_document_chunks(chat_id);
CREATE INDEX IF NOT EXISTS idx_chat_document_chunks_user_id ON public.chat_document_chunks(user_id);
CREATE INDEX IF NOT EXISTS idx_folder_memory_folder_id ON public.folder_memory(folder_id);
CREATE INDEX IF NOT EXISTS idx_folder_memory_user_id ON public.folder_memory(user_id);
CREATE INDEX IF NOT EXISTS idx_user_email_mapping_email ON public.user_email_mapping(email);
CREATE INDEX IF NOT EXISTS idx_user_email_mapping_old_user_id ON public.user_email_mapping(old_user_id);
```

---

## 08_enable_auto_confirm_email.sql

**IMPORTANT**: Run this in the SQL Editor or configure via Supabase Dashboard > Authentication > Settings

```sql
-- Enable auto-confirm for email signups (no email verification required)
-- This must be done via Supabase Dashboard: Authentication > Settings > Email > Disable "Confirm email"
-- OR use the Supabase Management API
```

---

# Post-Migration Steps

## 1. Configure Secrets in New Supabase

Go to **Project Settings > Secrets** and add:

| Secret Name | Value |
|------------|-------|
| `SUPABASE_URL` | `https://nefddanlgohuyrkanbnv.supabase.co` |
| `SUPABASE_ANON_KEY` | `sb_publishable_SARt6GF02Zb2kZ54Hbps7A_xlHMKN` |
| `SUPABASE_SERVICE_ROLE_KEY` | `sb_secret_C222UkIOoYT-jnLz0m6x4A_BbMSbXSy` |
| `OPENROUTER_API_KEY` | (your existing key) |
| `OPENAI_API_KEY` | (your existing key) |
| `WORKER_SECRET` | (generate a secure random string) |
| `GEMINI_API_KEY` | (your existing key) |
| `GROK_API_KEY` | (your existing key) |
| `PERPLEXITY_API_KEY` | (your existing key) |

## 2. Deploy Edge Functions

Use the Supabase CLI to deploy all edge functions to your new project:

```bash
supabase functions deploy chat --project-ref nefddanlgohuyrkanbnv
supabase functions deploy process-document --project-ref nefddanlgohuyrkanbnv
supabase functions deploy process-chat-document --project-ref nefddanlgohuyrkanbnv
supabase functions deploy promote-chat-document --project-ref nefddanlgohuyrkanbnv
supabase functions deploy generate-embeddings --project-ref nefddanlgohuyrkanbnv
supabase functions deploy generate-query-embedding --project-ref nefddanlgohuyrkanbnv
supabase functions deploy extract-memory --project-ref nefddanlgohuyrkanbnv
supabase functions deploy backfill-embeddings --project-ref nefddanlgohuyrkanbnv
supabase functions deploy remap-user-on-login --project-ref nefddanlgohuyrkanbnv
```

## 3. Disable Email Confirmation

In Supabase Dashboard: **Authentication > Settings > Email**
- Disable "Confirm email" option

## 4. Populate User Email Mapping

For each user to migrate, run:

```sql
INSERT INTO public.user_email_mapping (old_user_id, email) VALUES
  ('old-uuid-from-lovable-cloud', 'user@example.com');
```

## 5. Export & Import Data

Export data from the current Lovable Cloud database and import into the new project.

## 6. Migrate Storage Files

Download all files from current `documents` and `chat-documents` buckets and upload to new project (keeping same paths).
