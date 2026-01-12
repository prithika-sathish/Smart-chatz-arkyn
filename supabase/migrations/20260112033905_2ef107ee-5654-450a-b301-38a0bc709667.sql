-- Add explicit anonymous denial policies to all sensitive tables
-- This ensures anonymous users cannot access any data even if RLS is enabled

-- Profiles table
CREATE POLICY "Deny anonymous profiles" ON profiles
  FOR ALL USING (auth.uid() IS NOT NULL);

-- Messages table
CREATE POLICY "Deny anonymous messages" ON messages
  FOR ALL USING (auth.uid() IS NOT NULL);

-- Documents table (legacy but still exists)
CREATE POLICY "Deny anonymous documents" ON documents
  FOR ALL USING (auth.uid() IS NOT NULL);

-- Document chunks table (legacy but still exists)
CREATE POLICY "Deny anonymous document_chunks" ON document_chunks
  FOR ALL USING (auth.uid() IS NOT NULL);

-- Chat documents table
CREATE POLICY "Deny anonymous chat_documents" ON chat_documents
  FOR ALL USING (auth.uid() IS NOT NULL);

-- Chat document chunks table
CREATE POLICY "Deny anonymous chat_document_chunks" ON chat_document_chunks
  FOR ALL USING (auth.uid() IS NOT NULL);

-- Chats table
CREATE POLICY "Deny anonymous chats" ON chats
  FOR ALL USING (auth.uid() IS NOT NULL);

-- Folders table
CREATE POLICY "Deny anonymous folders" ON folders
  FOR ALL USING (auth.uid() IS NOT NULL);

-- User usage table
CREATE POLICY "Deny anonymous user_usage" ON user_usage
  FOR ALL USING (auth.uid() IS NOT NULL);

-- User roles table
CREATE POLICY "Deny anonymous user_roles" ON user_roles
  FOR ALL USING (auth.uid() IS NOT NULL);