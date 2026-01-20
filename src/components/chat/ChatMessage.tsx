import { useState, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { User, Bot, RefreshCw, Copy, Check, Pin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getModelById } from '@/lib/models';
import { ModelSelector } from '@/components/ModelSelector';
import { MessageExport } from './MessageExport';
import { MarkdownRenderer } from './MarkdownRenderer';
import { format } from 'date-fns';

interface ChatMessageProps {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
  createdAt: string;
  isStreaming?: boolean;
  onRegenerate?: (messageId: string, model: string) => void;
  onPin?: (content: string, model?: string) => void;
  currentModel: string;
  isRegenerating?: boolean;
}

// Memoize to prevent unnecessary re-renders during streaming
export const ChatMessage = memo(({
  id,
  role,
  content,
  model,
  createdAt,
  isStreaming,
  onRegenerate,
  onPin,
  currentModel,
  isRegenerating,
}: ChatMessageProps) => {
  const [copied, setCopied] = useState(false);
  const [regenerateModel, setRegenerateModel] = useState(model || currentModel);
  const [showModelSelect, setShowModelSelect] = useState(false);

  const modelInfo = model ? getModelById(model) : null;

  const copyToClipboard = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRegenerate = () => {
    if (onRegenerate) {
      onRegenerate(id, regenerateModel);
      setShowModelSelect(false);
    }
  };

  // Skip animation during regeneration to prevent stacking
  const shouldAnimate = !isRegenerating;

  return (
    <motion.div
      initial={shouldAnimate ? { opacity: 0, y: 10 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      layout={false}
      className={cn(
        'group flex gap-4',
        role === 'user' ? 'justify-end' : 'justify-start'
      )}
    >
      {role !== 'user' && (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl glass-glossy-sm">
          <Bot className="h-5 w-5 text-primary" />
        </div>
      )}

      <div
        className={cn(
          'flex flex-col max-w-[85%] lg:max-w-[75%]',
          role === 'user' ? 'items-end' : 'items-start'
        )}
      >
        {/* Header */}
        <div className="flex items-center gap-2 mb-1.5 text-xs text-muted-foreground">
          <span className="font-medium">
            {role === 'user' ? 'You' : (modelInfo?.name || 'AI')}
          </span>
          <span>{format(new Date(createdAt), 'h:mm a')}</span>
        </div>

        {/* Message Bubble */}
        <div
          className={cn(
            'rounded-2xl px-4 py-3',
            role === 'user'
              ? 'message-user'
              : 'glass-glossy-sm text-foreground rounded-bl-md'
          )}
        >
        {role === 'assistant' ? (
            <div className="text-sm leading-relaxed">
              <MarkdownRenderer content={content} />
              <AnimatePresence>
                {isStreaming && content.length > 0 && (
                  <motion.span
                    key={`cursor-${id}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="inline-block w-1.5 h-4 bg-primary ml-0.5 rounded-sm"
                    style={{ animation: 'pulse 1s ease-in-out infinite' }}
                  />
                )}
              </AnimatePresence>
            </div>
          ) : (
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
              {content}
            </p>
          )}
        </div>

        {/* Actions */}
        {role === 'assistant' && !isStreaming && content && (
          <div className="flex items-center gap-1 mt-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="sm"
              onClick={copyToClipboard}
              className="h-7 px-2 text-xs rounded-lg"
            >
              {copied ? (
                <Check className="h-3 w-3 mr-1" />
              ) : (
                <Copy className="h-3 w-3 mr-1" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </Button>

            {onRegenerate && (
              <div className="flex items-center gap-1">
                {showModelSelect ? (
                  <div className="flex items-center gap-1 animate-fade-in">
                    <ModelSelector
                      value={regenerateModel}
                      onChange={setRegenerateModel}
                      className="h-7 w-44 text-xs"
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleRegenerate}
                      className="h-7 px-2 text-xs rounded-lg"
                    >
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Go
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowModelSelect(false)}
                      className="h-7 px-2 text-xs rounded-lg"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowModelSelect(true)}
                    className="h-7 px-2 text-xs rounded-lg"
                  >
                    <RefreshCw className="h-3 w-3 mr-1" />
                    Retry
                  </Button>
                )}
              </div>
            )}

            <MessageExport
              role={role}
              content={content}
              model={model}
              createdAt={createdAt}
            />

            {onPin && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onPin(content, model)}
                className="h-7 px-2 text-xs rounded-lg"
                title="Pin to folder memory"
              >
                <Pin className="h-3 w-3 mr-1" />
                Pin
              </Button>
            )}
          </div>
        )}
      </div>

      {role === 'user' && (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl message-user">
          <User className="h-5 w-5" />
        </div>
      )}
    </motion.div>
  );
}, (prevProps, nextProps) => {
  // Custom comparison to prevent unnecessary re-renders
  return (
    prevProps.id === nextProps.id &&
    prevProps.content === nextProps.content &&
    prevProps.isStreaming === nextProps.isStreaming &&
    prevProps.isRegenerating === nextProps.isRegenerating
  );
});