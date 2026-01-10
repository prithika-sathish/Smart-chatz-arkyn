import { useState, useCallback, ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DropZoneProps {
  children: ReactNode;
  onFilesDropped: (files: File[]) => void;
  acceptedTypes?: string[];
  className?: string;
  disabled?: boolean;
}

export const DropZone = ({
  children,
  onFilesDropped,
  acceptedTypes = ['.pdf', '.docx', '.txt'],
  className,
  disabled = false,
}: DropZoneProps) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) setIsDragging(true);
  }, [disabled]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Only set to false if we're leaving the drop zone entirely
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (disabled) return;

    const files = Array.from(e.dataTransfer.files).filter(file => {
      const ext = '.' + file.name.split('.').pop()?.toLowerCase();
      return acceptedTypes.some(type => 
        type === ext || file.type.includes(type.replace('.', ''))
      );
    });

    if (files.length > 0) {
      onFilesDropped(files);
    }
  }, [disabled, acceptedTypes, onFilesDropped]);

  return (
    <div
      className={cn('relative', className)}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {children}
      
      {/* Drop overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-primary/10 backdrop-blur-sm border-2 border-dashed border-primary rounded-xl animate-fade-in">
          <div className="flex flex-col items-center gap-2 text-primary">
            <Upload className="w-12 h-12 animate-bounce" />
            <span className="text-lg font-medium">Drop files here</span>
            <span className="text-sm text-muted-foreground">
              {acceptedTypes.join(', ')} supported
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
