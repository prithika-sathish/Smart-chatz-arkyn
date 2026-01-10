import { useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export interface Folder {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export const useFolders = () => {
  const { user } = useAuth();
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loading, setLoading] = useState(true);

  const loadFolders = useCallback(async () => {
    if (!user) return;
    
    setLoading(true);
    const { data, error } = await supabase
      .from('folders')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error loading folders:', error);
      toast.error('Failed to load folders');
    } else {
      setFolders(data || []);
    }
    setLoading(false);
  }, [user]);

  const createFolder = async (name: string, description?: string) => {
    if (!user) return null;

    const { data, error } = await supabase
      .from('folders')
      .insert({
        user_id: user.id,
        name,
        description,
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating folder:', error);
      toast.error('Failed to create folder');
      return null;
    }

    setFolders(prev => [data, ...prev]);
    toast.success('Folder created');
    return data;
  };

  const updateFolder = async (id: string, name: string, description?: string) => {
    const { error } = await supabase
      .from('folders')
      .update({ name, description })
      .eq('id', id);

    if (error) {
      console.error('Error updating folder:', error);
      toast.error('Failed to update folder');
      return false;
    }

    setFolders(prev => prev.map(f => 
      f.id === id ? { ...f, name, description: description || null } : f
    ));
    toast.success('Folder updated');
    return true;
  };

  const deleteFolder = async (id: string) => {
    const { error } = await supabase
      .from('folders')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting folder:', error);
      toast.error('Failed to delete folder');
      return false;
    }

    setFolders(prev => prev.filter(f => f.id !== id));
    toast.success('Folder deleted');
    return true;
  };

  return {
    folders,
    loading,
    loadFolders,
    createFolder,
    updateFolder,
    deleteFolder,
  };
};
