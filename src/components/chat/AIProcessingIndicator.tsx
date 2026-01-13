import { Brain, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface AIProcessingIndicatorProps {
  isExtractingMemory?: boolean;
  isSearching?: boolean;
  className?: string;
}

export const AIProcessingIndicator = ({
  isExtractingMemory,
  isSearching,
  className,
}: AIProcessingIndicatorProps) => {
  if (!isExtractingMemory && !isSearching) return null;

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {isSearching && (
        <Badge variant="outline" className="animate-pulse gap-1.5 text-xs bg-primary/5 border-primary/20">
          <Search className="w-3 h-3" />
          Searching...
        </Badge>
      )}
      {isExtractingMemory && (
        <Badge variant="outline" className="animate-pulse gap-1.5 text-xs bg-primary/5 border-primary/20">
          <Brain className="w-3 h-3" />
          Learning...
        </Badge>
      )}
    </div>
  );
};
