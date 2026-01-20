import { useEffect, useRef, useState, useCallback, useMemo, useLayoutEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { FileText, Sparkles, ChevronDown, Pencil, FolderInput, Trash2 } from 'lucide-react';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { ChatDocumentsList } from './ChatDocumentsList';
import { SplitResponse } from './SplitResponse';
import { EmptyState } from './EmptyState';
import { PinMessageDialog } from './PinMessageDialog';
import { MoveToFolderDialog } from './MoveToFolderDialog';
import { DropZone } from '@/components/DropZone';
import { FolderMemoryPanel } from '@/components/FolderMemoryPanel';
import { useChat, Message } from '@/hooks/useChat';
import { useFolderMemory, MemoryCategory } from '@/hooks/useFolderMemory';
import { useAllChats } from '@/hooks/useAllChats';
import { Skeleton } from '@/components/ui/skeleton';
import { UserMenu } from '@/components/UserMenu';
import { TokenUsageMeter } from '@/components/TokenUsageMeter';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { DEFAULT_MODEL } from '@/lib/models';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DocumentProcessingProgress } from './DocumentProcessingProgress';
import { AIProcessingIndicator } from './AIProcessingIndicator';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface ChatDocument {
  id: string;
  name: string;
  status: string;
  processing_stage?: string | null;
  error_message?: string | null;
}

