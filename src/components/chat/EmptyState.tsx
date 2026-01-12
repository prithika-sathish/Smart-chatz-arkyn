import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Sparkles, Lightbulb, PenLine, Scale, FileText, Code, Zap } from 'lucide-react';

interface EmptyStateProps {
  onPromptSelect: (prompt: string) => void;
}

const prompts = [
  { text: "Explain a complex topic simply", icon: Lightbulb },
  { text: "Help me write better content", icon: PenLine },
  { text: "Analyze and compare ideas", icon: Scale },
  { text: "Summarize this document", icon: FileText },
  { text: "Debug my code", icon: Code },
  { text: "Brainstorm creative solutions", icon: Zap },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.4,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 12, scale: 0.95 },
  visible: { 
    opacity: 1, 
    y: 0, 
    scale: 1,
    transition: { type: "spring" as const, stiffness: 300, damping: 24 }
  },
};

export const EmptyState = ({ onPromptSelect }: EmptyStateProps) => {
  // Generate random sparkle positions
  const sparkles = useMemo(() => 
    Array.from({ length: 12 }).map((_, i) => ({
      id: i,
      x: Math.cos((i / 12) * Math.PI * 2) * (80 + Math.random() * 40),
      y: Math.sin((i / 12) * Math.PI * 2) * (80 + Math.random() * 40),
      size: Math.random() * 10 + 6,
      delay: Math.random() * 2,
      duration: Math.random() * 2 + 2,
    })), []
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="flex flex-col items-center justify-center py-12 text-center"
    >
      {/* Sparkle Container */}
      <div className="relative mb-8">
        {/* Animated Sparkles */}
        {sparkles.map((sparkle) => (
          <motion.div
            key={sparkle.id}
            className="absolute"
            style={{
              left: '50%',
              top: '50%',
              marginLeft: sparkle.x - sparkle.size / 2,
              marginTop: sparkle.y - sparkle.size / 2,
            }}
            animate={{
              scale: [1, 1.5, 1],
              opacity: [0.3, 0.8, 0.3],
              rotate: [0, 180, 360],
            }}
            transition={{
              duration: sparkle.duration,
              delay: sparkle.delay,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          >
            <Sparkles 
              className="text-primary" 
              style={{ 
                width: sparkle.size, 
                height: sparkle.size,
                filter: 'drop-shadow(0 0 4px hsl(var(--primary) / 0.5))',
              }} 
            />
          </motion.div>
        ))}

        {/* Central Glowing Icon */}
        <motion.div
          animate={{ y: [0, -8, 0] }}
          transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
          className="relative flex items-center justify-center w-24 h-24 rounded-3xl 
                     bg-gradient-to-br from-primary/20 via-primary/10 to-transparent
                     glow"
        >
          <div className="absolute inset-0 rounded-3xl bg-gradient-to-br from-primary/10 to-transparent animate-pulse-glow" />
          <Sparkles className="w-12 h-12 text-primary relative z-10" />
        </motion.div>
      </div>

      {/* Welcome Text */}
      <motion.h2
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2, duration: 0.4 }}
        className="text-2xl font-semibold mb-2 bg-gradient-to-r from-foreground via-foreground to-muted-foreground bg-clip-text text-transparent"
      >
        What can I help you with?
      </motion.h2>

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.4 }}
        className="text-muted-foreground mb-8 max-w-sm"
      >
        Compare AI models side by side or start with a suggestion
      </motion.p>

      {/* Suggested Prompts Grid */}
      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg w-full px-4"
      >
        {prompts.map((prompt, i) => (
          <motion.button
            key={i}
            variants={itemVariants}
            onClick={() => onPromptSelect(prompt.text)}
            whileHover={{ scale: 1.02, y: -2 }}
            whileTap={{ scale: 0.98 }}
            className="glass-glossy-sm rounded-xl p-4 text-left hover:border-primary/30 
                       transition-colors group cursor-pointer"
          >
            <prompt.icon className="w-5 h-5 text-primary mb-2 group-hover:scale-110 transition-transform" />
            <span className="text-sm text-foreground">{prompt.text}</span>
          </motion.button>
        ))}
      </motion.div>
    </motion.div>
  );
};
