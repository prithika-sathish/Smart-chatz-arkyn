-- Delete empty chats (chats with no messages)
DELETE FROM chats 
WHERE id NOT IN (
  SELECT DISTINCT chat_id 
  FROM messages 
  WHERE chat_id IS NOT NULL
);

-- Add indexes for faster document chunk lookups
CREATE INDEX IF NOT EXISTS idx_chat_doc_chunks_chat_user 
ON chat_document_chunks(chat_id, user_id);

CREATE INDEX IF NOT EXISTS idx_chat_docs_chat_user 
ON chat_documents(chat_id, user_id);

-- Clean up any orphaned chat document chunks
DELETE FROM chat_document_chunks 
WHERE chat_id NOT IN (SELECT id FROM chats);

-- Clean up any orphaned chat documents
DELETE FROM chat_documents 
WHERE chat_id NOT IN (SELECT id FROM chats);