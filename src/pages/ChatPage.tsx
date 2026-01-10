import { ChatView } from '@/components/chat/ChatView';
import { ThemeToggle } from '@/components/ThemeToggle';

export default function ChatPage() {
  return (
    <div className="h-screen flex flex-col">
      <ChatView />
    </div>
  );
}
