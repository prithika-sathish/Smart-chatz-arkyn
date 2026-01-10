import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Send, Square, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ModelSelector } from '@/components/ModelSelector';

interface ChatInputProps {
  onSend: (content: string, model: string) => void;
  onStop?: () => void;
  isLoading: boolean;
  isStreaming: boolean;
  model: string;
  onModelChange: (model: string) => void;
}

export const ChatInput = ({
  onSend,
  onStop,
  isLoading,
  isStreaming,
  model,
  onModelChange,
}: ChatInputProps) => {
  const [content, setContent] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [content]);

  const handleSubmit = () => {
    if (!content.trim() || isLoading) return;
    onSend(content.trim(), model);
    setContent('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="border-t bg-background/80 backdrop-blur-xl p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto max-w-3xl"
      >
        {/* Floating Input Card */}
        <div className="glass rounded-2xl p-3 shadow-lg">
          {/* Model Selector */}
          <div className="flex items-center gap-2 mb-3 pb-3 border-b border-border/50">
            <Sparkles className="h-4 w-4 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Model:</span>
            <ModelSelector
              value={model}
              onChange={onModelChange}
              className="h-8 w-52 text-xs border-0 bg-transparent"
            />
          </div>

          {/* Input Area */}
          <div className="relative flex items-end gap-2">
            <Textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type a message..."
              className="min-h-[52px] max-h-[200px] resize-none border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 text-base placeholder:text-muted-foreground/60"
              rows={1}
              disabled={isLoading}
            />
            
            <div className="shrink-0">
              {isStreaming ? (
                <Button
                  onClick={onStop}
                  size="icon"
                  variant="destructive"
                  className="h-10 w-10 rounded-xl animate-pulse-glow"
                >
                  <Square className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  onClick={handleSubmit}
                  disabled={!content.trim() || isLoading}
                  size="icon"
                  className="h-10 w-10 rounded-xl transition-all hover:scale-105"
                >
                  <Send className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Helper Text */}
        <p className="text-xs text-center text-muted-foreground mt-3">
          Press <kbd className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono">Enter</kbd> to send, <kbd className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono">Shift+Enter</kbd> for new line
        </p>
      </motion.div>
    </div>
  );
};
