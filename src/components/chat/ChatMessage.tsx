import { useState } from 'react';
import { User, Bot, RefreshCw, Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getModelById } from '@/lib/models';
import { ModelSelector } from '@/components/ModelSelector';
import { format } from 'date-fns';

interface ChatMessageProps {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
  createdAt: string;
  isStreaming?: boolean;
  onRegenerate?: (messageId: string, model: string) => void;
  currentModel: string;
}

export const ChatMessage = ({
  id,
  role,
  content,
  model,
  createdAt,
  isStreaming,
  onRegenerate,
  currentModel,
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

  return (
    <div
      className={cn(
        'group flex gap-4 p-4 rounded-lg transition-colors',
        role === 'user' ? 'bg-muted/50' : 'bg-background'
      )}
    >
      <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
          role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-secondary'
        )}
      >
        {role === 'user' ? (
          <User className="h-4 w-4" />
        ) : (
          <Bot className="h-4 w-4" />
        )}
      </div>

      <div className="flex-1 space-y-2 overflow-hidden">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="font-medium">
            {role === 'user' ? 'You' : 'Assistant'}
          </span>
          {modelInfo && (
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs">
              {modelInfo.icon} {modelInfo.name}
            </span>
          )}
          <span className="text-xs">
            {format(new Date(createdAt), 'h:mm a')}
          </span>
        </div>

        <div className="prose prose-sm dark:prose-invert max-w-none">
          <p className="whitespace-pre-wrap break-words">{content}</p>
          {isStreaming && (
            <span className="inline-block w-2 h-4 bg-primary animate-pulse ml-1" />
          )}
        </div>

        {role === 'assistant' && !isStreaming && (
          <div className="flex items-center gap-2 pt-2 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="sm"
              onClick={copyToClipboard}
              className="h-7 px-2"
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
                  <>
                    <ModelSelector
                      value={regenerateModel}
                      onChange={setRegenerateModel}
                      className="h-7 w-48"
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleRegenerate}
                      className="h-7 px-2"
                    >
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Go
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowModelSelect(false)}
                      className="h-7 px-2"
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowModelSelect(true)}
                    className="h-7 px-2"
                  >
                    <RefreshCw className="h-3 w-3 mr-1" />
                    Regenerate
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
