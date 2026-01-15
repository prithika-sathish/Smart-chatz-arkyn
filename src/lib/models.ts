export interface AIModel {
  id: string;
  name: string;
  provider: 'openai' | 'google' | 'xai' | 'perplexity' | 'openrouter';
  description: string;
  pricing: {
    input: number;   // $ per 1M input tokens
    output: number;  // $ per 1M output tokens
  };
}

export const AI_MODELS: AIModel[] = [
  // === DIRECT PROVIDERS ===
  // OpenAI (Direct)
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
  // Google (Direct) - DISABLED: Use OpenRouter instead
  // Direct Google Gemini models removed - payment blocked
  // Access Gemini via OpenRouter: google/gemini-1.5-pro, google/gemini-1.5-flash
  // xAI (Direct)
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
  // Perplexity (Direct)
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
  
  // === OPENROUTER MODELS ===
  // Anthropic via OpenRouter
  {
    id: 'anthropic/claude-3.5-sonnet-20241022',
    name: 'Claude 3.5 Sonnet',
    provider: 'openrouter',
    description: 'Best balance of intelligence and speed',
    pricing: { input: 3.00, output: 15.00 },
  },
  {
    id: 'anthropic/claude-3.5-haiku-20241022',
    name: 'Claude 3.5 Haiku',
    provider: 'openrouter',
    description: 'Fastest Claude model',
    pricing: { input: 0.80, output: 4.00 },
  },
  // Qwen via OpenRouter
  {
    id: 'qwen/qwen3-coder:free',
    name: 'Qwen3 Coder (Free)',
    provider: 'openrouter',
    description: 'Free coding-focused model',
    pricing: { input: 0, output: 0 },
  },
  {
    id: 'qwen/qwen3-32b',
    name: 'Qwen3 32B',
    provider: 'openrouter',
    description: 'Powerful reasoning model',
    pricing: { input: 0.20, output: 0.20 },
  },
  {
    id: 'qwen/qwen3-14b',
    name: 'Qwen3 14B',
    provider: 'openrouter',
    description: 'Efficient balanced model',
    pricing: { input: 0.10, output: 0.10 },
  },
  // Gemini via OpenRouter
  {
    id: 'google/gemini-3-flash-preview',
    name: 'Gemini 3 Flash Preview',
    provider: 'openrouter',
    description: 'Fast preview of next-gen Gemini',
    pricing: { input: 0.10, output: 0.40 },
  },
  {
    id: 'google/gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'openrouter',
    description: 'Latest fast Gemini model',
    pricing: { input: 0.10, output: 0.40 },
  },
  {
    id: 'google/gemini-2.0-flash-001',
    name: 'Gemini 2.0 Flash',
    provider: 'openrouter',
    description: 'Fast multimodal Gemini',
    pricing: { input: 0.10, output: 0.40 },
  },
  {
    id: 'google/gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    provider: 'openrouter',
    description: 'Most capable Gemini model',
    pricing: { input: 1.25, output: 5.00 },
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
    case 'openrouter':
      return 'text-orange-500';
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
    case 'openrouter':
      return 'OpenRouter';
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
