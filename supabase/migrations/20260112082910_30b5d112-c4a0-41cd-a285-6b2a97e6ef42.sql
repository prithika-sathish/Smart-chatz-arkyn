-- Fix inconsistent document states where status is 'completed' but processing_stage is still 'pending'
UPDATE documents 
SET processing_stage = 'complete' 
WHERE status = 'completed' AND processing_stage = 'pending';