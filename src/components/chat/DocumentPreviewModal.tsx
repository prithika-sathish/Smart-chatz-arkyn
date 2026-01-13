import { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FileText, Search, ChevronUp, ChevronDown, X, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';

interface DocumentChunk {
  id: string;
  content: string;
  chunk_index: number;
  page_number: number | null;
}

interface DocumentPreviewModalProps {
  documentId: string | null;
  documentName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const DocumentPreviewModal = ({
  documentId,
  documentName,
  open,
  onOpenChange,
}: DocumentPreviewModalProps) => {
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const matchRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Load document chunks when modal opens
  useEffect(() => {
    if (!documentId || !open) return;

    const loadChunks = async () => {
      setLoading(true);
      setSearchQuery('');
      setCurrentMatchIndex(0);

      const { data, error } = await supabase
        .from('chat_document_chunks')
        .select('id, content, chunk_index, page_number')
        .eq('chat_document_id', documentId)
        .order('chunk_index', { ascending: true });

      if (error) {
        console.error('Error loading document chunks:', error);
      } else {
        setChunks(data || []);
      }
      setLoading(false);
    };

    loadChunks();
  }, [documentId, open]);

  // Filter chunks by search query
  const filteredChunks = useMemo(() => {
    if (!searchQuery.trim()) return chunks;
    const query = searchQuery.toLowerCase();
    return chunks.filter(c => c.content.toLowerCase().includes(query));
  }, [chunks, searchQuery]);

  // Count total matches
  const matchCount = filteredChunks.length;

  // Navigate to next/prev match
  const goToMatch = (direction: 'next' | 'prev') => {
    if (matchCount === 0) return;
    
    let newIndex: number;
    if (direction === 'next') {
      newIndex = (currentMatchIndex + 1) % matchCount;
    } else {
      newIndex = currentMatchIndex === 0 ? matchCount - 1 : currentMatchIndex - 1;
    }
    
    setCurrentMatchIndex(newIndex);
    matchRefs.current[newIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Highlight matching text
  const highlightText = (text: string, query: string) => {
    if (!query.trim()) return text;
    
    const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
    
    return parts.map((part, i) =>
      part.toLowerCase() === query.toLowerCase() ? (
        <mark key={i} className="bg-primary/30 text-foreground px-0.5 rounded">
          {part}
        </mark>
      ) : (
        part
      )
    );
  };

  // Group chunks by page
  const chunksByPage = useMemo(() => {
    const grouped: Record<string, DocumentChunk[]> = {};
    
    (searchQuery ? filteredChunks : chunks).forEach(chunk => {
      const page = chunk.page_number?.toString() || 'unknown';
      if (!grouped[page]) grouped[page] = [];
      grouped[page].push(chunk);
    });
    
    return grouped;
  }, [chunks, filteredChunks, searchQuery]);

  const pageNumbers = Object.keys(chunksByPage).sort((a, b) => {
    if (a === 'unknown') return 1;
    if (b === 'unknown') return -1;
    return parseInt(a) - parseInt(b);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-0 gap-0">
        {/* Header */}
        <DialogHeader className="px-6 py-4 border-b border-border/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl glass-glossy-sm flex items-center justify-center">
              <FileText className="w-5 h-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <DialogTitle className="text-lg font-semibold truncate">
                {documentName}
              </DialogTitle>
              <p className="text-xs text-muted-foreground">
                {chunks.length} chunks • {pageNumbers.filter(p => p !== 'unknown').length} pages
              </p>
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative mt-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search in document..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentMatchIndex(0);
              }}
              className="pl-10 pr-32 h-10"
            />
            {searchQuery && (
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {matchCount > 0 ? (
                  <>
                    <span className="text-xs text-muted-foreground mr-1">
                      {currentMatchIndex + 1} of {matchCount}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => goToMatch('prev')}
                    >
                      <ChevronUp className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => goToMatch('next')}
                    >
                      <ChevronDown className="w-4 h-4" />
                    </Button>
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">No results</span>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentMatchIndex(0);
                  }}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            )}
          </div>
        </DialogHeader>

        {/* Content */}
        <ScrollArea className="flex-1 px-6 py-4">
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map(i => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ))}
            </div>
          ) : chunks.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <FileText className="w-12 h-12 mx-auto mb-4 opacity-30" />
              <p>No content available for this document</p>
            </div>
          ) : searchQuery && filteredChunks.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Search className="w-12 h-12 mx-auto mb-4 opacity-30" />
              <p>No matches found for "{searchQuery}"</p>
            </div>
          ) : (
            <div className="space-y-6">
              {pageNumbers.map(page => (
                <div key={page} className="space-y-3">
                  <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm py-2">
                    <Badge variant="secondary" className="text-xs">
                      {page === 'unknown' ? 'Page Unknown' : `Page ${page}`}
                    </Badge>
                  </div>
                  
                  {chunksByPage[page].map((chunk, idx) => {
                    const globalIdx = filteredChunks.indexOf(chunk);
                    const isCurrentMatch = searchQuery && globalIdx === currentMatchIndex;
                    
                    return (
                      <motion.div
                        key={chunk.id}
                        ref={(el) => {
                          if (globalIdx >= 0) {
                            matchRefs.current[globalIdx] = el;
                          }
                        }}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: idx * 0.02 }}
                        className={cn(
                          "p-4 rounded-lg border transition-colors",
                          isCurrentMatch
                            ? "border-primary bg-primary/5"
                            : "border-border/50 bg-muted/30"
                        )}
                      >
                        <p className="text-sm whitespace-pre-wrap leading-relaxed">
                          {searchQuery
                            ? highlightText(chunk.content, searchQuery)
                            : chunk.content}
                        </p>
                      </motion.div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};
