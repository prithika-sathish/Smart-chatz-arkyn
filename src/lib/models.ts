export interface AIModel {
  id: string;
  name: string;
  provider: string;
  description: string;
  icon: string;
}

export const AI_MODELS: AIModel[] = [
  {
    id: 'google/gemini-3-flash-preview',
    name: 'Gemini 3 Flash',
    provider: 'Google',
    description: 'Fast and capable for efficient tasks',
    icon: '✨',
  },
  {
    id: 'google/gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    provider: 'Google',
    description: 'Top-tier reasoning and multimodal',
    icon: '🌟',
  },
  {
    id: 'google/gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'Google',
    description: 'Balanced speed and quality',
    icon: '⚡',
  },
  {
    id: 'openai/gpt-5',
    name: 'GPT-5',
    provider: 'OpenAI',
    description: 'Powerful reasoning and multimodal',
    icon: '🧠',
  },
  {
    id: 'openai/gpt-5-mini',
    name: 'GPT-5 Mini',
    provider: 'OpenAI',
    description: 'Fast with strong capabilities',
    icon: '🚀',
  },
  {
    id: 'openai/gpt-5.2',
    name: 'GPT-5.2',
    provider: 'OpenAI',
    description: 'Enhanced reasoning capabilities',
    icon: '💡',
  },
];

export const getModelById = (id: string): AIModel | undefined => {
  return AI_MODELS.find(m => m.id === id);
};

export const getProviderColor = (provider: string): string => {
  switch (provider) {
    case 'Google':
      return 'text-blue-500';
    case 'OpenAI':
      return 'text-green-500';
    case 'Anthropic':
      return 'text-orange-500';
    case 'xAI':
      return 'text-purple-500';
    default:
      return 'text-muted-foreground';
  }
};
