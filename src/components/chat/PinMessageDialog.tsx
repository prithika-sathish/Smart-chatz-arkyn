import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Pin, Loader2 } from 'lucide-react';
import { MemoryCategory } from '@/hooks/useFolderMemory';

interface PinMessageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  content: string;
  model?: string;
  onPin: (category: MemoryCategory, title: string, content: string) => Promise<void>;
}

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  general: 'General',
  feature: 'Feature / Spec',
  patent: 'Patent / IP',
  research: 'Research',
  decision: 'Decision',
  idea: 'Idea',
  todo: 'To-Do',
  reference: 'Reference',
};

export function PinMessageDialog({
  open,
  onOpenChange,
  content,
  model,
  onPin,
}: PinMessageDialogProps) {
  const [category, setCategory] = useState<MemoryCategory>('general');
  const [title, setTitle] = useState('');
  const [editedContent, setEditedContent] = useState(content);
  const [isPinning, setIsPinning] = useState(false);

  // Reset form when opened
  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen) {
      setEditedContent(content);
      setTitle(content.substring(0, 60).replace(/\n/g, ' ').trim());
      setCategory('general');
    }
    onOpenChange(newOpen);
  };

  const handlePin = async () => {
    setIsPinning(true);
    try {
      await onPin(category, title, editedContent);
      onOpenChange(false);
    } finally {
      setIsPinning(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pin className="h-4 w-4 text-primary" />
            Pin to Folder Memory
          </DialogTitle>
          <DialogDescription>
            Save this information to your folder's knowledge base. It will be available across all chats in this folder.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Brief description..."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="category">Category</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as MemoryCategory)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="content">Content</Label>
            <Textarea
              id="content"
              value={editedContent}
              onChange={(e) => setEditedContent(e.target.value)}
              rows={6}
              className="resize-none"
            />
          </div>

          {model && (
            <p className="text-xs text-muted-foreground">
              Source: {model}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handlePin} disabled={isPinning || !title.trim()}>
            {isPinning ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Pinning...
              </>
            ) : (
              <>
                <Pin className="h-4 w-4 mr-2" />
                Pin to Memory
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
