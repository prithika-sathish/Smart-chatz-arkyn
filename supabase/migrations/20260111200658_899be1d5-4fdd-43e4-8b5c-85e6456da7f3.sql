-- Unschedule the broken cron job
SELECT cron.unschedule('process-document-worker-trigger');

-- Create the fixed cron job that calls the trigger function (which can access secrets)
SELECT cron.schedule(
  'process-document-worker-trigger',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://sdobrfthwcnnvirtptmo.supabase.co/functions/v1/trigger-document-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Create jobs for orphaned folder documents
INSERT INTO document_jobs (document_id, scope, status, user_id, next_run_at)
SELECT d.id, 'folder', 'queued', d.user_id, now()
FROM documents d
WHERE d.status = 'pending'
AND NOT EXISTS (SELECT 1 FROM document_jobs dj WHERE dj.document_id = d.id);

-- Create jobs for orphaned chat documents  
INSERT INTO document_jobs (chat_document_id, scope, status, user_id, next_run_at)
SELECT d.id, 'chat', 'queued', d.user_id, now()
FROM chat_documents d
WHERE d.status = 'pending'
AND NOT EXISTS (SELECT 1 FROM document_jobs dj WHERE dj.chat_document_id = d.id);