import { useState, useCallback, useEffect } from 'react';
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
  processing_stage?: 'pending' | 'parsing' | 'chunking' | 'complete' | null;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export const useDocuments = (folderId: string) => {
  const { user, session } = useAuth();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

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

  // Real-time subscription for document status updates
  useEffect(() => {
    if (!user || !folderId) return;

    const channel = supabase
      .channel(`documents-${folderId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'documents',
        filter: `folder_id=eq.${folderId}`,
      }, (payload) => {
        if (payload.eventType === 'UPDATE') {
          setDocuments(prev => prev.map(doc => 
            doc.id === payload.new.id ? { ...doc, ...payload.new } as Document : doc
          ));
        } else if (payload.eventType === 'INSERT') {
          // Check if document already exists to avoid duplicates
          setDocuments(prev => {
            const exists = prev.some(d => d.id === payload.new.id);
            if (exists) return prev;
            return [payload.new as Document, ...prev];
          });
        } else if (payload.eventType === 'DELETE') {
          setDocuments(prev => prev.filter(doc => doc.id !== payload.old.id));
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, folderId]);

  const uploadDocument = async (file: File) => {
    if (!user || !folderId || !session) return null;

    setUploading(true);
    setUploadProgress(0);

    try {
      // Upload file to storage with progress tracking
      const fileExt = file.name.split('.').pop();
      const filePath = `${user.id}/${folderId}/${crypto.randomUUID()}.${fileExt}`;

      // Use XMLHttpRequest for upload progress
      const uploadWithProgress = (): Promise<void> => {
        return new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) {
              const percent = Math.round((e.loaded / e.total) * 100);
              setUploadProgress(percent);
            }
          };
          
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve();
            } else {
              reject(new Error(`Upload failed: ${xhr.status}`));
            }
          };
          
          xhr.onerror = () => reject(new Error('Upload failed'));
          
          const url = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/documents/${filePath}`;
          xhr.open('POST', url);
          xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
          xhr.setRequestHeader('x-upsert', 'true');
          xhr.send(file);
        });
      };

      try {
        await uploadWithProgress();
      } catch (uploadError) {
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

      // Add to local state immediately (realtime will handle updates)
      setDocuments(prev => {
        const exists = prev.some(d => d.id === data.id);
        if (exists) return prev;
        return [data as Document, ...prev];
      });
      toast.success('Document uploaded');

      // Create processing job instead of direct invoke
      const { error: jobError } = await supabase
        .from('document_jobs')
        .insert({
          document_id: data.id,
          scope: 'folder',
          status: 'queued',
          user_id: user.id,
          next_run_at: new Date().toISOString(),
        });

      if (jobError) {
        console.error('Failed to create processing job:', jobError);
        // Update document status to failed if job creation fails
        await supabase.from('documents').update({ 
          status: 'failed', 
          error_message: 'Failed to queue for processing' 
        }).eq('id', data.id);
        toast.error('Failed to queue document for processing');
      }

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
    uploadProgress,
    loadDocuments,
    uploadDocument,
    deleteDocument,
  };
};
