-- Remove the duplicate public storage policy that allows unauthorized access
DROP POLICY IF EXISTS "Users can upload own documents" ON storage.objects;