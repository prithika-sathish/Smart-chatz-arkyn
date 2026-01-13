import { useEffect, useState } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Plus,
  Folder,
  MessageSquare,
  ChevronRight,
  Settings,
  Sparkles,
  Home,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { useAllChats, FolderWithChats } from '@/hooks/useAllChats';
import { useFolders } from '@/hooks/useFolders';
import { useChats } from '@/hooks/useChats';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { NavLink } from '@/components/NavLink';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function ChatHistorySidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { folderId, chatId } = useParams();
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';
  
  const { foldersWithChats, loading, loadAll, searchQuery, setSearchQuery } = useAllChats();
  const { createFolder } = useFolders();
  const { createChat } = useChats(folderId || '');
  
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [newFolderDialogOpen, setNewFolderDialogOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Load data on mount
  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Auto-expand folder containing current chat
  useEffect(() => {
    if (folderId) {
      setExpandedFolders(prev => new Set([...prev, folderId]));
    }
  }, [folderId]);

  const toggleFolder = (id: string) => {
    setExpandedFolders(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    const folder = await createFolder(newFolderName);
    if (folder) {
      setNewFolderName('');
      setNewFolderDialogOpen(false);
      navigate(`/folder/${folder.id}`);
    }
  };

  const handleNewChat = async (targetFolderId: string) => {
    // Create chat in the target folder
    const { data, error } = await (await import('@/integrations/supabase/client')).supabase
      .from('chats')
      .insert({
        folder_id: targetFolderId,
        user_id: (await (await import('@/integrations/supabase/client')).supabase.auth.getUser()).data.user?.id,
        title: 'New Chat',
      })
      .select()
      .single();

    if (!error && data) {
      navigate(`/folder/${targetFolderId}/chat/${data.id}`);
    }
  };

  const isActive = (path: string) => location.pathname === path;
  const isChatActive = (id: string) => chatId === id;

  return (
    <Sidebar
      className={cn(
        "border-r border-border/50 transition-all duration-200",
        collapsed ? "w-14" : "w-64"
      )}
      collapsible="icon"
    >
      {/* Header - Fixed logo centering when collapsed */}
      <SidebarHeader className="p-3 border-b border-border/30">
        <div className={cn(
          "flex items-center",
          collapsed ? "justify-center" : "gap-2"
        )}>
          <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-primary/10 shrink-0">
            <Sparkles className="w-4 h-4 text-primary" />
          </div>
          {!collapsed && (
            <motion.span
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              className="font-semibold text-sm"
            >
              OnlyChatz
            </motion.span>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent className="flex-1 overflow-hidden">
        {/* Search */}
        {!collapsed && (
          <div className="p-3 border-b border-border/30">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search chats..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 bg-muted/50 border-border/50 rounded-lg text-sm"
              />
            </div>
          </div>
        )}

        {/* Quick Actions */}
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <NavLink
                    to="/"
                    end
                    className="flex items-center gap-2 hover:bg-muted/50 rounded-lg"
                    activeClassName="bg-muted text-primary font-medium"
                  >
                    <Plus className="h-4 w-4 shrink-0" />
                    {!collapsed && <span>New Chat</span>}
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <NavLink
                    to="/dashboard"
                    className="flex items-center gap-2 hover:bg-muted/50 rounded-lg"
                    activeClassName="bg-muted text-primary font-medium"
                  >
                    <Home className="h-4 w-4 shrink-0" />
                    {!collapsed && <span>Projects</span>}
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Folders with Chats */}
        <SidebarGroup className="flex-1 overflow-y-auto scrollbar-thin">
          {!collapsed && (
            <SidebarGroupLabel className="text-xs text-muted-foreground px-3 py-2">
              Folders
            </SidebarGroupLabel>
          )}
          <SidebarGroupContent>
            {loading ? (
              <div className="space-y-2 px-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-8 w-full rounded-lg" />
                ))}
              </div>
            ) : foldersWithChats.length === 0 ? (
              <div className="px-3 py-4 text-center">
                <p className="text-xs text-muted-foreground">No folders yet</p>
              </div>
            ) : (
              <SidebarMenu>
                {foldersWithChats.map((folder) => (
                  <FolderItem
                    key={folder.id}
                    folder={folder}
                    collapsed={collapsed}
                    expanded={expandedFolders.has(folder.id)}
                    onToggle={() => toggleFolder(folder.id)}
                    currentChatId={chatId}
                    currentFolderId={folderId}
                    onNewChat={() => handleNewChat(folder.id)}
                  />
                ))}
              </SidebarMenu>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* Footer */}
      <SidebarFooter className="p-3 border-t border-border/30">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <NavLink
                to="/settings"
                className="flex items-center gap-2 hover:bg-muted/50 rounded-lg"
                activeClassName="bg-muted text-primary font-medium"
              >
                <Settings className="h-4 w-4 shrink-0" />
                {!collapsed && <span>Settings</span>}
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      {/* New Folder Dialog */}
      <Dialog open={newFolderDialogOpen} onOpenChange={setNewFolderDialogOpen}>
        <DialogContent className="glass-strong">
          <DialogHeader>
            <DialogTitle>Create Folder</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <Input
              placeholder="Folder name"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateFolder()}
              className="h-11"
              autoFocus
            />
            <Button onClick={handleCreateFolder} className="w-full h-10">
              Create
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Sidebar>
  );
}

