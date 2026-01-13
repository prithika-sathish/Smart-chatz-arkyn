import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import type { Json } from '@/integrations/supabase/types';

export interface FolderMemory {
  id: string;
  folder_id: string;
  chat_id: string;
  model: string | null;
  category: string;
  title: string;
  content: string;
  metadata: Json;
  created_at: string;
  updated_at: string;
}

const CATEGORIES = [
  'general',
  'feature',
  'patent',
  'research',
  'decision',
  'idea',
  'todo',
  'reference',
] as const;

export type MemoryCategory = typeof CATEGORIES[number];

export function useFolderMemory(folderId: string | undefined) {
  const [memories, setMemories] = useState<FolderMemory[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isReindexing, setIsReindexing] = useState(false);
  const { user } = useAuth();

  const loadMemories = useCallback(async () => {
    if (!folderId || !user) return;
    
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('folder_memory')
        .select('id, folder_id, chat_id, model, category, title, content, metadata, created_at, updated_at')
        .eq('folder_id', folderId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setMemories((data as FolderMemory[]) || []);
    } catch (error) {
      console.error('Error loading folder memories:', error);
    } finally {
      setIsLoading(false);
    }
  }, [folderId, user]);

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  const pinMessage = useCallback(async (
    chatId: string,
    content: string,
    model: string | null,
    category: MemoryCategory = 'general',
    title?: string
  ) => {
    if (!folderId || !user) return null;

    // Auto-generate title from content if not provided
    const autoTitle = title || content.substring(0, 60).replace(/\n/g, ' ').trim() + (content.length > 60 ? '...' : '');

    try {
      const { data, error } = await supabase
        .from('folder_memory')
        .insert({
          folder_id: folderId,
          chat_id: chatId,
          user_id: user.id,
          model,
          category,
          title: autoTitle,
          content,
          metadata: {},
        })
        .select('id, folder_id, chat_id, model, category, title, content, metadata, created_at, updated_at')
        .single();

      if (error) throw error;

      setMemories(prev => [(data as FolderMemory), ...prev]);
      toast.success('Pinned to folder memory');
      
      // Trigger embedding generation for semantic search
      // Fire and forget - don't block the UI
      supabase.functions.invoke('generate-embeddings', {
        body: { 
          chunkIds: [data.id], 
          table: 'folder_memory' 
        }
      }).then(({ error: embedError }) => {
        if (embedError) {
          console.warn('Failed to generate embedding for memory:', embedError);
        } else {
          console.log('Embedding generated for memory:', data.id);
        }
      });
      
      return data as FolderMemory;
    } catch (error) {
      console.error('Error pinning message:', error);
      toast.error('Failed to pin message');
      return null;
    }
  }, [folderId, user]);

  const updateMemory = useCallback(async (
    memoryId: string,
    updates: Partial<Pick<FolderMemory, 'title' | 'content' | 'category'>>
  ) => {
    if (!user) return false;

    try {
      const { error } = await supabase
        .from('folder_memory')
        .update(updates)
        .eq('id', memoryId)
        .eq('user_id', user.id);

      if (error) throw error;

      setMemories(prev => prev.map(m => 
        m.id === memoryId ? { ...m, ...updates } : m
      ));
      toast.success('Memory updated');
      return true;
    } catch (error) {
      console.error('Error updating memory:', error);
      toast.error('Failed to update memory');
      return false;
    }
  }, [user]);

  const deleteMemory = useCallback(async (memoryId: string) => {
    if (!user) return false;

    try {
      const { error } = await supabase
        .from('folder_memory')
        .delete()
        .eq('id', memoryId)
        .eq('user_id', user.id);

      if (error) throw error;

      setMemories(prev => prev.filter(m => m.id !== memoryId));
      toast.success('Memory removed');
      return true;
    } catch (error) {
      console.error('Error deleting memory:', error);
      toast.error('Failed to delete memory');
      return false;
    }
  }, [user]);

  const searchMemories = useCallback(async (query: string) => {
    if (!folderId || !user || !query.trim()) return memories;

    try {
      const { data, error } = await supabase
        .from('folder_memory')
        .select('id, folder_id, chat_id, model, category, title, content, metadata, created_at, updated_at')
        .eq('folder_id', folderId)
        .eq('user_id', user.id)
        .textSearch('content_fts', query, { type: 'websearch' })
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data as FolderMemory[]) || [];
    } catch (error) {
      console.error('Error searching memories:', error);
      return memories;
    }
  }, [folderId, user, memories]);

  const reindexAllMemories = useCallback(async () => {
    if (!folderId || !user || memories.length === 0) return false;
    
    setIsReindexing(true);
    try {
      const memoryIds = memories.map(m => m.id);
      
      const { error } = await supabase.functions.invoke('generate-embeddings', {
        body: { 
          chunkIds: memoryIds, 
          table: 'folder_memory' 
        }
      });
      
      if (error) throw error;
      
      toast.success(`Reindexed ${memoryIds.length} memories for semantic search`);
      return true;
    } catch (error) {
      console.error('Error reindexing memories:', error);
      toast.error('Failed to reindex memories');
      return false;
    } finally {
      setIsReindexing(false);
    }
  }, [folderId, user, memories]);

  return {
    memories,
    isLoading,
    isReindexing,
    loadMemories,
    pinMessage,
    updateMemory,
    deleteMemory,
    searchMemories,
    reindexAllMemories,
    categories: CATEGORIES,
  };
}
