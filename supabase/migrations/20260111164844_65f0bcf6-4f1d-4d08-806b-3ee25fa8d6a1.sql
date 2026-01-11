-- Enable realtime for documents table so status updates appear automatically
ALTER PUBLICATION supabase_realtime ADD TABLE public.documents;