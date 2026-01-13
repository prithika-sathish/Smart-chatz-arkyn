export interface AIModel {
  id: string;
  name: string;
  provider: 'openai' | 'google' | 'xai' | 'perplexity';
  description: string;
  pricing: {
    input: number;   // $ per 1M input tokens
    output: number;  // $ per 1M output tokens
  };
}

export const AI_MODELS: AIModel[] = [
  // OpenAI Models
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'openai',
    description: 'Most capable OpenAI model',
    pricing: { input: 2.50, output: 10.00 },
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    description: 'Fast and efficient',
    pricing: { input: 0.15, output: 0.60 },
  },
  // Google Models
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    provider: 'google',
    description: 'Latest Gemini, ultra fast',
    pricing: { input: 0.10, output: 0.40 },
  },
  {
    id: 'gemini-1.5-pro',
    name: 'Gemini 1.5 Pro',
    provider: 'google',
    description: 'Powerful reasoning',
    pricing: { input: 1.25, output: 5.00 },
  },
  // xAI Models
  {
    id: 'grok-3',
    name: 'Grok 3',
    provider: 'xai',
    description: 'Most capable Grok model',
    pricing: { input: 3.00, output: 15.00 },
  },
  {
    id: 'grok-3-mini',
    name: 'Grok 3 Mini',
    provider: 'xai',
    description: 'Fast thinking mode',
    pricing: { input: 0.30, output: 0.50 },
  },
  // Perplexity Models
  {
    id: 'sonar',
    name: 'Perplexity Sonar',
    provider: 'perplexity',
    description: 'Fast web search AI',
    pricing: { input: 1.00, output: 1.00 },
  },
  {
    id: 'sonar-pro',
    name: 'Perplexity Sonar Pro',
    provider: 'perplexity',
    description: 'Multi-step reasoning with citations',
    pricing: { input: 3.00, output: 15.00 },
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

export const calculateTokenCost = (model: string, tokens: number): number => {
  const modelData = getModelById(model);
  if (!modelData) return 0;
  // Assume 30% input, 70% output for estimation
  const inputTokens = tokens * 0.3;
  const outputTokens = tokens * 0.7;
  return (inputTokens * modelData.pricing.input + outputTokens * modelData.pricing.output) / 1_000_000;
};

export const DEFAULT_MODEL = 'gpt-4o';
