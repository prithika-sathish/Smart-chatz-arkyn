import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Activity, ChevronDown, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getModelById, getProviderColor } from '@/lib/models';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

interface TokenUsageByModel {
  model: string;
  tokens: number;
}

interface TokenUsageMeterProps {
  totalTokens: number;
  byModel?: TokenUsageByModel[];
  className?: string;
}

const formatTokens = (tokens: number): string => {
  if (tokens >= 1000000) {
    return `${(tokens / 1000000).toFixed(1)}M`;
  }
  if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1)}k`;
  }
  return tokens.toString();
};

export const TokenUsageMeter = ({
  totalTokens,
  byModel = [],
  className,
}: TokenUsageMeterProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [displayTokens, setDisplayTokens] = useState(0);

  // Animate token count
  useEffect(() => {
    const duration = 500;
    const steps = 20;
    const increment = (totalTokens - displayTokens) / steps;
    
    if (Math.abs(totalTokens - displayTokens) < 1) {
      setDisplayTokens(totalTokens);
      return;
    }

    const timer = setInterval(() => {
      setDisplayTokens(prev => {
        const next = prev + increment;
        if ((increment > 0 && next >= totalTokens) || (increment < 0 && next <= totalTokens)) {
          clearInterval(timer);
          return totalTokens;
        }
        return next;
      });
    }, duration / steps);

    return () => clearInterval(timer);
  }, [totalTokens]);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className={cn(
            'flex items-center gap-2 px-3 py-1.5 rounded-full',
            'glass-glossy-sm transition-all duration-200',
            'hover:border-primary/30 cursor-pointer',
            'text-xs font-medium',
            className
          )}
        >
          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Activity className="h-3.5 w-3.5 text-primary" />
              {totalTokens > 0 && (
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-green-500 rounded-full"
                />
              )}
            </div>
            <span className="text-muted-foreground">
              {formatTokens(Math.round(displayTokens))}
            </span>
            <span className="text-muted-foreground/60">tokens</span>
          </div>
          <ChevronDown 
            className={cn(
              'h-3 w-3 text-muted-foreground/60 transition-transform duration-200',
              isOpen && 'rotate-180'
            )} 
          />
        </motion.button>
      </PopoverTrigger>
      
      <PopoverContent 
        align="end" 
        className="w-64 p-0 glass-glossy rounded-xl border-border/50 overflow-hidden"
      >
        <div className="p-3 border-b border-border/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Session Usage</span>
            <div className="flex items-center gap-1">
              <Zap className="h-3 w-3 text-primary" />
              <span className="text-sm font-semibold">{formatTokens(totalTokens)}</span>
            </div>
          </div>
        </div>
        
        <div className="p-2 max-h-48 overflow-y-auto scrollbar-thin">
          <AnimatePresence>
            {byModel.length > 0 ? (
              <div className="space-y-1">
                {byModel.map((usage, index) => {
                  const modelInfo = getModelById(usage.model);
                  const percentage = totalTokens > 0 ? (usage.tokens / totalTokens) * 100 : 0;
                  
                  return (
                    <motion.div
                      key={usage.model}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index * 0.05 }}
                      className="flex items-center gap-2 p-2 rounded-lg hover:bg-muted/50 transition-colors"
                    >
                      <span className={cn("w-2 h-2 rounded-full", modelInfo ? getProviderColor(modelInfo.provider).replace('text-', 'bg-') : 'bg-muted-foreground')} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-medium truncate">
                            {modelInfo?.name || usage.model}
                          </span>
                          <span className="text-xs text-muted-foreground ml-2">
                            {formatTokens(usage.tokens)}
                          </span>
                        </div>
                        <div className="h-1 w-full bg-muted rounded-full overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${percentage}%` }}
                            transition={{ duration: 0.5, delay: index * 0.05 }}
                            className="h-full bg-primary/60 rounded-full"
                          />
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-4 text-xs text-muted-foreground">
                No usage data yet
              </div>
            )}
          </AnimatePresence>
        </div>
      </PopoverContent>
    </Popover>
  );
};
