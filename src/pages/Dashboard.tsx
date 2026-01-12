import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Folder, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFolders } from '@/hooks/useFolders';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { UserMenu } from '@/components/UserMenu';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { format } from 'date-fns';

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.03,
      delayChildren: 0.05
    }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0 }
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { folders, loading, loadFolders, createFolder, updateFolder, deleteFolder } = useFolders();
  const [newFolderName, setNewFolderName] = useState('');
  const [editingFolder, setEditingFolder] = useState<{ id: string; name: string } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deletingFolder, setDeletingFolder] = useState<{ id: string; name: string } | null>(null);

  const handleDeleteFolder = async () => {
    if (!deletingFolder) return;
    await deleteFolder(deletingFolder.id);
    setDeletingFolder(null);
  };

  useEffect(() => { loadFolders(); }, [loadFolders]);

  const handleCreate = async () => {
    if (!newFolderName.trim()) return;
    await createFolder(newFolderName);
    setNewFolderName('');
    setDialogOpen(false);
  };

  const handleUpdate = async () => {
    if (!editingFolder || !editingFolder.name.trim()) return;
    await updateFolder(editingFolder.id, editingFolder.name);
    setEditingFolder(null);
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-50 glass-header">
        <div className="flex items-center justify-between px-4 lg:px-6 py-3">
          <div className="flex items-center gap-3">
            <SidebarTrigger className="h-9 w-9" />
            <h1 className="text-lg font-semibold">Dashboard</h1>
          </div>
          <UserMenu />
        </div>
      </header>

      <main className="flex-1 px-4 lg:px-6 py-6 overflow-y-auto">
        {/* Page Header */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.15 }}
          className="flex items-center justify-between mb-8"
        >
          <div>
            <h2 className="text-3xl font-bold tracking-tight">Your Folders</h2>
            <p className="text-muted-foreground mt-1">Organize your conversations</p>
          </div>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button className="h-11 px-5 hover-lift">
                <Plus className="h-4 w-4 mr-2" /> New Folder
              </Button>
            </DialogTrigger>
            <DialogContent className="glass-strong">
              <DialogHeader>
                <DialogTitle>Create Folder</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-4">
                <Input
                  placeholder="Folder name"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
                  className="h-12"
                />
                <Button onClick={handleCreate} className="w-full h-11">Create</Button>
              </div>
            </DialogContent>
          </Dialog>
        </motion.div>

        {/* Folders Grid */}
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-32 rounded-2xl bg-muted animate-pulse" />
            ))}
          </div>
        ) : folders.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.15 }}
            className="text-center py-20"
          >
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-muted mb-6">
              <Folder className="h-10 w-10 text-muted-foreground" />
            </div>
            <h3 className="text-xl font-semibold mb-2">No folders yet</h3>
            <p className="text-muted-foreground mb-6">Create your first folder to get started</p>
            <Button onClick={() => setDialogOpen(true)} className="hover-lift">
              <Plus className="h-4 w-4 mr-2" /> Create Folder
            </Button>
          </motion.div>
        ) : (
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
          >
            {folders.map((folder) => (
              <motion.div
                key={folder.id}
                variants={itemVariants}
                className="group relative bg-card hover:bg-accent/50 border border-border/50 rounded-2xl p-5 cursor-pointer transition-colors duration-150 hover:shadow-lg"
                onClick={() => navigate(`/folder/${folder.id}`)}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-primary/10 group-hover:bg-primary/20 transition-colors duration-150">
                    <Folder className="h-6 w-6 text-primary" />
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity duration-150"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="glass-strong">
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setEditingFolder({ id: folder.id, name: folder.name }); }}>
                        <Pencil className="h-4 w-4 mr-2" /> Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onClick={(e) => { 
                          e.stopPropagation(); 
                          setDeletingFolder({ id: folder.id, name: folder.name }); 
                        }}
                      >
                        <Trash2 className="h-4 w-4 mr-2" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <h3 className="font-semibold text-lg mb-1 truncate">{folder.name}</h3>
                <p className="text-sm text-muted-foreground">
                  Updated {format(new Date(folder.updated_at), 'MMM d, yyyy')}
                </p>
              </motion.div>
            ))}
          </motion.div>
        )}

        {/* Edit Dialog */}
        <Dialog open={!!editingFolder} onOpenChange={() => setEditingFolder(null)}>
          <DialogContent className="glass-strong">
            <DialogHeader>
              <DialogTitle>Rename Folder</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-4">
              <Input
                value={editingFolder?.name || ''}
                onChange={(e) => setEditingFolder(prev => prev ? { ...prev, name: e.target.value } : null)}
                onKeyDown={(e) => e.key === 'Enter' && handleUpdate()}
                className="h-12"
              />
            <Button onClick={handleUpdate} className="w-full h-11">Save</Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <ConfirmDialog
          open={!!deletingFolder}
          onOpenChange={() => setDeletingFolder(null)}
          title="Delete Folder?"
          description={`This will permanently delete "${deletingFolder?.name}" and all chats and documents inside. This action cannot be undone.`}
          variant="destructive"
          onConfirm={handleDeleteFolder}
        />
      </main>
    </div>
  );
}
