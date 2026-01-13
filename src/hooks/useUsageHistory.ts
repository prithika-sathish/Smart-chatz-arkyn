import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { getModelById, getProviderName, calculateTokenCost } from '@/lib/models';

interface UsageRecord {
  date: string;
  model: string;
  messageCount: number;
  tokensUsed: number;
}

interface ModelBreakdown {
  model: string;
  modelName: string;
  provider: string;
  providerName: string;
  messages: number;
  tokens: number;
  percentage: number;
  estimatedCost: number;
}

interface ProviderBreakdown {
  provider: string;
  providerName: string;
  messages: number;
  tokens: number;
  percentage: number;
  estimatedCost: number;
  color: string;
}

interface DailyTrend {
  date: string;
  shortDate: string;
  messages: number;
  tokens: number;
  cost: number;
}

interface UsageStats {
  totalMessages: number;
  totalTokens: number;
  mostUsedModel: string | null;
  dailyUsage: UsageRecord[];
  estimatedCost: number;
  modelBreakdown: ModelBreakdown[];
  providerBreakdown: ProviderBreakdown[];
  dailyTrend: DailyTrend[];
  periodComparison: {
    currentPeriodTokens: number;
    previousPeriodTokens: number;
    percentChange: number;
  };
  averageTokensPerDay: number;
  todayMessages: number;
  todayTokens: number;
}

type TimeRange = '7d' | '30d' | 'all';

const getProviderColor = (provider: string): string => {
  switch (provider) {
    case 'openai':
      return 'hsl(142, 76%, 36%)'; // green
    case 'google':
      return 'hsl(217, 91%, 60%)'; // blue
    case 'xai':
      return 'hsl(270, 76%, 60%)'; // purple
    case 'perplexity':
      return 'hsl(187, 85%, 53%)'; // cyan
    default:
      return 'hsl(215, 16%, 47%)'; // muted
  }
};

