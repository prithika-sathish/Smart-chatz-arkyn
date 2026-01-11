import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

interface UsageRecord {
  date: string;
  model: string;
  messageCount: number;
  tokensUsed: number;
}

interface UsageStats {
  totalMessages: number;
  totalTokens: number;
  mostUsedModel: string | null;
  dailyUsage: UsageRecord[];
}

export const useUsageHistory = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<UsageStats>({
    totalMessages: 0,
    totalTokens: 0,
    mostUsedModel: null,
    dailyUsage: [],
  });
  const [loading, setLoading] = useState(true);

  const fetchUsageStats = async () => {
    if (!user) return;

    try {
      // Fetch all messages for the user
      const { data: messages, error } = await supabase
        .from('messages')
        .select('created_at, model, tokens_used, role')
        .eq('user_id', user.id)
        .eq('role', 'assistant')
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (!messages || messages.length === 0) {
        setStats({
          totalMessages: 0,
          totalTokens: 0,
          mostUsedModel: null,
          dailyUsage: [],
        });
        setLoading(false);
        return;
      }

      // Aggregate data
      const modelCounts: Record<string, number> = {};
      const dailyData: Record<string, Record<string, { count: number; tokens: number }>> = {};

      let totalTokens = 0;

      messages.forEach((msg) => {
        const model = msg.model || 'Unknown';
        const tokens = msg.tokens_used || 0;
        const date = new Date(msg.created_at).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });

        // Count by model
        modelCounts[model] = (modelCounts[model] || 0) + 1;
        totalTokens += tokens;

        // Daily aggregation
        if (!dailyData[date]) {
          dailyData[date] = {};
        }
        if (!dailyData[date][model]) {
          dailyData[date][model] = { count: 0, tokens: 0 };
        }
        dailyData[date][model].count++;
        dailyData[date][model].tokens += tokens;
      });

      // Find most used model
      const mostUsedModel = Object.entries(modelCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

      // Convert daily data to array
      const dailyUsage: UsageRecord[] = [];
      Object.entries(dailyData).forEach(([date, models]) => {
        Object.entries(models).forEach(([model, data]) => {
          dailyUsage.push({
            date,
            model,
            messageCount: data.count,
            tokensUsed: data.tokens,
          });
        });
      });

      setStats({
        totalMessages: messages.length,
        totalTokens,
        mostUsedModel,
        dailyUsage,
      });
    } catch (error) {
      console.error('Error fetching usage stats:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsageStats();
  }, [user]);

  return { stats, loading, refetch: fetchUsageStats };
};
