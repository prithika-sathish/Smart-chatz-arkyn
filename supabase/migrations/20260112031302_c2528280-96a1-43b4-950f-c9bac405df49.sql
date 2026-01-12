-- Remove the legacy cron job that's causing 404 errors by calling deleted edge function
SELECT cron.unschedule('process-document-worker-trigger');