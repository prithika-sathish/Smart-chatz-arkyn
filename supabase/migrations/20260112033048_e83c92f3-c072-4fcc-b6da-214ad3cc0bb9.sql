-- Clean up legacy document processing tables that are no longer used
DROP TABLE IF EXISTS processing_logs CASCADE;
DROP TABLE IF EXISTS document_jobs CASCADE;