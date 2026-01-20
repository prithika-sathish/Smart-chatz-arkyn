import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Sparkles, Zap, MessageSquare, FileText } from 'lucide-react';
import { ChatInput } from '@/components/chat/ChatInput';
import { UserMenu } from '@/components/UserMenu';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { DEFAULT_MODEL } from '@/lib/models';
import { useProfile } from '@/hooks/useProfile';

const QUICK_PROMPTS = [
  { icon: Zap, label: 'Help me brainstorm', prompt: 'Help me brainstorm ideas for ' },
  { icon: MessageSquare, label: 'Explain something', prompt: 'Explain in simple terms: ' },
  { icon: FileText, label: 'Summarize', prompt: 'Summarize the key points of ' },
];

export default function NewChatPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { profile } = useProfile();
  const [selectedModels, setSelectedModels] = useState<string[]>([DEFAULT_MODEL]);
  const [isLoading, setIsLoading] = useState(false);
  const [suggestedPrompt, setSuggestedPrompt] = useState<string | null>(null);

  // Set default model from profile
  useEffect(() => {
    if (profile?.default_model) {
      setSelectedModels([profile.default_model]);
    }
  }, [profile?.default_model]);

  const handleSend = async (content: string, models: string[], files?: File[]) => {
    if (!user || !content.trim()) return;
    
    // GUARD: Ensure at least one model is selected
    if (!models || models.length === 0) {
      toast.error('Please select at least one model');
      return;
    }

    setIsLoading(true);

    try {
      // ATOMIC: Create chat with ALL required fields explicitly
      const chatId = crypto.randomUUID();
      const { data: chat, error: chatError } = await supabase
        .from('chats')
        .insert({
          id: chatId, // Explicit ID
          user_id: user.id,
          folder_id: null,
          title: content.slice(0, 50) + (content.length > 50 ? '...' : ''),
          default_model: models[0], // First selected model
          models: models, // All selected models (JSONB)
        })
        .select()
        .single();

      if (chatError || !chat) {
        console.error('[NewChatPage] Chat creation failed:', chatError);
        toast.error('Failed to create chat. Please try again.');
        setIsLoading(false);
        return; // DO NOT navigate on failure
      }

      console.log('[NewChatPage] Chat created successfully:', chat.id);

      // Store pending message for ChatView to pick up
      sessionStorage.setItem('pendingMessage', JSON.stringify({
        content,
        models,
        files: files?.map(f => f.name) || [],
      }));

      navigate(`/chat/${chat.id}`);
    } catch (error) {
      console.error('[NewChatPage] Unexpected error:', error);
      toast.error('Something went wrong. Please try again.');
      setIsLoading(false);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="flex items-center justify-between px-4 lg:px-6 py-3 glass-header">
        <SidebarTrigger className="h-9 w-9" />
        <UserMenu />
      </header>

      {/* Main Content - Centered */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 pb-32">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="text-center mb-12"
        >
          <div className="flex items-center justify-center mb-6">
            <motion.div
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="w-20 h-20 rounded-2xl glass-glossy flex items-center justify-center"
            >
              <Sparkles className="w-10 h-10 text-primary" />
            </motion.div>
          </div>
          
          <motion.h1
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-4xl lg:text-5xl font-bold mb-3"
          >
            OnlyChatz
          </motion.h1>
          
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
            className="text-muted-foreground text-lg"
          >
            What would you like to explore today?
          </motion.p>
        </motion.div>

        {/* Quick Prompts */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="flex flex-wrap justify-center gap-2 mb-8 max-w-2xl"
        >
          {QUICK_PROMPTS.map((item, i) => (
            <button
              key={i}
              onClick={() => setSuggestedPrompt(item.prompt)}
              className="flex items-center gap-2 px-4 py-2 rounded-full glass-glossy-sm text-sm hover:bg-muted/50 transition-colors"
            >
              <item.icon className="w-4 h-4 text-primary" />
              {item.label}
            </button>
          ))}
        </motion.div>

        {/* Chat Input - Centered */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="w-full max-w-3xl"
        >
          <ChatInput
            onSend={handleSend}
            isLoading={isLoading}
            isStreaming={false}
            selectedModels={selectedModels}
            onModelsChange={setSelectedModels}
            suggestedPrompt={suggestedPrompt}
            onSuggestedPromptUsed={() => setSuggestedPrompt(null)}
            centered
          />
        </motion.div>
      </main>
    </div>
  );
}
