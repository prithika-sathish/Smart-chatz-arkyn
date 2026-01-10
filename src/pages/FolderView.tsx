import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Plus, MessageSquare, ArrowLeft, Search, MoreVertical, Pencil, Trash2, Upload, FileText, X } from 'lucide-react';
import { useChats } from '@/hooks/useChats';
import { useDocuments } from '@/hooks/useDocuments';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ThemeToggle } from '@/components/ThemeToggle';
import { format } from 'date-fns';

export default function FolderView() {
  const { folderId } = useParams<{ folderId: string }>();
  const navigate = useNavigate();
  const { chats, loading, loadChats, createChat, updateChat, deleteChat, searchChats } = useChats(folderId!);
  const { documents, uploading, loadDocuments, uploadDocument, deleteDocument } = useDocuments(folderId!);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingChat, setEditingChat] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => { loadChats(); loadDocuments(); }, [loadChats, loadDocuments]);

  const handleNewChat = async () => {
    const chat = await createChat();
    if (chat) navigate(`/folder/${folderId}/chat/${chat.id}`);
  };

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
    searchChats(e.target.value);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await uploadDocument(file);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container mx-auto flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={() => navigate('/')}><ArrowLeft className="h-4 w-4" /></Button>
            <h1 className="text-xl font-bold">Folder</h1>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Chats</h2>
            <Button onClick={handleNewChat}><Plus className="h-4 w-4 mr-2" /> New Chat</Button>
          </div>
          
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search chats..." value={searchQuery} onChange={handleSearch} className="pl-10" />
          </div>

          {chats.length === 0 ? (
            <div className="text-center py-12">
              <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">No chats yet. Create one to start chatting!</p>
            </div>
          ) : (
            <div className="space-y-2">
              {chats.map((chat) => (
                <Card key={chat.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/folder/${folderId}/chat/${chat.id}`)}>
                  <CardHeader className="flex flex-row items-center justify-between py-3">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="h-4 w-4" />
                      <span className="font-medium">{chat.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">{format(new Date(chat.updated_at), 'MMM d')}</span>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                          <Button variant="ghost" size="icon" className="h-8 w-8"><MoreVertical className="h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setEditingChat({ id: chat.id, title: chat.title }); }}>
                            <Pencil className="h-4 w-4 mr-2" /> Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-destructive" onClick={(e) => { e.stopPropagation(); deleteChat(chat.id); }}>
                            <Trash2 className="h-4 w-4 mr-2" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </CardHeader>
                </Card>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Documents</h2>
            <label>
              <input type="file" className="hidden" accept=".pdf,.docx,.txt" onChange={handleFileUpload} disabled={uploading} />
              <Button asChild disabled={uploading}><span><Upload className="h-4 w-4 mr-2" /> {uploading ? 'Uploading...' : 'Upload'}</span></Button>
            </label>
          </div>

          {documents.length === 0 ? (
            <Card><CardContent className="py-8 text-center text-muted-foreground">No documents. Upload files to use as context.</CardContent></Card>
          ) : (
            <div className="space-y-2">
              {documents.map((doc) => (
                <Card key={doc.id}>
                  <CardContent className="flex items-center justify-between py-3">
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="h-4 w-4 shrink-0" />
                      <span className="truncate text-sm">{doc.name}</span>
                    </div>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => deleteDocument(doc.id)}>
                      <X className="h-4 w-4" />
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <Dialog open={!!editingChat} onOpenChange={() => setEditingChat(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Rename Chat</DialogTitle></DialogHeader>
            <Input value={editingChat?.title || ''} onChange={(e) => setEditingChat(prev => prev ? { ...prev, title: e.target.value } : null)} />
            <Button onClick={() => { if (editingChat) { updateChat(editingChat.id, editingChat.title); setEditingChat(null); } }}>Save</Button>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