interface FolderItemProps {
  folder: FolderWithChats;
  collapsed: boolean;
  expanded: boolean;
  onToggle: () => void;
  currentChatId?: string;
  currentFolderId?: string;
  onNewChat: () => void;
}

function FolderItem({
  folder,
  collapsed,
  expanded,
  onToggle,
  currentChatId,
  currentFolderId,
  onNewChat,
}: FolderItemProps) {
  const navigate = useNavigate();
  const isCurrentFolder = currentFolderId === folder.id;

  if (collapsed) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          onClick={() => navigate(`/folder/${folder.id}`)}
          className={cn(
            "flex items-center justify-center",
            isCurrentFolder && "bg-muted text-primary"
          )}
        >
          <Folder className="h-4 w-4" />
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem>
      <Collapsible open={expanded} onOpenChange={onToggle}>
        <div
          className={cn(
            "flex items-center gap-1 px-2 py-2 rounded-lg group",
            "hover:bg-muted/50 transition-colors",
            isCurrentFolder && !currentChatId && "bg-muted text-primary"
          )}
        >
          {/* Chevron toggle - expands/collapses folder */}
          <CollapsibleTrigger asChild>
            <button
              className="p-1 hover:bg-muted rounded-md transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              <ChevronRight
                className={cn(
                  "h-3 w-3 shrink-0 text-muted-foreground transition-transform",
                  expanded && "rotate-90"
                )}
              />
            </button>
          </CollapsibleTrigger>
          
          {/* Folder name - navigates to folder view */}
          <button
            onClick={() => navigate(`/folder/${folder.id}`)}
            className="flex items-center gap-2 flex-1 min-w-0 text-left"
          >
            <Folder className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
            <span className="flex-1 truncate text-sm">{folder.name}</span>
          </button>
          
          {folder.chats.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {folder.chats.length}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={(e) => {
              e.stopPropagation();
              onNewChat();
            }}
          >
            <Plus className="h-3 w-3" />
          </Button>
        </div>
        <CollapsibleContent>
          <AnimatePresence>
            {expanded && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="ml-3 pl-3 border-l border-border/30 space-y-0.5 py-1"
              >
                {folder.chats.length === 0 ? (
                  <p className="text-xs text-muted-foreground px-3 py-2">
                    No chats yet
                  </p>
                ) : (
                  folder.chats.map((chat) => (
                    <button
                      key={chat.id}
                      onClick={() => navigate(`/folder/${folder.id}/chat/${chat.id}`)}
                      className={cn(
                        "flex items-center gap-2 w-full px-3 py-1.5 rounded-md text-left",
                        "hover:bg-muted/50 transition-colors text-sm",
                        currentChatId === chat.id && "bg-primary/10 text-primary font-medium"
                      )}
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate flex-1">{chat.title}</span>
                    </button>
                  ))
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </CollapsibleContent>
      </Collapsible>
    </SidebarMenuItem>
  );
}