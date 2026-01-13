import { MessageSquare, Coins, DollarSign, Cpu, TrendingUp, TrendingDown } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { getModelById, getProviderColor } from '@/lib/models';
import { cn } from '@/lib/utils';

interface UsageOverviewCardsProps {
  totalMessages: number;
  totalTokens: number;
  estimatedCost: number;
  mostUsedModel: string | null;
  todayMessages: number;
  percentChange: number;
  averageTokensPerDay: number;
}

const formatNumber = (num: number): string => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
};

const formatCurrency = (amount: number): string => {
  if (amount < 0.01) return '<$0.01';
  return `$${amount.toFixed(2)}`;
};

export const UsageOverviewCards = ({
  totalMessages,
  totalTokens,
  estimatedCost,
  mostUsedModel,
  todayMessages,
  percentChange,
  averageTokensPerDay,
}: UsageOverviewCardsProps) => {
  const modelData = mostUsedModel ? getModelById(mostUsedModel) : null;
  const isPositiveChange = percentChange >= 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {/* Total Messages */}
      <Card className="overflow-hidden">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-2">
            <MessageSquare className="h-4 w-4" />
            <span className="text-sm font-medium">Messages</span>
          </div>
          <div className="text-3xl font-bold tracking-tight">{formatNumber(totalMessages)}</div>
          <div className="text-xs text-muted-foreground mt-1">
            +{todayMessages} today
          </div>
        </CardContent>
      </Card>

      {/* Total Tokens */}
      <Card className="overflow-hidden">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-2">
            <Coins className="h-4 w-4" />
            <span className="text-sm font-medium">Tokens</span>
          </div>
          <div className="text-3xl font-bold tracking-tight">{formatNumber(totalTokens)}</div>
          <div className="flex items-center gap-1 mt-1">
            {isPositiveChange ? (
              <TrendingUp className="h-3 w-3 text-green-500" />
            ) : (
              <TrendingDown className="h-3 w-3 text-red-500" />
            )}
            <span className={cn(
              "text-xs font-medium",
              isPositiveChange ? "text-green-500" : "text-red-500"
            )}>
              {isPositiveChange ? '+' : ''}{percentChange.toFixed(0)}%
            </span>
            <span className="text-xs text-muted-foreground">vs prev</span>
          </div>
        </CardContent>
      </Card>

      {/* Estimated Cost */}
      <Card className="overflow-hidden">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-2">
            <DollarSign className="h-4 w-4" />
            <span className="text-sm font-medium">Est. Cost</span>
          </div>
          <div className="text-3xl font-bold tracking-tight">{formatCurrency(estimatedCost)}</div>
          <div className="text-xs text-muted-foreground mt-1">
            ~{formatNumber(averageTokensPerDay)} tokens/day
          </div>
        </CardContent>
      </Card>

      {/* Most Used Model */}
      <Card className="overflow-hidden">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-2">
            <Cpu className="h-4 w-4" />
            <span className="text-sm font-medium">Top Model</span>
          </div>
          <div className="text-lg font-bold tracking-tight truncate">
            {modelData?.name || mostUsedModel || 'N/A'}
          </div>
          {modelData && (
            <Badge 
              variant="secondary" 
              className={cn(
                "mt-1 text-xs",
                getProviderColor(modelData.provider)
              )}
            >
              {modelData.provider === 'openai' && 'OpenAI'}
              {modelData.provider === 'google' && 'Google'}
              {modelData.provider === 'xai' && 'xAI'}
              {modelData.provider === 'perplexity' && 'Perplexity'}
            </Badge>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
