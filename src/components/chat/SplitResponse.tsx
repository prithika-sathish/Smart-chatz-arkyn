import { motion } from 'framer-motion';
import { Bot, Copy, Check, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { getModelById } from '@/lib/models';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { MessageExport } from './MessageExport';
import { MarkdownRenderer } from './MarkdownRenderer';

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

  const copyToClipboard = async (id: string, content: string) => {
    await navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (responses.length === 1) {
    // Single response - render normally (handled by ChatMessage)
    return null;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="w-full"
    >
      {/* Split View Container */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {responses.map((response, index) => {
          const modelInfo = getModelById(response.model);
          const isCopied = copiedId === response.id;

          return (
            <motion.div
              key={response.id}
              initial={{ opacity: 0, x: index === 0 ? -10 : 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2, delay: index * 0.05 }}
              className={cn(
                'group flex flex-col rounded-2xl overflow-hidden',
                'glass-glossy'
              )}
            >
              {/* Model Header */}
              <div className="flex items-center justify-between px-3 py-2 border-b border-border/30">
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
                <span className="text-[10px] text-muted-foreground">
                  {format(new Date(createdAt), 'h:mm a')}
                </span>
              </div>

              {/* Content */}
              <div className="flex-1 p-3 overflow-y-auto max-h-[400px] scrollbar-thin">
                <div className="text-sm leading-relaxed">
                  <MarkdownRenderer content={response.content} />
                  {response.isStreaming && (
                    <span className="inline-block w-1.5 h-4 bg-primary animate-typing ml-0.5 rounded-sm" />
                  )}
                </div>
              </div>

              {/* Actions */}
              {!response.isStreaming && (
                <div className="flex items-center gap-1 px-3 py-2 border-t border-border/20 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyToClipboard(response.id, response.content)}
                    className="h-6 px-2 text-[10px] rounded-md"
                  >
                    {isCopied ? (
                      <Check className="h-3 w-3 mr-1" />
                    ) : (
                      <Copy className="h-3 w-3 mr-1" />
                    )}
                    {isCopied ? 'Copied' : 'Copy'}
                  </Button>

                  {onRegenerate && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onRegenerate(response.id, response.model)}
                      className="h-6 px-2 text-[10px] rounded-md"
                    >
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Retry
                    </Button>
                  )}

                  <MessageExport
                    role="assistant"
                    content={response.content}
                    model={response.model}
                    createdAt={createdAt}
                    className="h-6 px-2 text-[10px]"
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