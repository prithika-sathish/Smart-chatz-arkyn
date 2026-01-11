import { useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export interface Document {
  id: string;
  folder_id: string;
  name: string;
  file_path: string;
  file_type: string;
  file_size: number | null;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export const useDocuments = (folderId: string) => {
  const { user, session } = useAuth();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const loadDocuments = useCallback(async () => {
    if (!user || !folderId) return;
    
    setLoading(true);
    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .eq('folder_id', folderId)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error loading documents:', error);
    } else {
      setDocuments(data as Document[] || []);
    }
    setLoading(false);
  }, [user, folderId]);

  const uploadDocument = async (file: File) => {
    if (!user || !folderId || !session) return null;

    setUploading(true);

    try {
      // Upload file to storage
      const fileExt = file.name.split('.').pop();
      const filePath = `${user.id}/${folderId}/${crypto.randomUUID()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('documents')
        .upload(filePath, file);

      if (uploadError) {
        console.error('Error uploading file:', uploadError);
        toast.error('Failed to upload file');
        return null;
      }

      // Create document record
      const { data, error } = await supabase
        .from('documents')
        .insert({
          folder_id: folderId,
          user_id: user.id,
          name: file.name,
          file_path: filePath,
          file_type: file.type || fileExt || 'unknown',
          file_size: file.size,
          status: 'pending',
        })
        .select()
        .single();

      if (error) {
        console.error('Error creating document record:', error);
        toast.error('Failed to save document');
        return null;
      }

      setDocuments(prev => [data as Document, ...prev]);
      toast.success('Document uploaded');

      // Trigger processing
      supabase.functions.invoke('process-document', {
        body: { documentId: data.id },
      }).catch(console.error);

      return data;
    } finally {
      setUploading(false);
    }
  };

  const deleteDocument = async (id: string) => {
    const doc = documents.find(d => d.id === id);
    if (!doc) return false;

    // Delete from storage
    await supabase.storage.from('documents').remove([doc.file_path]);

    // Delete from database
    const { error } = await supabase
      .from('documents')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting document:', error);
      toast.error('Failed to delete document');
      return false;
    }

    setDocuments(prev => prev.filter(d => d.id !== id));
    toast.success('Document deleted');
    return true;
  };

  return {
    documents,
    loading,
    uploading,
    loadDocuments,
    uploadDocument,
    deleteDocument,
  };
};