export const useUsageHistory = (timeRange: TimeRange = '30d') => {
  const { user } = useAuth();
  const [stats, setStats] = useState<UsageStats>({
    totalMessages: 0,
    totalTokens: 0,
    mostUsedModel: null,
    dailyUsage: [],
    estimatedCost: 0,
    modelBreakdown: [],
    providerBreakdown: [],
    dailyTrend: [],
    periodComparison: {
      currentPeriodTokens: 0,
      previousPeriodTokens: 0,
      percentChange: 0,
    },
    averageTokensPerDay: 0,
    todayMessages: 0,
    todayTokens: 0,
  });
  const [loading, setLoading] = useState(true);

  const fetchUsageStats = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);
      
      // Calculate date range
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      let startDate: Date | null = null;
      let previousStartDate: Date | null = null;
      
      if (timeRange === '7d') {
        startDate = new Date(today);
        startDate.setDate(startDate.getDate() - 7);
        previousStartDate = new Date(startDate);
        previousStartDate.setDate(previousStartDate.getDate() - 7);
      } else if (timeRange === '30d') {
        startDate = new Date(today);
        startDate.setDate(startDate.getDate() - 30);
        previousStartDate = new Date(startDate);
        previousStartDate.setDate(previousStartDate.getDate() - 30);
      }

      // Build query
      let query = supabase
        .from('messages')
        .select('created_at, model, tokens_used, role')
        .eq('user_id', user.id)
        .eq('role', 'assistant')
        .order('created_at', { ascending: false });

      // For comparison, we need to fetch more data
      if (previousStartDate) {
        query = query.gte('created_at', previousStartDate.toISOString());
      }

      const { data: messages, error } = await query;

      if (error) throw error;

      if (!messages || messages.length === 0) {
        setStats({
          totalMessages: 0,
          totalTokens: 0,
          mostUsedModel: null,
          dailyUsage: [],
          estimatedCost: 0,
          modelBreakdown: [],
          providerBreakdown: [],
          dailyTrend: [],
          periodComparison: {
            currentPeriodTokens: 0,
            previousPeriodTokens: 0,
            percentChange: 0,
          },
          averageTokensPerDay: 0,
          todayMessages: 0,
          todayTokens: 0,
        });
        setLoading(false);
        return;
      }

      // Filter messages for current and previous periods
      const currentPeriodMessages = startDate 
        ? messages.filter(m => new Date(m.created_at) >= startDate)
        : messages;
      
      const previousPeriodMessages = startDate && previousStartDate
        ? messages.filter(m => {
            const date = new Date(m.created_at);
            return date >= previousStartDate && date < startDate;
          })
        : [];

      // Aggregate data for current period
      const modelCounts: Record<string, { count: number; tokens: number }> = {};
      const providerCounts: Record<string, { count: number; tokens: number }> = {};
      const dailyData: Record<string, { messages: number; tokens: number; cost: number }> = {};

      let totalTokens = 0;
      let totalCost = 0;
      let todayMessages = 0;
      let todayTokens = 0;

      currentPeriodMessages.forEach((msg) => {
        const model = msg.model || 'Unknown';
        const tokens = msg.tokens_used || 0;
        const msgDate = new Date(msg.created_at);
        const dateKey = msgDate.toISOString().split('T')[0];
        const cost = calculateTokenCost(model, tokens);
        
        // Get provider
        const modelData = getModelById(model);
        const provider = modelData?.provider || 'unknown';

        // Count by model
        if (!modelCounts[model]) {
          modelCounts[model] = { count: 0, tokens: 0 };
        }
        modelCounts[model].count++;
        modelCounts[model].tokens += tokens;

        // Count by provider
        if (!providerCounts[provider]) {
          providerCounts[provider] = { count: 0, tokens: 0 };
        }
        providerCounts[provider].count++;
        providerCounts[provider].tokens += tokens;

        totalTokens += tokens;
        totalCost += cost;

        // Daily aggregation
        if (!dailyData[dateKey]) {
          dailyData[dateKey] = { messages: 0, tokens: 0, cost: 0 };
        }
        dailyData[dateKey].messages++;
        dailyData[dateKey].tokens += tokens;
        dailyData[dateKey].cost += cost;

        // Today's stats
        if (msgDate >= today) {
          todayMessages++;
          todayTokens += tokens;
        }
      });

      // Calculate previous period totals for comparison
      const previousPeriodTokens = previousPeriodMessages.reduce((sum, m) => sum + (m.tokens_used || 0), 0);
      const percentChange = previousPeriodTokens > 0 
        ? ((totalTokens - previousPeriodTokens) / previousPeriodTokens) * 100 
        : 0;

      // Find most used model
      const mostUsedModel = Object.entries(modelCounts)
        .sort((a, b) => b[1].count - a[1].count)[0]?.[0] || null;

      // Build model breakdown
      const modelBreakdown: ModelBreakdown[] = Object.entries(modelCounts)
        .map(([model, data]) => {
          const modelData = getModelById(model);
          return {
            model,
            modelName: modelData?.name || model,
            provider: modelData?.provider || 'unknown',
            providerName: modelData ? getProviderName(modelData.provider) : 'Unknown',
            messages: data.count,
            tokens: data.tokens,
            percentage: totalTokens > 0 ? (data.tokens / totalTokens) * 100 : 0,
            estimatedCost: calculateTokenCost(model, data.tokens),
          };
        })
        .sort((a, b) => b.tokens - a.tokens);

      // Build provider breakdown
      const providerBreakdown: ProviderBreakdown[] = Object.entries(providerCounts)
        .map(([provider, data]) => ({
          provider,
          providerName: getProviderName(provider),
          messages: data.count,
          tokens: data.tokens,
          percentage: totalTokens > 0 ? (data.tokens / totalTokens) * 100 : 0,
          estimatedCost: modelBreakdown
            .filter(m => m.provider === provider)
            .reduce((sum, m) => sum + m.estimatedCost, 0),
          color: getProviderColor(provider),
        }))
        .sort((a, b) => b.tokens - a.tokens);

      // Build daily trend (sorted by date ascending)
      const dailyTrend: DailyTrend[] = Object.entries(dailyData)
        .map(([date, data]) => ({
          date,
          shortDate: new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          messages: data.messages,
          tokens: data.tokens,
          cost: data.cost,
        }))
        .sort((a, b) => a.date.localeCompare(b.date));

      // Calculate average tokens per day
      const daysWithData = dailyTrend.length;
      const averageTokensPerDay = daysWithData > 0 ? totalTokens / daysWithData : 0;

      // Build daily usage (legacy format, for backwards compatibility)
      const dailyUsage: UsageRecord[] = [];
      Object.entries(dailyData).forEach(([date, _]) => {
        Object.entries(modelCounts).forEach(([model, data]) => {
          if (data.count > 0) {
            dailyUsage.push({
              date: new Date(date).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              }),
              model,
              messageCount: data.count,
              tokensUsed: data.tokens,
            });
          }
        });
      });

      setStats({
        totalMessages: currentPeriodMessages.length,
        totalTokens,
        mostUsedModel,
        dailyUsage,
        estimatedCost: totalCost,
        modelBreakdown,
        providerBreakdown,
        dailyTrend,
        periodComparison: {
          currentPeriodTokens: totalTokens,
          previousPeriodTokens,
          percentChange,
        },
        averageTokensPerDay,
        todayMessages,
        todayTokens,
      });
    } catch (error) {
      console.error('Error fetching usage stats:', error);
    } finally {
      setLoading(false);
    }
  }, [user, timeRange]);

  useEffect(() => {
    fetchUsageStats();
  }, [fetchUsageStats]);

  return { stats, loading, refetch: fetchUsageStats };
};
