import { useState, useCallback, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export interface ChatWithFolder {
  id: string;
  folder_id: string;
  folder_name: string;
  title: string;
  default_model: string | null;
  created_at: string;
  updated_at: string;
}

export interface FolderWithChats {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  chats: ChatWithFolder[];
}

export const useAllChats = () => {
  const { user } = useAuth();
  const [foldersWithChats, setFoldersWithChats] = useState<FolderWithChats[]>([]);
  const [allChats, setAllChats] = useState<ChatWithFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const loadAll = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    
    setLoading(true);
    
    try {
      // Load folders
      const { data: folders, error: foldersError } = await supabase
        .from('folders')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });

      if (foldersError) {
        console.error('Error loading folders:', foldersError);
        return;
      }

      // Load all chats
      const { data: chats, error: chatsError } = await supabase
        .from('chats')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });

      if (chatsError) {
        console.error('Error loading chats:', chatsError);
        return;
      }

      // Build folder map
      const folderMap = new Map(folders?.map(f => [f.id, f.name]) || []);
      
      // Map chats with folder names
      const chatsWithFolders: ChatWithFolder[] = (chats || []).map(chat => ({
        ...chat,
        folder_name: folderMap.get(chat.folder_id) || 'Unknown',
      }));

      setAllChats(chatsWithFolders);

      // Group chats by folder
      const foldersWithChats: FolderWithChats[] = (folders || []).map(folder => ({
        ...folder,
        chats: chatsWithFolders.filter(c => c.folder_id === folder.id),
      }));

      setFoldersWithChats(foldersWithChats);
    } catch (error) {
      console.error('Error in loadAll:', error);
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Realtime subscription for chats
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel('all-chats-realtime')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chats',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          // Reload all data on any change
          loadAll();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'folders',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          loadAll();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadAll]);

  // Filter chats based on search query
  const filteredFolders = searchQuery.trim()
    ? foldersWithChats.map(folder => ({
        ...folder,
        chats: folder.chats.filter(chat =>
          chat.title.toLowerCase().includes(searchQuery.toLowerCase())
        ),
      })).filter(folder => folder.chats.length > 0 || folder.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : foldersWithChats;

  const filteredChats = searchQuery.trim()
    ? allChats.filter(chat =>
        chat.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        chat.folder_name.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : allChats;

  return {
    foldersWithChats: filteredFolders,
    allChats: filteredChats,
    loading,
    loadAll,
    searchQuery,
    setSearchQuery,
  };
};
