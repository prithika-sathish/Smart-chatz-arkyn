import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { getProviderColor } from '@/lib/models';
import { cn } from '@/lib/utils';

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

interface CostBreakdownTableProps {
  modelBreakdown: ModelBreakdown[];
  loading?: boolean;
}

const formatNumber = (num: number): string => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
};

const formatCurrency = (amount: number): string => {
  if (amount < 0.001) return '<$0.001';
  if (amount < 0.01) return `$${amount.toFixed(3)}`;
  return `$${amount.toFixed(2)}`;
};

export const CostBreakdownTable = ({ modelBreakdown, loading }: CostBreakdownTableProps) => {
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Detailed Breakdown</CardTitle>
          <CardDescription>Usage and cost by model</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[200px] flex items-center justify-center text-muted-foreground">
            Loading breakdown data...
          </div>
        </CardContent>
      </Card>
    );
  }

  if (modelBreakdown.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Detailed Breakdown</CardTitle>
          <CardDescription>Usage and cost by model</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[200px] flex items-center justify-center text-muted-foreground">
            No usage data available. Start chatting to see your usage breakdown.
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Detailed Breakdown</CardTitle>
        <CardDescription>Usage and cost by model</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Model</TableHead>
              <TableHead className="text-right">Messages</TableHead>
              <TableHead className="text-right">Tokens</TableHead>
              <TableHead className="text-right">Est. Cost</TableHead>
              <TableHead className="w-[120px]">Share</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {modelBreakdown.map((item) => (
              <TableRow key={item.model}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        "w-2 h-2 rounded-full",
                        getProviderColor(item.provider).replace('text-', 'bg-')
                      )}
                    />
                    <div>
                      <div className="font-medium">{item.modelName}</div>
                      <div className="text-xs text-muted-foreground">{item.providerName}</div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-right font-medium">
                  {item.messages}
                </TableCell>
                <TableCell className="text-right font-medium">
                  {formatNumber(item.tokens)}
                </TableCell>
                <TableCell className="text-right font-medium">
                  {formatCurrency(item.estimatedCost)}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Progress value={item.percentage} className="h-2" />
                    <span className="text-xs text-muted-foreground w-10 text-right">
                      {item.percentage.toFixed(0)}%
                    </span>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};
