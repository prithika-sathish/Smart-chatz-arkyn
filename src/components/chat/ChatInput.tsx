import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Send, Square, Sparkles, Paperclip, X, FileText, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { MultiModelSelector } from './MultiModelSelector';

interface ChatInputProps {
  onSend: (content: string, models: string[], files?: File[]) => void;
  onStop?: () => void;
  isLoading: boolean;
  isStreaming: boolean;
  selectedModels: string[];
  onModelsChange: (models: string[]) => void;
  isUploading?: boolean;
  suggestedPrompt?: string | null;
  onSuggestedPromptUsed?: () => void;
  centered?: boolean;
}

export const ChatInput = ({
  onSend,
  onStop,
  isLoading,
  isStreaming,
  selectedModels,
  onModelsChange,
  isUploading = false,
  suggestedPrompt,
  onSuggestedPromptUsed,
  centered = false,
}: ChatInputProps) => {
  const [content, setContent] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Handle suggested prompt from empty state
  useEffect(() => {
    if (suggestedPrompt) {
      setContent(suggestedPrompt);
      onSuggestedPromptUsed?.();
      textareaRef.current?.focus();
    }
  }, [suggestedPrompt, onSuggestedPromptUsed]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [content]);

  const handleSubmit = () => {
    if ((!content.trim() && attachedFiles.length === 0) || isLoading || selectedModels.length === 0) return;
    onSend(content.trim(), selectedModels, attachedFiles.length > 0 ? attachedFiles : undefined);
    setContent('');
    setAttachedFiles([]);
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

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      setAttachedFiles(prev => [...prev, ...files]);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeFile = (index: number) => {
    setAttachedFiles(prev => prev.filter((_, i) => i !== index));
  };

  return (
    <div className={centered ? "w-full" : "glass-input-area p-4"}>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className={centered ? "w-full" : "mx-auto max-w-4xl"}
      >
        {/* Floating Input Card */}
        <div className="glass-glossy rounded-2xl p-3 shadow-lg">
          {/* Model Selector */}
          <div className="flex items-center gap-2 mb-3 pb-3 border-b border-border/30">
            <Sparkles className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-xs text-muted-foreground shrink-0">Models:</span>
            <MultiModelSelector
              selectedModels={selectedModels}
              onChange={onModelsChange}
              maxModels={2}
              className="flex-1"
            />
          </div>

          {/* Attached Files */}
          {attachedFiles.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3 pb-3 border-b border-border/30">
              {attachedFiles.map((file, index) => (
                <div
                  key={`${file.name}-${index}`}
                  className="flex items-center gap-1.5 px-2 py-1 glass-glossy-sm rounded-lg text-sm"
                >
                  {isUploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                  )}
                  <span className="max-w-[120px] truncate">{file.name}</span>
                  {!isUploading && (
                    <button
                      type="button"
                      onClick={() => removeFile(index)}
                      className="p-0.5 hover:bg-background rounded transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Input Area */}
          <div className="relative flex items-end gap-2">
            {/* Attachment Button */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading || isUploading}
              className="h-10 w-10 shrink-0 rounded-xl"
            >
              <Paperclip className="h-4 w-4" />
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt"
              onChange={handleFileSelect}
              className="hidden"
            />

            <Textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handleKeyDown}
              inputMode="text"
              enterKeyHint="send"
              placeholder={selectedModels.length === 0 
                ? "Select at least one model..." 
                : selectedModels.length > 1 
                  ? `Compare responses from ${selectedModels.length} models...`
                  : "Type a message..."
              }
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
                  disabled={(!content.trim() && attachedFiles.length === 0) || isLoading || isUploading || selectedModels.length === 0}
                  size="icon"
                  className="h-10 w-10 rounded-xl transition-all duration-150 hover:scale-105"
                >
                  {isUploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Helper Text */}
        <p className="text-xs text-center text-muted-foreground mt-3">
          {selectedModels.length > 1 ? (
            <span className="text-primary">Side-by-side mode enabled</span>
          ) : (
            <>Press <kbd className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono">Enter</kbd> to send</>
          )}
        </p>
      </motion.div>
    </div>
  );
};