import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Brain,
  Search,
  Trash2,
  Edit2,
  Check,
  X,
  ChevronDown,
  ChevronRight,
  Pin,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ScrollArea } from '@/components/ui/scroll-area';
import { FolderMemory, useFolderMemory, MemoryCategory } from '@/hooks/useFolderMemory';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

interface FolderMemoryPanelProps {
  folderId: string | undefined;
  className?: string;
}

const CATEGORY_COLORS: Record<MemoryCategory, string> = {
  general: 'bg-muted text-muted-foreground',
  feature: 'bg-blue-500/20 text-blue-600 dark:text-blue-400',
  patent: 'bg-purple-500/20 text-purple-600 dark:text-purple-400',
  research: 'bg-green-500/20 text-green-600 dark:text-green-400',
  decision: 'bg-amber-500/20 text-amber-600 dark:text-amber-400',
  idea: 'bg-pink-500/20 text-pink-600 dark:text-pink-400',
  todo: 'bg-red-500/20 text-red-600 dark:text-red-400',
  reference: 'bg-cyan-500/20 text-cyan-600 dark:text-cyan-400',
};

export function FolderMemoryPanel({ folderId, className }: FolderMemoryPanelProps) {
  const { memories, isLoading, deleteMemory, updateMemory } = useFolderMemory(folderId);
  const [searchQuery, setSearchQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const filteredMemories = searchQuery.trim()
    ? memories.filter(m =>
        m.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.content.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : memories;

  const handleStartEdit = (memory: FolderMemory) => {
    setEditingId(memory.id);
    setEditTitle(memory.title);
  };

  const handleSaveEdit = async (memoryId: string) => {
    await updateMemory(memoryId, { title: editTitle });
    setEditingId(null);
  };

  if (memories.length === 0 && !isLoading) {
    return null;
  }

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className={className}>
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-between glass-glossy-sm mb-2"
        >
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium">Folder Memory</span>
            <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">
              {memories.length}
            </Badge>
          </div>
          {isOpen ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
        </Button>
      </CollapsibleTrigger>

      <CollapsibleContent>
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="glass-glossy rounded-xl p-3 space-y-3"
        >
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search memories..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-8 text-sm"
            />
          </div>

          {/* Memory List */}
          <ScrollArea className="max-h-64">
            <div className="space-y-2">
              <AnimatePresence mode="popLayout">
                {filteredMemories.map((memory) => (
                  <motion.div
                    key={memory.id}
                    layout
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="group p-2.5 rounded-lg bg-background/50 hover:bg-background/80 transition-colors"
                  >
                    <div className="flex items-start gap-2">
                      <Pin className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                      
                      <div className="flex-1 min-w-0">
                        {editingId === memory.id ? (
                          <div className="flex items-center gap-1">
                            <Input
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="h-6 text-xs"
                              autoFocus
                            />
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6"
                              onClick={() => handleSaveEdit(memory.id)}
                            >
                              <Check className="h-3 w-3" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6"
                              onClick={() => setEditingId(null)}
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        ) : (
                          <p className="text-sm font-medium truncate">
                            {memory.title}
                          </p>
                        )}
                        
                        <div className="flex items-center gap-2 mt-1">
                          <Badge 
                            variant="secondary" 
                            className={cn(
                              "text-[10px] h-4 px-1.5",
                              CATEGORY_COLORS[memory.category as MemoryCategory]
                            )}
                          >
                            {memory.category}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground">
                            {format(new Date(memory.created_at), 'MMM d')}
                          </span>
                          {memory.model && (
                            <span className="text-[10px] text-muted-foreground">
                              via {memory.model}
                            </span>
                          )}
                        </div>
                        
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                          {memory.content}
                        </p>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          onClick={() => handleStartEdit(memory)}
                        >
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 text-destructive hover:text-destructive"
                          onClick={() => deleteMemory(memory.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {filteredMemories.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-4">
                  {searchQuery ? 'No matching memories' : 'No memories yet'}
                </p>
              )}
            </div>
          </ScrollArea>
        </motion.div>
      </CollapsibleContent>
    </Collapsible>
  );
}
