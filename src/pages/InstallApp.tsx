import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Download, Smartphone, Share, MoreVertical, Plus, Check, Sparkles, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function InstallApp() {
  const navigate = useNavigate();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    // Check if already installed
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    // Detect platform
    const userAgent = navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));

    // Listen for install prompt
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    
    if (outcome === 'accepted') {
      setIsInstalled(true);
    }
    setDeferredPrompt(null);
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="flex items-center gap-3 px-4 py-4 glass-header">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => navigate(-1)}
          className="h-9 w-9 rounded-xl"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="font-semibold">Install App</h1>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        {isInstalled ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="space-y-6"
          >
            <div className="w-20 h-20 rounded-2xl bg-primary/20 flex items-center justify-center mx-auto">
              <Check className="w-10 h-10 text-primary" />
            </div>
            <div>
              <h2 className="text-2xl font-bold mb-2">Already Installed!</h2>
              <p className="text-muted-foreground">
                OnlyChatz is installed on your device. Open it from your home screen.
              </p>
            </div>
            <Button onClick={() => navigate('/')} className="rounded-xl">
              Back to App
            </Button>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8 max-w-md"
          >
            {/* App Icon */}
            <div className="w-24 h-24 rounded-3xl glass-glossy flex items-center justify-center mx-auto shadow-xl">
              <Sparkles className="w-12 h-12 text-primary" />
            </div>

            <div>
              <h2 className="text-3xl font-bold mb-3">Install OnlyChatz</h2>
              <p className="text-muted-foreground">
                Add to your home screen for the best experience. Works offline and loads instantly.
              </p>
            </div>

            {/* Install Button (Android/Desktop with prompt) */}
            {deferredPrompt && (
              <Button
                onClick={handleInstallClick}
                size="lg"
                className="w-full rounded-xl h-14 text-lg gap-3"
              >
                <Download className="w-5 h-5" />
                Install Now
              </Button>
            )}

            {/* iOS Instructions */}
            {isIOS && !deferredPrompt && (
              <div className="glass-glossy rounded-2xl p-6 text-left space-y-4">
                <h3 className="font-semibold flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-primary" />
                  Install on iPhone/iPad
                </h3>
                <ol className="space-y-4 text-sm">
                  <li className="flex items-start gap-3">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold shrink-0">1</span>
                    <span>
                      Tap the <Share className="w-4 h-4 inline mx-1" /> Share button in Safari
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold shrink-0">2</span>
                    <span>
                      Scroll down and tap <Plus className="w-4 h-4 inline mx-1" /> "Add to Home Screen"
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold shrink-0">3</span>
                    <span>Tap "Add" to install</span>
                  </li>
                </ol>
              </div>
            )}

            {/* Android Instructions (fallback if no prompt) */}
            {isAndroid && !deferredPrompt && (
              <div className="glass-glossy rounded-2xl p-6 text-left space-y-4">
                <h3 className="font-semibold flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-primary" />
                  Install on Android
                </h3>
                <ol className="space-y-4 text-sm">
                  <li className="flex items-start gap-3">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold shrink-0">1</span>
                    <span>
                      Tap the <MoreVertical className="w-4 h-4 inline mx-1" /> menu button in Chrome
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold shrink-0">2</span>
                    <span>Tap "Add to Home screen" or "Install app"</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold shrink-0">3</span>
                    <span>Tap "Install" to confirm</span>
                  </li>
                </ol>
              </div>
            )}

            {/* Desktop fallback */}
            {!isIOS && !isAndroid && !deferredPrompt && (
              <div className="glass-glossy rounded-2xl p-6 text-left space-y-4">
                <h3 className="font-semibold flex items-center gap-2">
                  <Download className="w-5 h-5 text-primary" />
                  Install on Desktop
                </h3>
                <p className="text-sm text-muted-foreground">
                  Look for the install icon in your browser's address bar, or use the browser menu to install this app.
                </p>
              </div>
            )}

            {/* Features */}
            <div className="grid grid-cols-3 gap-4 pt-4">
              {[
                { label: 'Offline', desc: 'Works anywhere' },
                { label: 'Fast', desc: 'Instant loading' },
                { label: 'Native', desc: 'Full screen' },
              ].map((feature) => (
                <div key={feature.label} className="text-center">
                  <div className="text-sm font-medium">{feature.label}</div>
                  <div className="text-xs text-muted-foreground">{feature.desc}</div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </main>
    </div>
  );
}
