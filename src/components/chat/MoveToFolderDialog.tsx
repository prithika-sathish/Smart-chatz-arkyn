import { useState } from 'react';
import { Folder, Clock, Plus, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useFolders } from '@/hooks/useFolders';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface MoveToFolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chatId: string;
  currentFolderId?: string | null;
  onMoved: () => void;
}

export const MoveToFolderDialog = ({
  open,
  onOpenChange,
  chatId,
  currentFolderId,
  onMoved,
}: MoveToFolderDialogProps) => {
  const { folders, createFolder } = useFolders();
  const [newFolderName, setNewFolderName] = useState('');
  const [isMoving, setIsMoving] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const handleMove = async (folderId: string | null) => {
    if (folderId === currentFolderId) return;
    
    setIsMoving(true);
    
    const { error } = await supabase
      .from('chats')
      .update({ 
        folder_id: folderId,
        updated_at: new Date().toISOString(), // Force update timestamp
      })
      .eq('id', chatId);

    if (error) {
      console.error('[MoveToFolder] Error moving chat:', error);
      toast.error('Failed to move chat');
      setIsMoving(false);
      return;
    }

    toast.success(folderId ? 'Chat moved to folder' : 'Chat moved to History');
    
    // IMPORTANT: Wait for realtime to propagate, then trigger callback
    await new Promise(resolve => setTimeout(resolve, 200));
    
    setIsMoving(false);
    onMoved();
    onOpenChange(false);
  };

  const handleCreateAndMove = async () => {
    if (!newFolderName.trim()) return;
    
    setIsCreating(true);
    const folder = await createFolder(newFolderName);
    setIsCreating(false);
    
    if (folder) {
      setNewFolderName('');
      await handleMove(folder.id);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong max-w-sm">
        <DialogHeader>
          <DialogTitle>Move to Folder</DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          {/* Move to History option */}
          <Button
            variant={currentFolderId === null ? "secondary" : "ghost"}
            className="w-full justify-start h-10"
            onClick={() => handleMove(null)}
            disabled={isMoving || currentFolderId === null}
          >
            <Clock className="h-4 w-4 mr-3 text-muted-foreground" />
            <span className="flex-1 text-left">History</span>
            {currentFolderId === null && (
              <span className="text-xs text-muted-foreground">Current</span>
            )}
          </Button>

          <Separator className="my-3" />

          {/* Existing folders */}
          <ScrollArea className="max-h-[200px]">
            <div className="space-y-1">
              {folders.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No folders yet
                </p>
              ) : (
                folders.map((folder) => (
                  <Button
                    key={folder.id}
                    variant={folder.id === currentFolderId ? "secondary" : "ghost"}
                    className="w-full justify-start h-10"
                    onClick={() => handleMove(folder.id)}
                    disabled={isMoving || folder.id === currentFolderId}
                  >
                    <Folder className="h-4 w-4 mr-3 text-muted-foreground" />
                    <span className="flex-1 text-left truncate">{folder.name}</span>
                    {folder.id === currentFolderId && (
                      <span className="text-xs text-muted-foreground">Current</span>
                    )}
                  </Button>
                ))
              )}
            </div>
          </ScrollArea>

          {/* Create new folder */}
          <Separator className="my-3" />
          <div className="flex gap-2">
            <Input
              placeholder="New folder name"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateAndMove()}
              className="h-10"
            />
            <Button 
              onClick={handleCreateAndMove} 
              disabled={!newFolderName.trim() || isCreating}
              size="icon"
              className="h-10 w-10 shrink-0"
            >
              {isCreating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
