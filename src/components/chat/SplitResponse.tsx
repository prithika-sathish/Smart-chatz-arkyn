import { motion, AnimatePresence } from 'framer-motion';
import { Bot, Copy, Check, RefreshCw, Link2, Unlink2, Maximize2, Minimize2 } from 'lucide-react';
import { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { getModelById } from '@/lib/models';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { MessageExport } from './MessageExport';
import { MarkdownRenderer } from './MarkdownRenderer';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface ResponsePane {
  id: string;
  model: string;
  content: string;
  isStreaming?: boolean;
}

interface SplitResponseProps {
  responses: ResponsePane[];
  onRegenerate?: (messageId: string, model: string) => void;
  createdAt: string;
}

export const SplitResponse = ({
  responses,
  onRegenerate,
  createdAt,
}: SplitResponseProps) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [syncScroll, setSyncScroll] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const scrollRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollLockRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const unlockTimeoutRef = useRef<number | null>(null);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
      if (unlockTimeoutRef.current) clearTimeout(unlockTimeoutRef.current);
    };
  }, []);

  const copyToClipboard = async (id: string, content: string) => {
    await navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Robust scroll sync using requestAnimationFrame to prevent feedback loops
  const handleScroll = useCallback((sourceIndex: number) => {
    // If sync is off or we're currently syncing, ignore
    if (!syncScroll || scrollLockRef.current) return;
    
    // Cancel any pending animation frame
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
    }
    
    rafIdRef.current = requestAnimationFrame(() => {
      const source = scrollRefs.current[sourceIndex];
      if (!source) return;
      
      const maxScroll = source.scrollHeight - source.clientHeight;
      if (maxScroll <= 0) return;
      
      const percentage = source.scrollTop / maxScroll;
      
      // Lock to prevent feedback loop
      scrollLockRef.current = true;
      
      // Clear existing unlock timeout
      if (unlockTimeoutRef.current) {
        clearTimeout(unlockTimeoutRef.current);
      }
      
      // Apply scroll to other panes
      scrollRefs.current.forEach((target, i) => {
        if (i !== sourceIndex && target) {
          const targetMaxScroll = target.scrollHeight - target.clientHeight;
          if (targetMaxScroll > 0) {
            target.scrollTop = Math.round(percentage * targetMaxScroll);
          }
        }
      });
      
      // Unlock after 300ms - long enough for all scroll events to settle
      unlockTimeoutRef.current = window.setTimeout(() => {
        scrollLockRef.current = false;
      }, 300);
    });
  }, [syncScroll]);

  const toggleExpand = (id: string) => {
    setExpandedId(prev => prev === id ? null : id);
  };

  if (responses.length === 1) {
    return null;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="w-full"
    >
      {/* Sync Toggle Header */}
      <div className="flex items-center justify-end gap-2 mb-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSyncScroll(!syncScroll)}
              className={cn(
                "h-7 px-2 text-xs gap-1.5 rounded-lg transition-all",
                syncScroll 
                  ? "text-primary bg-primary/10 hover:bg-primary/20" 
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {syncScroll ? (
                <Link2 className="h-3.5 w-3.5" />
              ) : (
                <Unlink2 className="h-3.5 w-3.5" />
              )}
              {syncScroll ? 'Synced' : 'Independent'}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left">
            <p>{syncScroll ? 'Click to scroll independently' : 'Click to sync scrolling'}</p>
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Split View Container */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {responses.map((response, index) => {
          const modelInfo = getModelById(response.model);
          const isCopied = copiedId === response.id;
          const isExpanded = expandedId === response.id;

          return (
            <motion.div
              key={response.id}
              initial={{ opacity: 0, x: index === 0 ? -10 : 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2, delay: index * 0.05 }}
              layout
              className={cn(
                'flex flex-col rounded-2xl overflow-hidden',
                'glass-glossy',
                'border border-transparent hover:border-primary/20 transition-colors duration-300'
              )}
            >
              {/* Model Header */}
              <div className="flex items-center justify-between px-3 py-2 border-b border-border/30 bg-background/30">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg glass-glossy-sm">
                    <Bot className="h-3.5 w-3.5 text-primary" />
                  </div>
                  {modelInfo && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium">
                      {modelInfo.name}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-muted-foreground mr-1">
                    {format(new Date(createdAt), 'h:mm a')}
                  </span>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleExpand(response.id)}
                        className="h-6 w-6 p-0 rounded-md hover:bg-muted/50 transition-opacity"
                      >
                        {isExpanded ? (
                          <Minimize2 className="h-3 w-3" />
                        ) : (
                          <Maximize2 className="h-3 w-3" />
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>{isExpanded ? 'Collapse' : 'Expand'}</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>

              {/* Content */}
              <AnimatePresence mode="wait">
                <motion.div
                  ref={(el) => { scrollRefs.current[index] = el; }}
                  onScroll={() => handleScroll(index)}
                  initial={false}
                  animate={{ 
                    maxHeight: isExpanded ? '80vh' : 400,
                  }}
                  transition={{ duration: 0.3, ease: 'easeInOut' }}
                  className={cn(
                    "flex-1 p-3 overflow-y-auto scrollbar-thin",
                    "scroll-smooth"
                  )}
                  style={{ minHeight: 200 }}
                >
                  <div className="text-sm leading-relaxed">
                    <MarkdownRenderer content={response.content} />
                    {response.isStreaming && (
                      <span className="inline-block w-1.5 h-4 bg-primary animate-typing ml-0.5 rounded-sm" />
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>

              {/* Actions - Always visible, fixed at bottom */}
              {!response.isStreaming && (
                <div className="flex items-center gap-1.5 px-3 py-2 border-t border-border/30 bg-background/40">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyToClipboard(response.id, response.content)}
                    className="h-7 px-2.5 text-xs rounded-md hover:bg-muted/50"
                  >
                    {isCopied ? (
                      <Check className="h-3 w-3 mr-1.5" />
                    ) : (
                      <Copy className="h-3 w-3 mr-1.5" />
                    )}
                    {isCopied ? 'Copied' : 'Copy'}
                  </Button>

                  {onRegenerate && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onRegenerate(response.id, response.model)}
                      className="h-7 px-2.5 text-xs rounded-md hover:bg-muted/50"
                    >
                      <RefreshCw className="h-3 w-3 mr-1.5" />
                      Retry
                    </Button>
                  )}

                  <MessageExport
                    role="assistant"
                    content={response.content}
                    model={response.model}
                    createdAt={createdAt}
                    className="h-7 px-2.5 text-xs"
                  />
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
};