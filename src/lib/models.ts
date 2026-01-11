export interface AIModel {
  id: string;
  name: string;
  provider: 'openai' | 'google' | 'xai' | 'perplexity';
  description: string;
  icon: string;
}

export const AI_MODELS: AIModel[] = [
  // OpenAI Models
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'openai',
    description: 'Most capable OpenAI model',
    icon: '🧠',
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    description: 'Fast and efficient',
    icon: '⚡',
  },
  // Google Models
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    provider: 'google',
    description: 'Latest Gemini, ultra fast',
    icon: '✨',
  },
  {
    id: 'gemini-1.5-pro',
    name: 'Gemini 1.5 Pro',
    provider: 'google',
    description: 'Powerful reasoning',
    icon: '🌟',
  },
  // xAI Models
  {
    id: 'grok-3',
    name: 'Grok 3',
    provider: 'xai',
    description: 'Most capable Grok model',
    icon: '🚀',
  },
  {
    id: 'grok-3-mini',
    name: 'Grok 3 Mini',
    provider: 'xai',
    description: 'Fast thinking mode',
    icon: '💡',
  },
  // Perplexity Models
  {
    id: 'sonar',
    name: 'Perplexity Sonar',
    provider: 'perplexity',
    description: 'Fast web search AI',
    icon: '🔍',
  },
  {
    id: 'sonar-pro',
    name: 'Perplexity Sonar Pro',
    provider: 'perplexity',
    description: 'Multi-step reasoning with citations',
    icon: '🎯',
  },
];

export const getModelById = (id: string): AIModel | undefined => {
  return AI_MODELS.find(m => m.id === id);
};

export const getProviderColor = (provider: string): string => {
  switch (provider) {
    case 'openai':
      return 'text-green-500';
    case 'google':
      return 'text-blue-500';
    case 'xai':
      return 'text-purple-500';
    case 'perplexity':
      return 'text-cyan-500';
    default:
      return 'text-muted-foreground';
  }
};

export const getProviderName = (provider: string): string => {
  switch (provider) {
    case 'openai':
      return 'OpenAI';
    case 'google':
      return 'Google';
    case 'xai':
      return 'xAI';
    case 'perplexity':
      return 'Perplexity';
    default:
      return provider;
  }
};

export const DEFAULT_MODEL = 'gpt-4o';
