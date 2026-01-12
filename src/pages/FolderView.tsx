import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, MessageSquare, Search, MoreVertical, Pencil, Trash2, Upload, FileText, X, Loader2, RefreshCw, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useChats } from '@/hooks/useChats';
import { useDocuments } from '@/hooks/useDocuments';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { DropZone } from '@/components/DropZone';
import { Progress } from '@/components/ui/progress';
import { UserMenu } from '@/components/UserMenu';
import { Skeleton } from '@/components/ui/skeleton';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.02, delayChildren: 0.03 }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 6 },
  show: { opacity: 1, y: 0 }
};

export default function FolderView() {
  const { folderId } = useParams<{ folderId: string }>();
  const navigate = useNavigate();
  const { chats, loading, loadChats, createChat, updateChat, deleteChat, searchChats } = useChats(folderId!);
  const { documents, loading: docsLoading, uploading, uploadProgress, loadDocuments, uploadDocument, deleteDocument } = useDocuments(folderId!);
  const [folderName, setFolderName] = useState<string>('');

  // Processing stage helpers with status color
  const getStageInfo = (stage?: string | null, status?: string) => {
    if (status === 'failed') return { label: 'Processing failed', progress: 0, color: 'text-destructive' };
    
    switch (stage) {
      case 'parsing': return { label: 'Extracting text...', progress: 35, color: 'text-primary' };
      case 'chunking': return { label: 'Creating searchable chunks...', progress: 70, color: 'text-primary' };
      case 'complete': return { label: 'Ready for chat', progress: 100, color: 'text-green-600 dark:text-green-400' };
      default: return { label: 'Waiting in queue...', progress: 10, color: 'text-muted-foreground' };
    }
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [editingChat, setEditingChat] = useState<{ id: string; title: string } | null>(null);
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);
  
  // Delete confirmation state
  const [deleteConfirm, setDeleteConfirm] = useState<{
    type: 'chat' | 'document';
    id: string;
    name: string;
  } | null>(null);

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    
    if (deleteConfirm.type === 'chat') {
      await deleteChat(deleteConfirm.id);
    } else {
      await deleteDocument(deleteConfirm.id);
    }
    setDeleteConfirm(null);
  };

  // Fetch folder name
  useEffect(() => {
    const fetchFolderName = async () => {
      if (!folderId) return;
      const { data } = await supabase
        .from('folders')
        .select('name')
        .eq('id', folderId)
        .single();
      if (data) setFolderName(data.name);
    };
    fetchFolderName();
  }, [folderId]);

  useEffect(() => { loadChats(); loadDocuments(); }, [loadChats, loadDocuments]);

  const { user } = useAuth();

  const handleReprocessDocument = async (docId: string) => {
    if (!user) return;
    setReprocessingId(docId);
    try {
      // Reset document status
      await supabase.from('documents').update({ 
        status: 'pending',
        error_message: null,
        processing_stage: 'pending',
      }).eq('id', docId);
      
      // Trigger processing via edge function
      const { error } = await supabase.functions.invoke('process-document', {
        body: { documentId: docId, scope: 'folder' },
      });
      
      if (error) throw error;
      toast.success('Document queued for reprocessing');
    } catch (err) {
      console.error('Reprocess error:', err);
      toast.error('Failed to reprocess document');
    } finally {
      setReprocessingId(null);
    }
  };

  const handleNewChat = async () => {
    const chat = await createChat();
    if (chat) navigate(`/folder/${folderId}/chat/${chat.id}`);
  };

  const handleSearch = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchQuery(value);
    // Debounced search
    const timer = setTimeout(() => searchChats(value), 150);
    return () => clearTimeout(timer);
  }, [searchChats]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    
    // Limit to 10 files
    const filesToUpload = Array.from(files).slice(0, 10);
    for (const file of filesToUpload) {
      await uploadDocument(file);
    }
    // Reset input so the same files can be selected again
    e.target.value = '';
  };

  const handleFilesDropped = async (files: File[]) => {
    // Limit to 10 files
    const filesToUpload = files.slice(0, 10);
    for (const file of filesToUpload) {
      await uploadDocument(file);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-50 glass-header">
        <div className="flex items-center justify-between px-4 lg:px-6 py-3">
          <div className="flex items-center gap-3">
            <SidebarTrigger className="h-9 w-9" />
            <h1 className="text-lg font-semibold">{folderName || 'Folder'}</h1>
          </div>
          <UserMenu />
        </div>
      </header>

      <main className="flex-1 px-4 lg:px-6 py-6 overflow-y-auto">
        <div className="grid gap-8 lg:grid-cols-3">
          {/* Chats Section */}
          <div className="lg:col-span-2 space-y-6">
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            >
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Chats</h2>
                <p className="text-muted-foreground">Your conversations in this folder</p>
              </div>
              <Button onClick={handleNewChat} className="h-11 px-5 hover-lift">
                <Plus className="h-4 w-4 mr-2" /> New Chat
              </Button>
            </motion.div>
            
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.03, duration: 0.15 }}
              className="relative"
            >
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search chats..."
                value={searchQuery}
                onChange={handleSearch}
                className="pl-11 h-12 bg-muted/50 border-border/50 rounded-xl"
              />
            </motion.div>

            {loading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex items-center gap-3 bg-card border border-border/50 rounded-xl p-4">
                    <Skeleton className="h-10 w-10 rounded-lg" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                ))}
              </div>
            ) : chats.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.15 }}
                className="text-center py-16"
              >
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-muted mb-4">
                  <MessageSquare className="h-8 w-8 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-semibold mb-2">No chats yet</h3>
                <p className="text-muted-foreground mb-4">Start a new conversation</p>
                <Button onClick={handleNewChat} className="hover-lift">
                  <Plus className="h-4 w-4 mr-2" /> New Chat
                </Button>
              </motion.div>
            ) : (
              <motion.div
                variants={containerVariants}
                initial="hidden"
                animate="show"
                className="space-y-2"
              >
                {chats.map((chat) => (
                  <motion.div
                    key={chat.id}
                    variants={itemVariants}
                    className="group flex items-center gap-3 bg-card hover:bg-accent/50 border border-border/50 rounded-xl p-4 cursor-pointer transition-colors duration-100"
                    onClick={() => navigate(`/folder/${folderId}/chat/${chat.id}`)}
                  >
                    <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-muted group-hover:bg-primary/10 transition-colors duration-100">
                      <MessageSquare className="h-5 w-5 text-muted-foreground group-hover:text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium truncate">{chat.title}</h3>
                      <p className="text-xs text-muted-foreground">
                        {format(new Date(chat.updated_at), 'MMM d, h:mm a')}
                      </p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="glass-strong">
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setEditingChat({ id: chat.id, title: chat.title }); }}>
                          <Pencil className="h-4 w-4 mr-2" /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={(e) => { 
                            e.stopPropagation(); 
                            setDeleteConfirm({ type: 'chat', id: chat.id, name: chat.title }); 
                          }}
                        >
                          <Trash2 className="h-4 w-4 mr-2" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </div>

          {/* Documents Section */}
          <div className="space-y-6">
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.15 }}
              className="flex items-center justify-between"
            >
              <div>
                <h2 className="text-xl font-bold tracking-tight">Documents</h2>
                <p className="text-sm text-muted-foreground">Context for all chats</p>
              </div>
              <label>
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.docx,.txt,.doc,.md"
                  multiple
                  onChange={handleFileUpload}
                  disabled={uploading}
                />
                <Button asChild disabled={uploading} size="sm" className="hover-lift">
                  <span>
                    {uploading ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4 mr-2" />
                    )}
                    {uploading ? `${uploadProgress}%` : 'Upload'}
                  </span>
                </Button>
              </label>
            </motion.div>

            <DropZone onFilesDropped={handleFilesDropped} className="min-h-[200px]">
              {docsLoading ? (
                <div className="space-y-2">
                  {[1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-3 bg-card border border-border/50 rounded-xl p-3">
                      <Skeleton className="h-9 w-9 rounded-lg" />
                      <Skeleton className="h-4 flex-1" />
                    </div>
                  ))}
                </div>
              ) : documents.length === 0 ? (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.15 }}
                  className="text-center py-12 border border-dashed border-border/50 rounded-xl"
                >
                  <FileText className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No documents yet</p>
                  <p className="text-xs text-muted-foreground">Drop files here or click Upload</p>
                </motion.div>
              ) : (
                <motion.div
                  variants={containerVariants}
                  initial="hidden"
                  animate="show"
                  className="space-y-2"
                >
                  {documents.map((doc) => (
                    <motion.div
                      key={doc.id}
                      variants={itemVariants}
                      className="group flex items-center gap-3 bg-card border border-border/50 rounded-xl p-3"
                    >
                      <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-muted shrink-0">
                        {doc.status === 'processing' || reprocessingId === doc.id ? (
                          <Loader2 className="h-4 w-4 text-primary animate-spin" />
                        ) : doc.status === 'failed' ? (
                          <AlertCircle className="h-4 w-4 text-destructive" />
                        ) : doc.status === 'completed' ? (
                          <CheckCircle2 className="h-4 w-4 text-green-600" />
                        ) : (
                          <FileText className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-sm truncate block">{doc.name}</span>
                        {(doc.status === 'processing' || reprocessingId === doc.id) && (
                          <div className="space-y-1 mt-1">
                            <span className={`text-xs ${getStageInfo(doc.processing_stage, doc.status).color}`}>
                              {getStageInfo(doc.processing_stage, doc.status).label}
                            </span>
                            <Progress 
                              value={getStageInfo(doc.processing_stage, doc.status).progress} 
                              className="h-1 w-full"
                            />
                          </div>
                        )}
                        {doc.status === 'failed' && !reprocessingId && (
                          <span 
                            className={`text-xs ${getStageInfo(doc.processing_stage, doc.status).color} truncate block max-w-[180px]`}
                            title={doc.error_message || 'Processing failed'}
                          >
                            {doc.error_message || getStageInfo(doc.processing_stage, doc.status).label}
                          </span>
                        )}
                        {doc.status === 'completed' && !reprocessingId && (
                          <span className={`text-xs ${getStageInfo('complete', doc.status).color}`}>
                            {getStageInfo('complete', doc.status).label}
                          </span>
                        )}
                        {doc.status === 'pending' && !reprocessingId && (
                          <span className={`text-xs ${getStageInfo(doc.processing_stage, doc.status).color}`}>
                            {getStageInfo(doc.processing_stage, doc.status).label}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {(doc.status === 'failed' || doc.status === 'completed') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                            onClick={() => handleReprocessDocument(doc.id)}
                            disabled={reprocessingId === doc.id}
                            title={doc.status === 'failed' ? 'Retry processing' : 'Reprocess document'}
                          >
                            <RefreshCw className={`h-3 w-3 ${reprocessingId === doc.id ? 'animate-spin' : ''}`} />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                          onClick={() => setDeleteConfirm({ type: 'document', id: doc.id, name: doc.name })}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    </motion.div>
                  ))}
                </motion.div>
              )}
            </DropZone>
          </div>
        </div>

        {/* Edit Dialog */}
        <Dialog open={!!editingChat} onOpenChange={() => setEditingChat(null)}>
          <DialogContent className="glass-strong">
            <DialogHeader>
              <DialogTitle>Rename Chat</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-4">
              <Input
                value={editingChat?.title || ''}
                onChange={(e) => setEditingChat(prev => prev ? { ...prev, title: e.target.value } : null)}
                className="h-12"
              />
              <Button
                onClick={() => { if (editingChat) { updateChat(editingChat.id, editingChat.title); setEditingChat(null); } }}
                className="w-full h-11"
              >
                Save
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <ConfirmDialog
          open={!!deleteConfirm}
          onOpenChange={() => setDeleteConfirm(null)}
          title={deleteConfirm?.type === 'chat' ? 'Delete Chat?' : 'Delete Document?'}
          description={
            deleteConfirm?.type === 'chat'
              ? `This will permanently delete "${deleteConfirm?.name}" and all its messages. This action cannot be undone.`
              : `This will permanently delete "${deleteConfirm?.name}" and remove it from your folder's context. This action cannot be undone.`
          }
          variant="destructive"
          onConfirm={handleConfirmDelete}
        />
      </main>
    </div>
  );
}
