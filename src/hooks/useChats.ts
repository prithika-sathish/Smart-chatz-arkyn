import { useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export interface Chat {
  id: string;
  folder_id: string;
  title: string;
  default_model: string;
  created_at: string;
  updated_at: string;
}

export const useChats = (folderId: string) => {
  const { user } = useAuth();
  const [chats, setChats] = useState<Chat[]>([]);
  const [loading, setLoading] = useState(true);

  const loadChats = useCallback(async () => {
    if (!user || !folderId) return;
    
    setLoading(true);
    const { data, error } = await supabase
      .from('chats')
      .select('*')
      .eq('folder_id', folderId)
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error loading chats:', error);
      toast.error('Failed to load chats');
    } else {
      setChats(data || []);
    }
    setLoading(false);
  }, [user, folderId]);

  const createChat = async (title: string = 'New Chat') => {
    if (!user || !folderId) return null;

    const { data, error } = await supabase
      .from('chats')
      .insert({
        folder_id: folderId,
        user_id: user.id,
        title,
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating chat:', error);
      toast.error('Failed to create chat');
      return null;
    }

    setChats(prev => [data, ...prev]);
    return data;
  };

  const updateChat = async (id: string, title: string, defaultModel?: string) => {
    const updateData: Partial<Chat> = { title };
    if (defaultModel) updateData.default_model = defaultModel;

    const { error } = await supabase
      .from('chats')
      .update(updateData)
      .eq('id', id);

    if (error) {
      console.error('Error updating chat:', error);
      toast.error('Failed to update chat');
      return false;
    }

    setChats(prev => prev.map(c => 
      c.id === id ? { ...c, ...updateData } : c
    ));
    return true;
  };

  const deleteChat = async (id: string) => {
    const { error } = await supabase
      .from('chats')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting chat:', error);
      toast.error('Failed to delete chat');
      return false;
    }

    setChats(prev => prev.filter(c => c.id !== id));
    toast.success('Chat deleted');
    return true;
  };

  const searchChats = async (query: string) => {
    if (!user || !folderId || !query.trim()) {
      return loadChats();
    }

    setLoading(true);
    const { data, error } = await supabase
      .from('chats')
      .select('*')
      .eq('folder_id', folderId)
      .eq('user_id', user.id)
      .ilike('title', `%${query}%`)
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error searching chats:', error);
    } else {
      setChats(data || []);
    }
    setLoading(false);
  };

  return {
    chats,
    loading,
    loadChats,
    createChat,
    updateChat,
    deleteChat,
    searchChats,
  };
};
