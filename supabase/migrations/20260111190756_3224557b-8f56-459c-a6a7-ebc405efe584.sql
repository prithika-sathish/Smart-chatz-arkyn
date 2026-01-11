-- =============================================
-- COMMERCIAL READY MIGRATION
-- =============================================

-- 1. DOCUMENT_JOBS TABLE (durable job queue with backoff)
CREATE TABLE document_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  chat_document_id UUID REFERENCES chat_documents(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('folder', 'chat')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed', 'dead')),
  attempts INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 3,
  last_error TEXT,
  next_run_at TIMESTAMPTZ DEFAULT now(),
  processing_started_at TIMESTAMPTZ,
  processing_completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  user_id UUID NOT NULL,
  
  CONSTRAINT either_document CHECK (
    (document_id IS NOT NULL AND chat_document_id IS NULL) OR
    (document_id IS NULL AND chat_document_id IS NOT NULL)
  )
);

-- RLS for document_jobs
ALTER TABLE document_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own jobs" ON document_jobs FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own jobs" ON document_jobs FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own jobs" ON document_jobs FOR UPDATE USING (auth.uid() = user_id);

-- Index for worker queries
CREATE INDEX idx_document_jobs_worker ON document_jobs (next_run_at, status) WHERE status = 'queued';

-- =============================================
-- 2. TRULY ATOMIC CLAIM FUNCTION (Single UPDATE...RETURNING with CTE)
-- =============================================
CREATE OR REPLACE FUNCTION claim_next_document_job()
RETURNS TABLE (
  job_id UUID,
  job_document_id UUID,
  job_chat_document_id UUID,
  job_scope TEXT,
  job_attempts INTEGER,
  job_user_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH claimed AS (
    SELECT dj.id
    FROM document_jobs dj
    WHERE dj.status = 'queued'
      AND dj.attempts < dj.max_attempts
      AND dj.next_run_at <= now()
    ORDER BY dj.next_run_at ASC, dj.created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  UPDATE document_jobs
  SET 
    status = 'processing',
    attempts = document_jobs.attempts + 1,
    processing_started_at = now(),
    updated_at = now()
  FROM claimed
  WHERE document_jobs.id = claimed.id
  RETURNING 
    document_jobs.id AS job_id,
    document_jobs.document_id AS job_document_id,
    document_jobs.chat_document_id AS job_chat_document_id,
    document_jobs.scope AS job_scope,
    document_jobs.attempts AS job_attempts,
    document_jobs.user_id AS job_user_id;
END;
$$;

-- =============================================
-- 3. USER_USAGE TABLE (with atomic increment functions)
-- =============================================
CREATE TABLE user_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE,
  messages_today INTEGER DEFAULT 0,
  doc_uploads_today INTEGER DEFAULT 0,
  doc_processing_today INTEGER DEFAULT 0,
  messages_limit INTEGER DEFAULT 100,
  doc_uploads_limit INTEGER DEFAULT 20,
  doc_processing_limit INTEGER DEFAULT 20,
  multi_model_limit INTEGER DEFAULT 2,
  max_upload_size_mb INTEGER DEFAULT 15,
  last_reset_date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE user_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own usage" ON user_usage FOR SELECT USING (auth.uid() = user_id);

-- Auto-create and reset usage atomically
CREATE OR REPLACE FUNCTION get_user_usage(p_user_id UUID)
RETURNS user_usage
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  usage_record user_usage%ROWTYPE;
BEGIN
  -- Try to insert, on conflict do nothing (for first-time users)
  INSERT INTO user_usage (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;
  
  -- Atomically reset if new day and return the record
  UPDATE user_usage SET 
    messages_today = CASE WHEN last_reset_date < CURRENT_DATE THEN 0 ELSE messages_today END,
    doc_uploads_today = CASE WHEN last_reset_date < CURRENT_DATE THEN 0 ELSE doc_uploads_today END,
    doc_processing_today = CASE WHEN last_reset_date < CURRENT_DATE THEN 0 ELSE doc_processing_today END,
    last_reset_date = CURRENT_DATE,
    updated_at = now()
  WHERE user_id = p_user_id
  RETURNING * INTO usage_record;
  
  RETURN usage_record;
END;
$$;

-- ATOMIC increment for messages
CREATE OR REPLACE FUNCTION increment_messages(p_user_id UUID)
RETURNS user_usage
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  usage_record user_usage%ROWTYPE;
BEGIN
  UPDATE user_usage SET 
    messages_today = messages_today + 1,
    updated_at = now()
  WHERE user_id = p_user_id
  RETURNING * INTO usage_record;
  
  RETURN usage_record;
END;
$$;

-- ATOMIC increment for doc processing
CREATE OR REPLACE FUNCTION increment_doc_processing(p_user_id UUID)
RETURNS user_usage
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  usage_record user_usage%ROWTYPE;
BEGIN
  UPDATE user_usage SET 
    doc_processing_today = doc_processing_today + 1,
    updated_at = now()
  WHERE user_id = p_user_id
  RETURNING * INTO usage_record;
  
  RETURN usage_record;
END;
$$;

-- =============================================
-- 4. PROCESSING_LOGS TABLE (observability)
-- =============================================
CREATE TABLE processing_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  job_id UUID,
  document_id UUID,
  event_type TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  extraction_method TEXT,
  duration_ms INTEGER,
  tokens_used INTEGER,
  chunk_count INTEGER,
  error_message TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_processing_logs_user ON processing_logs (user_id, created_at DESC);
CREATE INDEX idx_processing_logs_type ON processing_logs (event_type, created_at DESC);

ALTER TABLE processing_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own logs" ON processing_logs FOR SELECT USING (auth.uid() = user_id);

-- =============================================
-- 5. USER_ROLES TABLE (for admin access)
-- =============================================
CREATE TYPE app_role AS ENUM ('admin', 'moderator', 'user');

CREATE TABLE user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, role)
);

ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own roles" ON user_roles FOR SELECT USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION is_admin(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_user_id AND role = 'admin')
$$;

-- =============================================
-- 6. Enable realtime for document_jobs
-- =============================================
ALTER PUBLICATION supabase_realtime ADD TABLE document_jobs;