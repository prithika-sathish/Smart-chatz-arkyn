import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AI_MODELS, getModelById } from '@/lib/models';
import { cn } from '@/lib/utils';

interface ModelSelectorProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export const ModelSelector = ({ value, onChange, className }: ModelSelectorProps) => {
  const selectedModel = getModelById(value);

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={cn("rounded-xl", className)}>
        <SelectValue>
          {selectedModel ? (
            <span className="flex items-center gap-2">
              <span>{selectedModel.icon}</span>
              <span className="truncate">{selectedModel.name}</span>
            </span>
          ) : (
            'Select model'
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent className="glass-strong rounded-xl">
        {AI_MODELS.map((model) => (
          <SelectItem 
            key={model.id} 
            value={model.id}
            className="rounded-lg"
          >
            <div className="flex items-center gap-2">
              <span>{model.icon}</span>
              <div className="flex flex-col">
                <span className="font-medium">{model.name}</span>
                <span className="text-xs text-muted-foreground">
                  {model.provider} • {model.description}
                </span>
              </div>
            </div>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};
