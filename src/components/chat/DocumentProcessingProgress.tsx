import { motion, AnimatePresence } from 'framer-motion';
import { Loader2 } from 'lucide-react';

interface ProcessingDocument {
  id: string;
  name: string;
  status: string;
  processing_stage?: string | null;
  error_message?: string | null;
}

interface DocumentProcessingProgressProps {
  documents: ProcessingDocument[];
}

const getStageInfo = (stage: string | null | undefined, status: string) => {
  if (status === 'completed') return { label: 'Ready', progress: 100, color: 'bg-green-500' };
  if (status === 'failed') return { label: 'Failed', progress: 0, color: 'bg-destructive' };
  
  switch (stage) {
    case 'parsing':
      return { label: 'Extracting text...', progress: 33, color: 'bg-primary' };
    case 'chunking':
      return { label: 'Processing chunks...', progress: 66, color: 'bg-primary' };
    case 'complete':
      return { label: 'Ready', progress: 100, color: 'bg-green-500' };
    default:
      return { label: 'Queued', progress: 10, color: 'bg-muted-foreground' };
  }
};

export const DocumentProcessingProgress = ({ documents }: DocumentProcessingProgressProps) => {
  const processingDocs = documents.filter(d => d.status === 'processing' || d.status === 'pending');
  
  if (processingDocs.length === 0) return null;
  
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        className="mx-auto max-w-4xl px-4 mb-2"
      >
        <div className="bg-muted/50 rounded-lg p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Processing {processingDocs.length} document{processingDocs.length > 1 ? 's' : ''}...
          </div>
          
          {processingDocs.map(doc => {
            const { label, progress, color } = getStageInfo(doc.processing_stage, doc.status);
            
            return (
              <div key={doc.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate max-w-[200px] text-foreground">{doc.name}</span>
                  <span className="text-muted-foreground">{label}</span>
                </div>
                <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                  <motion.div
                    className={`h-full ${color}`}
                    initial={{ width: 0 }}
                    animate={{ width: `${progress}%` }}
                    transition={{ duration: 0.3 }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
