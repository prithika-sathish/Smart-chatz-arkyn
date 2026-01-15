import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { AI_MODELS, getModelById, getProviderName, getProviderColor, AIModel, DEFAULT_MODEL } from '@/lib/models';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface MultiModelSelectorProps {
  selectedModels: string[];
  onChange: (models: string[]) => void;
  maxModels?: number;
  className?: string;
}

export const MultiModelSelector = ({
  selectedModels,
  onChange,
  maxModels = 2,
  className,
}: MultiModelSelectorProps) => {
  const [open, setOpen] = useState(false);

  // Auto-clean invalid/phantom model IDs from selection
  useEffect(() => {
    const validModels = selectedModels.filter(id => getModelById(id));
    if (validModels.length !== selectedModels.length) {
      console.warn('[MultiModelSelector] Removing invalid model IDs:', 
        selectedModels.filter(id => !getModelById(id)));
      // If all models were invalid, set to default
      onChange(validModels.length > 0 ? validModels : [DEFAULT_MODEL]);
    }
  }, [selectedModels, onChange]);

  // Group models by provider
  const modelsByProvider = AI_MODELS.reduce((acc, model) => {
    if (!acc[model.provider]) acc[model.provider] = [];
    acc[model.provider].push(model);
    return acc;
  }, {} as Record<string, AIModel[]>);

  const providerOrder = ['openai', 'openrouter', 'xai', 'perplexity'] as const;

  const toggleModel = (modelId: string) => {
    if (selectedModels.includes(modelId)) {
      // Remove model - but never go to zero
      const newModels = selectedModels.filter(m => m !== modelId);
      if (newModels.length === 0) {
        toast.info('At least one model must be selected');
        return;
      }
      onChange(newModels);
    } else {
      // Add model (check max limit)
      if (selectedModels.length >= maxModels) {
        toast.info(`Maximum ${maxModels} models can be selected at once`);
        return;
      }
      onChange([...selectedModels, modelId]);
    }
  };

  const selectedModelInfos = selectedModels.map(id => getModelById(id)).filter(Boolean);

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {/* Selected Model Chips */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <AnimatePresence mode="popLayout">
          {selectedModelInfos.map((model) => (
            <motion.div
              key={model!.id}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.1, ease: 'easeOut' }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-primary/10 text-primary rounded-lg text-xs font-medium"
            >
              <span className={cn("w-1.5 h-1.5 rounded-full", getProviderColor(model!.provider).replace('text-', 'bg-'))} />
              <span>{model!.name}</span>
              <button
                onClick={() => toggleModel(model!.id)}
                className="p-0.5 hover:bg-primary/20 rounded transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>

        {selectedModels.length === 0 && (
          <span className="text-xs text-muted-foreground">No models selected</span>
        )}
      </div>

      {/* Model Selector Popover */}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-2.5 rounded-lg border-dashed"
          >
            <ChevronDown className="w-3.5 h-3.5 mr-1" />
            {selectedModels.length < maxModels ? 'Add Model' : 'Models'}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-0 glass-strong rounded-xl" align="start">
          <div className="p-3 border-b border-border/50">
            <h4 className="font-medium text-sm">Select Models</h4>
            <p className="text-xs text-muted-foreground mt-0.5">
              Enable up to {maxModels} models for side-by-side comparison
            </p>
          </div>
          
          <div className="max-h-80 overflow-y-auto p-2">
            {providerOrder.map((provider) => (
              <div key={provider} className="mb-3 last:mb-0">
                <div className="px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {getProviderName(provider)}
                </div>
                
                {modelsByProvider[provider]?.map((model) => {
                  const isSelected = selectedModels.includes(model.id);
                  // Use VALID models count, not raw array length (phantom models shouldn't block selection)
                  const validModelsCount = selectedModels.filter(id => getModelById(id)).length;
                  const isDisabled = !isSelected && validModelsCount >= maxModels;
                  
                  return (
                    <button
                      key={model.id}
                      onClick={() => !isDisabled && toggleModel(model.id)}
                      disabled={isDisabled}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 px-2 py-2 rounded-lg transition-colors duration-100',
                        isSelected && 'bg-primary/10',
                        !isDisabled && !isSelected && 'hover:bg-muted',
                        isDisabled && 'opacity-50 cursor-not-allowed'
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span className={cn("w-2 h-2 rounded-full", getProviderColor(model.provider).replace('text-', 'bg-'))} />
                        <div className="text-left">
                          <div className="text-sm font-medium">{model.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {model.description}
                          </div>
                        </div>
                      </div>
                      
                      <Switch
                        checked={isSelected}
                        onCheckedChange={() => !isDisabled && toggleModel(model.id)}
                        disabled={isDisabled}
                      />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};
