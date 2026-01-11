-- Fix all RLS policies to require authenticated role (not anonymous)

-- chat_document_chunks
DROP POLICY IF EXISTS "Users can create own chat document chunks" ON public.chat_document_chunks;
DROP POLICY IF EXISTS "Users can delete own chat document chunks" ON public.chat_document_chunks;
DROP POLICY IF EXISTS "Users can view own chat document chunks" ON public.chat_document_chunks;

CREATE POLICY "Users can create own chat document chunks" ON public.chat_document_chunks FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own chat document chunks" ON public.chat_document_chunks FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own chat document chunks" ON public.chat_document_chunks FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- chat_documents
DROP POLICY IF EXISTS "Users can create own chat documents" ON public.chat_documents;
DROP POLICY IF EXISTS "Users can delete own chat documents" ON public.chat_documents;
DROP POLICY IF EXISTS "Users can update own chat documents" ON public.chat_documents;
DROP POLICY IF EXISTS "Users can view own chat documents" ON public.chat_documents;

CREATE POLICY "Users can create own chat documents" ON public.chat_documents FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own chat documents" ON public.chat_documents FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own chat documents" ON public.chat_documents FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own chat documents" ON public.chat_documents FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- chats
DROP POLICY IF EXISTS "Users can create own chats" ON public.chats;
DROP POLICY IF EXISTS "Users can delete own chats" ON public.chats;
DROP POLICY IF EXISTS "Users can update own chats" ON public.chats;
DROP POLICY IF EXISTS "Users can view own chats" ON public.chats;

CREATE POLICY "Users can create own chats" ON public.chats FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own chats" ON public.chats FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own chats" ON public.chats FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own chats" ON public.chats FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- document_chunks
DROP POLICY IF EXISTS "Users can create own chunks" ON public.document_chunks;
DROP POLICY IF EXISTS "Users can delete own chunks" ON public.document_chunks;
DROP POLICY IF EXISTS "Users can view own chunks" ON public.document_chunks;

CREATE POLICY "Users can create own chunks" ON public.document_chunks FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own chunks" ON public.document_chunks FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own chunks" ON public.document_chunks FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- documents
DROP POLICY IF EXISTS "Users can create own documents" ON public.documents;
DROP POLICY IF EXISTS "Users can delete own documents" ON public.documents;
DROP POLICY IF EXISTS "Users can update own documents" ON public.documents;
DROP POLICY IF EXISTS "Users can view own documents" ON public.documents;

CREATE POLICY "Users can create own documents" ON public.documents FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own documents" ON public.documents FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own documents" ON public.documents FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own documents" ON public.documents FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- folders
DROP POLICY IF EXISTS "Users can create own folders" ON public.folders;
DROP POLICY IF EXISTS "Users can delete own folders" ON public.folders;
DROP POLICY IF EXISTS "Users can update own folders" ON public.folders;
DROP POLICY IF EXISTS "Users can view own folders" ON public.folders;

CREATE POLICY "Users can create own folders" ON public.folders FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own folders" ON public.folders FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own folders" ON public.folders FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own folders" ON public.folders FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- messages
DROP POLICY IF EXISTS "Users can create own messages" ON public.messages;
DROP POLICY IF EXISTS "Users can delete own messages" ON public.messages;
DROP POLICY IF EXISTS "Users can update own messages" ON public.messages;
DROP POLICY IF EXISTS "Users can view own messages" ON public.messages;

CREATE POLICY "Users can create own messages" ON public.messages FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own messages" ON public.messages FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own messages" ON public.messages FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own messages" ON public.messages FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Fix storage policies
DROP POLICY IF EXISTS "Users can delete own chat documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can read own chat documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can view own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload chat documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload documents" ON storage.objects;

CREATE POLICY "Users can delete own chat documents" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'chat-documents' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can delete own documents" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can read own chat documents" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'chat-documents' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can view own documents" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can upload chat documents" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'chat-documents' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can upload documents" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1]);