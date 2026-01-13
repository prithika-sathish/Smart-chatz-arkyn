import { useMemo } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

interface DailyTrend {
  date: string;
  shortDate: string;
  messages: number;
  tokens: number;
  cost: number;
}

interface TokenUsageChartProps {
  dailyTrend: DailyTrend[];
  loading?: boolean;
}

const formatNumber = (num: number): string => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
};

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-popover border border-border rounded-lg p-3 shadow-lg">
        <p className="font-medium text-sm mb-1">{label}</p>
        <div className="space-y-1 text-xs">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Tokens:</span>
            <span className="font-medium">{formatNumber(data.tokens)}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Messages:</span>
            <span className="font-medium">{data.messages}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Est. Cost:</span>
            <span className="font-medium">${data.cost.toFixed(3)}</span>
          </div>
        </div>
      </div>
    );
  }
  return null;
};

export const TokenUsageChart = ({ dailyTrend, loading }: TokenUsageChartProps) => {
  const chartData = useMemo(() => {
    // Fill in missing dates with zeros for a complete chart
    if (dailyTrend.length === 0) return [];
    
    return dailyTrend.map(d => ({
      ...d,
      name: d.shortDate,
    }));
  }, [dailyTrend]);

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Token Usage Trend</CardTitle>
          <CardDescription>Daily token consumption over time</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[250px] flex items-center justify-center text-muted-foreground">
            Loading chart data...
          </div>
        </CardContent>
      </Card>
    );
  }

  if (chartData.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Token Usage Trend</CardTitle>
          <CardDescription>Daily token consumption over time</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[250px] flex items-center justify-center text-muted-foreground">
            No usage data available for this period
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Token Usage Trend</CardTitle>
        <CardDescription>Daily token consumption over time</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="tokenGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid 
                strokeDasharray="3 3" 
                stroke="hsl(var(--border))" 
                vertical={false}
              />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                tickLine={false}
                axisLine={false}
                dy={10}
              />
              <YAxis
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={formatNumber}
                width={50}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="tokens"
                stroke="hsl(var(--primary))"
                strokeWidth={2}
                fill="url(#tokenGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
};
