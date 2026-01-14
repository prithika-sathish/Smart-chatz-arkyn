import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AI_MODELS, getModelById, getProviderName, getProviderColor, DEFAULT_MODEL } from '@/lib/models';
import { cn } from '@/lib/utils';

interface ModelSelectorProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export const ModelSelector = ({ value, onChange, className }: ModelSelectorProps) => {
  const selectedModel = getModelById(value) || getModelById(DEFAULT_MODEL);

  // Group models by provider
  const modelsByProvider = AI_MODELS.reduce((acc, model) => {
    if (!acc[model.provider]) acc[model.provider] = [];
    acc[model.provider].push(model);
    return acc;
  }, {} as Record<string, typeof AI_MODELS>);

  const providerOrder = ['openai', 'openrouter', 'xai', 'perplexity'] as const;

  return (
    <Select value={value || DEFAULT_MODEL} onValueChange={onChange}>
      <SelectTrigger className={cn("rounded-xl", className)}>
        <SelectValue>
          {selectedModel ? (
            <span className="flex items-center gap-2">
              <span className={cn("w-2 h-2 rounded-full", getProviderColor(selectedModel.provider).replace('text-', 'bg-'))} />
              <span className="truncate">{selectedModel.name}</span>
            </span>
          ) : (
            'Select model'
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent className="glass-strong rounded-xl">
        {providerOrder.map((provider) => (
          <SelectGroup key={provider}>
            <SelectLabel className="text-xs font-semibold text-muted-foreground px-2 py-1.5">
              {getProviderName(provider)}
            </SelectLabel>
            {modelsByProvider[provider]?.map((model) => (
              <SelectItem 
                key={model.id} 
                value={model.id}
                className="rounded-lg"
              >
                <div className="flex items-center gap-2">
                  <span className={cn("w-2 h-2 rounded-full", getProviderColor(model.provider).replace('text-', 'bg-'))} />
                  <div className="flex flex-col">
                    <span className="font-medium">{model.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {model.description}
                    </span>
                  </div>
                </div>
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
};
