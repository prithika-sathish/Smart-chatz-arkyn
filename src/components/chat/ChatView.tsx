import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Download, FileText, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { ChatDocumentsList } from './ChatDocumentsList';
import { DropZone } from '@/components/DropZone';
import { useChat } from '@/hooks/useChat';
import { Skeleton } from '@/components/ui/skeleton';
import { UserMenu } from '@/components/UserMenu';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { DEFAULT_MODEL } from '@/lib/models';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TooltipProvider } from '@/components/ui/tooltip';

interface ChatDocument {
  id: string;
  name: string;
  status: string;
}

export const ChatView = () => {
  const { folderId, chatId } = useParams<{ folderId: string; chatId: string }>();
  const navigate = useNavigate();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [chatDocs, setChatDocs] = useState<ChatDocument[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const { user } = useAuth();

  const {
    messages,
    isLoading,
    isStreaming,
    loadMessages,
    sendMessage,
    regenerate,
    stopStreaming,
  } = useChat(chatId!, folderId!);

  // Load chat-specific documents
  const loadChatDocuments = useCallback(async () => {
    if (!chatId || !user) return;
    const { data } = await supabase
      .from('chat_documents')
      .select('id, name, status')
      .eq('chat_id', chatId)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (data) setChatDocs(data);
  }, [chatId, user]);

  useEffect(() => {
    if (chatId) {
      loadMessages();
      loadChatDocuments();
    }
  }, [chatId, loadMessages, loadChatDocuments]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const uploadChatDocument = async (file: File) => {
    if (!user || !chatId) return;
    
    const filePath = `${user.id}/${chatId}/${Date.now()}-${file.name}`;
    
    // Upload to storage
    const { error: uploadError } = await supabase.storage
      .from('chat-documents')
      .upload(filePath, file);

    if (uploadError) {
      console.error('Upload error:', uploadError);
      toast.error('Failed to upload file');
      return;
    }

    // Create document record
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

    // Update local state immediately (optimistic)
    setChatDocs(prev => [{ id: doc.id, name: doc.name, status: 'processing' }, ...prev]);

    // Process document
    try {
      await supabase.functions.invoke('process-chat-document', {
        body: { documentId: doc.id },
      });
      // Update status
      setChatDocs(prev => prev.map(d => d.id === doc.id ? { ...d, status: 'completed' } : d));
      toast.success(`${file.name} processed`);
    } catch (e) {
      console.error('Process error:', e);
      setChatDocs(prev => prev.map(d => d.id === doc.id ? { ...d, status: 'failed' } : d));
    }
  };

  const handleFilesDropped = async (files: File[]) => {
    setIsUploading(true);
    for (const file of files) {
      await uploadChatDocument(file);
    }
    setIsUploading(false);
  };

  const handleSend = async (content: string, selectedModel: string, files?: File[]) => {
    // Upload any attached files first
    if (files && files.length > 0) {
      setIsUploading(true);
      for (const file of files) {
        await uploadChatDocument(file);
      }
      setIsUploading(false);
    }
    
    // Send message
    if (content) {
      sendMessage(content, selectedModel);
    }
  };

  const handleRegenerate = (messageId: string, newModel: string) => {
    regenerate(messageId, newModel);
  };

  const exportAsMarkdown = () => {
    const markdown = messages
      .map((m) => `## ${m.role === 'user' ? 'You' : 'Assistant'}\n\n${m.content}`)
      .join('\n\n---\n\n');

    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chat-export.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportAsPDF = async () => {
    const content = messages
      .map((m) => `${m.role === 'user' ? 'You' : 'Assistant'}:\n${m.content}`)
      .join('\n\n---\n\n');

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chat-export.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DropZone onFilesDropped={handleFilesDropped} className="flex flex-col h-full">
      <div className="flex flex-col h-full bg-background">
        {/* Header */}
        <header className="sticky top-0 z-50 glass border-b">
          <div className="flex items-center justify-between px-4 lg:px-6 py-3">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigate(`/folder/${folderId}`)}
                className="rounded-xl"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div className="flex items-center gap-3">
                <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-primary/10">
                  <Sparkles className="w-4 h-4 text-primary" />
                </div>
                <h1 className="font-semibold">Chat</h1>
                {chatDocs.length > 0 && (
                  <div className="flex items-center gap-1 px-2 py-1 bg-muted rounded-lg text-xs text-muted-foreground">
                    <FileText className="w-3 h-3" />
                    <span>{chatDocs.length} doc{chatDocs.length > 1 ? 's' : ''}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-9 px-3 rounded-xl">
                    <Download className="h-4 w-4 mr-2" />
                    Export
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="glass-strong">
                  <DropdownMenuItem onClick={exportAsMarkdown}>
                    <FileText className="h-4 w-4 mr-2" />
                    Export as Markdown
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={exportAsPDF}>
                    <FileText className="h-4 w-4 mr-2" />
                    Export as Text
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <UserMenu />
            </div>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          <div className="max-w-3xl mx-auto py-6 px-4">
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
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="flex flex-col items-center justify-center h-64 text-center"
              >
                <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/10 mb-4">
                  <Sparkles className="w-8 h-8 text-primary" />
                </div>
                <h2 className="text-xl font-semibold mb-2">Start a conversation</h2>
                <p className="text-muted-foreground max-w-sm">
                  Type a message below or drop files to add context.
                </p>
              </motion.div>
            )}

            <div className="space-y-4">
              {messages.map((message, index) => (
                <ChatMessage
                  key={message.id}
                  id={message.id}
                  role={message.role}
                  content={message.content}
                  model={message.model}
                  createdAt={message.created_at}
                  isStreaming={
                    isStreaming &&
                    index === messages.length - 1 &&
                    message.role === 'assistant'
                  }
                  onRegenerate={
                    message.role === 'assistant' ? handleRegenerate : undefined
                  }
                  currentModel={model}
                />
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

        {/* Input */}
        <ChatInput
          onSend={handleSend}
          onStop={stopStreaming}
          isLoading={isLoading}
          isStreaming={isStreaming}
          model={model}
          onModelChange={setModel}
          isUploading={isUploading}
        />
      </div>
    </DropZone>
  );
};
