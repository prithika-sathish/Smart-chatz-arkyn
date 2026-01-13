import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  FileText, 
  ArrowUpToLine, 
  Trash2, 
  ChevronDown,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Eye
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { DocumentPreviewModal } from './DocumentPreviewModal';

interface ChatDocument {
  id: string;
  name: string;
  status: string;
  processing_stage?: string | null;
  error_message?: string | null;
}

interface ChatDocumentsListProps {
  documents: ChatDocument[];
  onDocumentDeleted: (id: string) => void;
  onDocumentPromoted: (id: string) => void;
}

export const ChatDocumentsList = ({
  documents,
  onDocumentDeleted,
  onDocumentPromoted,
}: ChatDocumentsListProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [documentToDelete, setDocumentToDelete] = useState<ChatDocument | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ id: string; name: string } | null>(null);

  if (documents.length === 0) return null;

  const handlePromote = async (doc: ChatDocument) => {
    setPromotingId(doc.id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Please sign in');
        return;
      }

      const { data, error } = await supabase.functions.invoke('promote-chat-document', {
        body: { chatDocumentId: doc.id },
      });

      if (error) throw error;

      if (data.status === 'duplicate') {
        toast.warning(data.message);
      } else if (data.status === 'success') {
        toast.success(data.message);
        onDocumentPromoted(doc.id);
      }
    } catch (e) {
      console.error('Promote error:', e);
      toast.error('Failed to promote document');
    } finally {
      setPromotingId(null);
    }
  };

  const handleReprocess = async (doc: ChatDocument) => {
    setReprocessingId(doc.id);
    try {
      const { error } = await supabase.functions.invoke('process-chat-document', {
        body: { documentId: doc.id },
      });

      if (error) throw error;
      toast.success('Document reprocessing started');
    } catch (e) {
      console.error('Reprocess error:', e);
      toast.error('Failed to reprocess document');
    } finally {
      setReprocessingId(null);
    }
  };

  const handleDelete = async () => {
    if (!documentToDelete) return;

    try {
      // Delete from storage first
      const { data: doc } = await supabase
        .from('chat_documents')
        .select('file_path')
        .eq('id', documentToDelete.id)
        .single();

      if (doc?.file_path) {
        await supabase.storage.from('chat-documents').remove([doc.file_path]);
      }

      // Delete chunks
      await supabase
        .from('chat_document_chunks')
        .delete()
        .eq('chat_document_id', documentToDelete.id);

      // Delete document record
      const { error } = await supabase
        .from('chat_documents')
        .delete()
        .eq('id', documentToDelete.id);

      if (error) throw error;

      toast.success('Document deleted');
      onDocumentDeleted(documentToDelete.id);
    } catch (e) {
      console.error('Delete error:', e);
      toast.error('Failed to delete document');
    } finally {
      setDeleteDialogOpen(false);
      setDocumentToDelete(null);
    }
  };

  const getStatusIcon = (status: string, stage?: string | null) => {
    if (status === 'completed' || stage === 'complete') {
      return <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />;
    }
    if (status === 'failed') {
      return <XCircle className="w-3.5 h-3.5 text-destructive" />;
    }
    if (status === 'processing') {
      const stageLabel = stage === 'parsing' ? 'Extracting...' : 
                         stage === 'chunking' ? 'Chunking...' : 'Processing...';
      return (
        <div className="flex items-center gap-1">
          <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
          <span className="text-[10px] text-muted-foreground">{stageLabel}</span>
        </div>
      );
    }
    return <Clock className="w-3.5 h-3.5 text-muted-foreground" />;
  };

  return (
    <>
      <Collapsible open={isOpen} onOpenChange={setIsOpen} className="w-full">
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-between h-9 px-3 rounded-lg bg-muted/50 hover:bg-muted"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <FileText className="w-4 h-4 text-muted-foreground" />
              Chat Documents ({documents.length})
            </span>
            <ChevronDown
              className={cn(
                "w-4 h-4 text-muted-foreground transition-transform duration-200",
                isOpen && "rotate-180"
              )}
            />
          </Button>
        </CollapsibleTrigger>

        <CollapsibleContent className="mt-2">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="space-y-1.5 bg-muted/30 rounded-lg p-2"
          >
            <AnimatePresence mode="popLayout">
              {documents.map((doc) => {
                const isReprocessing = reprocessingId === doc.id;
                
                return (
                  <motion.div
                    key={doc.id}
                    layout
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    className="flex items-center gap-2 p-2 rounded-md bg-background/60 hover:bg-background transition-colors"
                  >
                    <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="text-sm truncate block">{doc.name}</span>
                      {doc.status === 'failed' && doc.error_message && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="text-[10px] text-destructive truncate block max-w-[150px] cursor-help">
                              {doc.error_message}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="bottom" className="max-w-[300px]">
                            <p className="text-xs">{doc.error_message}</p>
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                    
                    {isReprocessing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                    ) : (
                      getStatusIcon(doc.status, doc.processing_stage)
                    )}

                    {/* Reprocess button for failed docs */}
                    {doc.status === 'failed' && !isReprocessing && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 shrink-0 text-primary"
                            onClick={() => handleReprocess(doc)}
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">
                          <p>Retry Processing</p>
                        </TooltipContent>
                      </Tooltip>
                    )}

                    {/* Preview button for completed docs */}
                    {doc.status === 'completed' && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 shrink-0"
                            onClick={() => setPreviewDoc({ id: doc.id, name: doc.name })}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">
                          <p>Preview</p>
                        </TooltipContent>
                      </Tooltip>
                    )}

                    {doc.status === 'completed' && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 shrink-0"
                            onClick={() => handlePromote(doc)}
                            disabled={promotingId === doc.id}
                          >
                            {promotingId === doc.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ArrowUpToLine className="w-3.5 h-3.5" />
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">
                          <p>Promote to Folder</p>
                        </TooltipContent>
                      </Tooltip>
                    )}

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                          onClick={() => {
                            setDocumentToDelete(doc);
                            setDeleteDialogOpen(true);
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top">
                        <p>Delete</p>
                      </TooltipContent>
                    </Tooltip>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        </CollapsibleContent>
      </Collapsible>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete document?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{documentToDelete?.name}" and its extracted content. 
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Document Preview Modal */}
      <DocumentPreviewModal
        documentId={previewDoc?.id || null}
        documentName={previewDoc?.name || ''}
        open={!!previewDoc}
        onOpenChange={(open) => !open && setPreviewDoc(null)}
      />
    </>
  );
};