export const ChatView = () => {
  const { folderId, chatId } = useParams<{ folderId?: string; chatId: string }>();
  const navigate = useNavigate();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [selectedModels, setSelectedModels] = useState<string[]>([DEFAULT_MODEL]);
  const [chatDocs, setChatDocs] = useState<ChatDocument[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [suggestedPrompt, setSuggestedPrompt] = useState<string | null>(null);
  const [pinDialogOpen, setPinDialogOpen] = useState(false);
  const [pinContent, setPinContent] = useState({ content: '', model: '' });
  const [chatTitle, setChatTitle] = useState('Chat');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(folderId || null);
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [chatLoadError, setChatLoadError] = useState(false);
  const { user } = useAuth();
  const { loadAll } = useAllChats();

  // Persist model selection to database
  const persistModels = useCallback(async (models: string[]) => {
    if (!chatId) return;
    
    const { error } = await supabase
      .from('chats')
      .update({ 
        models: models,
        default_model: models[0] || DEFAULT_MODEL,
      })
      .eq('id', chatId);

    if (error) {
      console.error('[ChatView] Failed to persist models:', error);
    }
  }, [chatId]);

  const { pinMessage, memories } = useFolderMemory(folderId);

  const {
    messages,
    isLoading,
    isStreaming,
    streamingModels,
    streamingMessageIds,
    isExtractingMemory,
    usedFolderMemoryIds,
    usedDocuments,
    loadMessages,
    sendMessage,
    regenerate,
    stopStreaming,
  } = useChat(chatId!, folderId);

  // Load chat-specific documents
  const loadChatDocuments = useCallback(async () => {
    if (!chatId || !user) return;
    const { data } = await supabase
      .from('chat_documents')
      .select('id, name, status, processing_stage, error_message')
      .eq('chat_id', chatId)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (data) setChatDocs(data);
  }, [chatId, user]);

  // Load chat title, folder_id, and MODELS from database
  useEffect(() => {
    if (chatId) {
      setChatLoadError(false);
      supabase
        .from('chats')
        .select('title, folder_id, default_model, models')
        .eq('id', chatId)
        .single()
        .then(({ data, error }) => {
          if (error) {
            console.error('[ChatView] Failed to load chat:', error);
            setChatLoadError(true);
            toast.error('Failed to load chat');
            return;
          }
          
          if (data) {
            setChatTitle(data.title);
            setCurrentFolderId(data.folder_id);
            setNewTitle(data.title);
            
            // CRITICAL: Initialize models from DB
            const dbModels = data.models as string[] | null;
            if (dbModels && Array.isArray(dbModels) && dbModels.length > 0) {
              setSelectedModels(dbModels);
            } else if (data.default_model) {
              // Fallback to default_model for legacy chats
              setSelectedModels([data.default_model]);
              // Persist the models array for future loads
              persistModels([data.default_model]);
            } else {
              // Last resort: use DEFAULT_MODEL and persist it
              setSelectedModels([DEFAULT_MODEL]);
              persistModels([DEFAULT_MODEL]);
            }
          }
        });
    }
  }, [chatId, persistModels]);

  // Process pending message from NewChatPage (must run before regular effects)
  const pendingMessageProcessedRef = useRef(false);
  
  useLayoutEffect(() => {
    if (!chatId || pendingMessageProcessedRef.current) return;
    
    const pendingRaw = sessionStorage.getItem('pendingMessage');
    if (!pendingRaw) return;
    
    // Mark as processed immediately to prevent duplicate sends
    pendingMessageProcessedRef.current = true;
    sessionStorage.removeItem('pendingMessage');
    
    try {
      const pending = JSON.parse(pendingRaw);
      const models = pending.models?.length > 0 ? pending.models : [DEFAULT_MODEL];
      
      if (pending.content) {
        // Use setTimeout to ensure component is fully mounted
        setTimeout(() => {
          console.log('[ChatView] Sending pending message:', pending.content.slice(0, 50));
          sendMessage(pending.content, models);
        }, 150);
      }
    } catch (e) {
      console.error('[ChatView] Failed to process pending message:', e);
    }
  }, [chatId, sendMessage]);

  useEffect(() => {
    if (chatId) {
      loadMessages();
      loadChatDocuments();
    }
  }, [chatId, loadMessages, loadChatDocuments]);

  // Real-time subscription for chat document status updates
  useEffect(() => {
    if (!chatId || !user) return;
    
    const channel = supabase
      .channel(`chat-docs-${chatId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_documents',
          filter: `chat_id=eq.${chatId}`,
        },
        (payload) => {
          const newDoc = payload.new as ChatDocument;
          setChatDocs(prev => {
            // Avoid duplicates
            if (prev.some(d => d.id === newDoc.id)) return prev;
            return [newDoc, ...prev];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_documents',
          filter: `chat_id=eq.${chatId}`,
        },
        (payload) => {
          const updated = payload.new as {
            id: string;
            status: string;
            processing_stage?: string | null;
            error_message?: string | null;
          };
          setChatDocs(prev => prev.map(d => 
            d.id === updated.id 
              ? { ...d, status: updated.status, processing_stage: updated.processing_stage, error_message: updated.error_message } 
              : d
          ));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'chat_documents',
          filter: `chat_id=eq.${chatId}`,
        },
        (payload) => {
          const deleted = payload.old as { id: string };
          setChatDocs(prev => prev.filter(d => d.id !== deleted.id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [chatId, user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const uploadChatDocument = async (file: File) => {
    if (!user || !chatId) return;
    
    const filePath = `${user.id}/${chatId}/${Date.now()}-${file.name}`;
    
    const { error: uploadError } = await supabase.storage
      .from('chat-documents')
      .upload(filePath, file);

    if (uploadError) {
      console.error('Upload error:', uploadError);
      toast.error('Failed to upload file');
      return;
    }

    const { data: doc, error: dbError } = await supabase
      .from('chat_documents')
      .insert({
        chat_id: chatId,
        user_id: user.id,
        name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
        status: 'pending',
      })
      .select()
      .single();

    if (dbError) {
      console.error('DB error:', dbError);
      toast.error('Failed to save document');
      return;
    }

    setChatDocs(prev => [{ id: doc.id, name: doc.name, status: 'processing' }, ...prev]);

    // Return the doc for parallel processing
    return doc;
  };

  const processDocument = async (docId: string, fileName: string) => {
    try {
      await supabase.functions.invoke('process-chat-document', {
        body: { documentId: docId },
      });
      setChatDocs(prev => prev.map(d => d.id === docId ? { ...d, status: 'completed' } : d));
      toast.success(`${fileName} processed`);
    } catch (e) {
      console.error('Process error:', e);
      setChatDocs(prev => prev.map(d => d.id === docId ? { ...d, status: 'failed' } : d));
      toast.error(`Failed to process ${fileName}`);
    }
  };

  // Process files in parallel for faster uploads
  const handleFilesDropped = async (files: File[]) => {
    setIsUploading(true);
    
    try {
      // Upload all files in parallel
      const uploadPromises = files.map(file => uploadChatDocument(file));
      const uploadedDocs = await Promise.all(uploadPromises);
      
      // Process all documents in parallel (filter out failed uploads)
      const validDocs = uploadedDocs.filter(doc => doc !== undefined);
      const processPromises = validDocs.map(doc => processDocument(doc.id, doc.name));
      await Promise.all(processPromises);
      
      // Wait for database consistency before allowing message send
      await new Promise(resolve => setTimeout(resolve, 800));
    } catch (e) {
      console.error('File processing error:', e);
    }
    
    setIsUploading(false);
  };

  const handleSend = async (content: string, models: string[], files?: File[]) => {
    if (files && files.length > 0) {
      setIsUploading(true);
      
      try {
        // Upload and process files in parallel
        const uploadPromises = files.map(file => uploadChatDocument(file));
        const uploadedDocs = await Promise.all(uploadPromises);
        
        const validDocs = uploadedDocs.filter(doc => doc !== undefined);
        const processPromises = validDocs.map(doc => processDocument(doc.id, doc.name));
        await Promise.all(processPromises);
        
        // CRITICAL: Wait for database consistency before sending message
        // Ensures chunks are committed and queryable by the chat function
        await new Promise(resolve => setTimeout(resolve, 800));
      } catch (e) {
        console.error('File processing error:', e);
      }
      
      setIsUploading(false);
    }
    
    if (content) {
      sendMessage(content, models);
    }
  };

  const handleRegenerate = (messageId: string, newModel: string) => {
    regenerate(messageId, newModel);
  };

  const handleOpenPinDialog = (content: string, model?: string) => {
    setPinContent({ content, model: model || '' });
    setPinDialogOpen(true);
  };

  const handlePinMessage = async (category: MemoryCategory, title: string, content: string) => {
    if (!chatId) return;
    await pinMessage(chatId, content, pinContent.model || null, category, title);
  };

  const handleRenameChat = async () => {
    if (!chatId || !newTitle.trim()) return;
    
    const { error } = await supabase
      .from('chats')
      .update({ title: newTitle.trim() })
      .eq('id', chatId);

    if (error) {
      toast.error('Failed to rename chat');
      return;
    }

    setChatTitle(newTitle.trim());
    setRenameDialogOpen(false);
    loadAll();
    toast.success('Chat renamed');
  };

  const handleDeleteChat = async () => {
    if (!chatId) return;
    
    const { error } = await supabase
      .from('chats')
      .delete()
      .eq('id', chatId);

    if (error) {
      toast.error('Failed to delete chat');
      return;
    }

    toast.success('Chat deleted');
    loadAll();
    navigate('/');
  };

  const handleMoved = () => {
    loadAll();
    // Navigate to the new location if moved to a folder
  };

  // Group messages for split view rendering - use parent_message_id for proper linking
  const groupedMessages = (): { userMessage?: Message; responses: Message[] }[] => {
    const groups: { userMessage?: Message; responses: Message[] }[] = [];
    const userMessages = messages.filter(m => m.role === 'user');
    const processedAssistantIds = new Set<string>();

    userMessages.forEach((userMsg) => {
      // Find all assistant messages that reference this user message via parent_message_id
      const linkedResponses = messages.filter(
        m => m.role === 'assistant' && m.parent_message_id === userMsg.id
      );
      
      linkedResponses.forEach(r => processedAssistantIds.add(r.id));
      
      if (linkedResponses.length > 0) {
        groups.push({ userMessage: userMsg, responses: linkedResponses });
      } else {
        // Fallback: find sequential assistant messages after this user message (for legacy data)
        const userIndex = messages.indexOf(userMsg);
        const sequentialResponses: Message[] = [];
        
        for (let i = userIndex + 1; i < messages.length; i++) {
          const msg = messages[i];
          if (msg.role === 'user') break;
          if (msg.role === 'assistant' && !processedAssistantIds.has(msg.id)) {
            sequentialResponses.push(msg);
            processedAssistantIds.add(msg.id);
          }
        }
        
        groups.push({ userMessage: userMsg, responses: sequentialResponses });
      }
    });

    return groups;
  };

  const messageGroups = groupedMessages();

  // Calculate actual token usage from messages
  const tokenUsage = useMemo(() => {
    const byModelMap: Record<string, number> = {};
    let total = 0;
    
    messages.forEach(msg => {
      if (msg.role === 'assistant' && msg.model) {
        // Use actual tokens_used if available, otherwise estimate
        const tokens = msg.tokens_used || Math.ceil(msg.content.length / 4);
        byModelMap[msg.model] = (byModelMap[msg.model] || 0) + tokens;
        total += tokens;
      }
    });
    
    return {
      total,
      byModel: Object.entries(byModelMap).map(([model, tokens]) => ({ model, tokens })),
    };
  }, [messages]);

  // UI Guard: If chat fails to load, show error state
  if (chatLoadError) {
    return (
      <div className="h-full flex items-center justify-center bg-background">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">Failed to load chat</p>
          <Button onClick={() => navigate('/')}>Go Home</Button>
        </div>
      </div>
    );
  }

  return (
    <DropZone onFilesDropped={handleFilesDropped} className="flex flex-col h-full">
      <div className="flex flex-col h-full bg-background">
        {/* Header */}
        <header className="sticky top-0 z-50 glass-header">
          <div className="flex items-center justify-between px-4 lg:px-6 py-3">
            <div className="flex items-center gap-3">
              <SidebarTrigger className="h-9 w-9" />
              <div className="flex items-center gap-3">
                <div className="flex items-center justify-center w-9 h-9 rounded-xl glass-glossy-sm">
                  <Sparkles className="w-4 h-4 text-primary" />
                </div>
                
                {/* Chat Title with Dropdown */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="flex items-center gap-2 hover:bg-muted/50 px-2 py-1 rounded-lg transition-colors max-w-[200px]">
                      <span className="font-semibold truncate">{chatTitle}</span>
                      <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-48">
                    <DropdownMenuItem onClick={() => setRenameDialogOpen(true)}>
                      <Pencil className="h-4 w-4 mr-2" />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setMoveDialogOpen(true)}>
                      <FolderInput className="h-4 w-4 mr-2" />
                      Move to Folder
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setDeleteDialogOpen(true)}
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                {chatDocs.length > 0 && (
                  <div className="flex items-center gap-1 px-2 py-1 glass-glossy-sm rounded-lg text-xs text-muted-foreground">
                    <FileText className="w-3 h-3" />
                    <span>{chatDocs.length} doc{chatDocs.length > 1 ? 's' : ''}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <AIProcessingIndicator isExtractingMemory={isExtractingMemory} />
              <TokenUsageMeter 
                totalTokens={tokenUsage.total} 
                byModel={tokenUsage.byModel}
              />
              <UserMenu />
            </div>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          <div className="max-w-4xl mx-auto py-6 px-4">
            {/* Folder Memory Panel */}
            {folderId && memories.length > 0 && (
              <div className="mb-4">
                <FolderMemoryPanel folderId={folderId} usedMemoryIds={usedFolderMemoryIds} />
              </div>
            )}

            {/* Chat Documents List */}
            {chatDocs.length > 0 && (
              <div className="mb-6">
                <TooltipProvider>
                  <ChatDocumentsList
                    documents={chatDocs}
                    onDocumentDeleted={(id) => setChatDocs(prev => prev.filter(d => d.id !== id))}
                    onDocumentPromoted={(id) => toast.info('Document available in folder knowledge pool')}
                  />
                </TooltipProvider>
              </div>
            )}

            {messages.length === 0 && !isLoading && (
              <EmptyState onPromptSelect={(prompt) => setSuggestedPrompt(prompt)} />
            )}

            {/* Render message groups */}
            <div className="space-y-6">
              {messageGroups.map((group, groupIndex) => (
                <div key={groupIndex} className="space-y-4">
                  {/* User Message */}
                  {group.userMessage && (
                    <ChatMessage
                      id={group.userMessage.id}
                      role={group.userMessage.role}
                      content={group.userMessage.content}
                      model={group.userMessage.model}
                      createdAt={group.userMessage.created_at}
                      currentModel={selectedModels[0] || DEFAULT_MODEL}
                    />
                  )}

                  {/* Assistant Responses */}
                  {group.responses.length > 1 ? (
                    // Split view for multiple responses
                    <SplitResponse
                      responses={group.responses.map(r => ({
                        id: r.id,
                        model: r.model || '',
                        content: r.content,
                        isStreaming: streamingMessageIds.has(r.id),
                      }))}
                      onRegenerate={handleRegenerate}
                      createdAt={group.responses[0]?.created_at || new Date().toISOString()}
                    />
                  ) : (
                    // Single response - use standard message component
                    group.responses.map((message) => (
                      <ChatMessage
                        key={message.id}
                        id={message.id}
                        role={message.role}
                        content={message.content}
                        model={message.model}
                        createdAt={message.created_at}
                        isStreaming={streamingMessageIds.has(message.id)}
                        onRegenerate={handleRegenerate}
                        onPin={handleOpenPinDialog}
                        currentModel={selectedModels[0] || DEFAULT_MODEL}
                      />
                    ))
                  )}
                </div>
              ))}
            </div>

            {isLoading && messages[messages.length - 1]?.role === 'user' && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.15 }}
                className="flex gap-4 p-4 mt-4"
              >
                <Skeleton className="h-10 w-10 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              </motion.div>
            )}


            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Document Processing Progress */}
        <DocumentProcessingProgress documents={chatDocs} />

        {/* Input */}
        <ChatInput
          onSend={handleSend}
          onStop={stopStreaming}
          isLoading={isLoading}
          isStreaming={isStreaming}
          selectedModels={selectedModels}
          onModelsChange={(models) => {
            // Guard: never allow empty models
            const validModels = models.length > 0 ? models : [DEFAULT_MODEL];
            setSelectedModels(validModels);
            persistModels(validModels);
          }}
          isUploading={isUploading}
          suggestedPrompt={suggestedPrompt}
          onSuggestedPromptUsed={() => setSuggestedPrompt(null)}
        />
      </div>

      {/* Pin Message Dialog */}
      <PinMessageDialog
        open={pinDialogOpen}
        onOpenChange={setPinDialogOpen}
        content={pinContent.content}
        model={pinContent.model}
        onPin={handlePinMessage}
      />

      {/* Move to Folder Dialog */}
      <MoveToFolderDialog
        open={moveDialogOpen}
        onOpenChange={setMoveDialogOpen}
        chatId={chatId!}
        currentFolderId={currentFolderId}
        onMoved={handleMoved}
      />

      {/* Rename Dialog */}
      <Dialog open={renameDialogOpen} onOpenChange={setRenameDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename Chat</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <Input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Chat title"
              onKeyDown={(e) => e.key === 'Enter' && handleRenameChat()}
              autoFocus
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setRenameDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleRenameChat} disabled={!newTitle.trim()}>
                Rename
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title="Delete Chat"
        description="Are you sure you want to delete this chat? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleDeleteChat}
        variant="destructive"
      />
    </DropZone>
  );
};