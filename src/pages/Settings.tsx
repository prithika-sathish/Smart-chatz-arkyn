import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Key, BarChart3, Cpu, User, Moon, Sun, Monitor, LogOut, Check, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectGroup, SelectLabel } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useProfile } from '@/hooks/useProfile';
import { useUsageHistory } from '@/hooks/useUsageHistory';
import { AI_MODELS, getProviderColor, getProviderName } from '@/lib/models';
import { cn } from '@/lib/utils';

const API_KEYS_CONFIG = [
  { id: 'OPENAI_API_KEY', name: 'OpenAI', description: 'GPT-4o, GPT-4o-mini, o1 models' },
  { id: 'GEMINI_API_KEY', name: 'Google (Gemini)', description: 'Gemini 2.0 Flash, Gemini Pro models' },
  { id: 'GROK_API_KEY', name: 'xAI (Grok)', description: 'Grok 3, Grok 3 Mini models' },
  { id: 'PERPLEXITY_API_KEY', name: 'Perplexity', description: 'Sonar, Sonar Pro models' },
];

const Settings = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const { profile, loading: profileLoading, updateProfile } = useProfile();
  const { stats, loading: statsLoading } = useUsageHistory();
  
  const [fullName, setFullName] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Initialize form values when profile loads
  useState(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setSelectedModel(profile.default_model || 'google/gemini-3-flash-preview');
    }
  });

  const getInitials = () => {
    if (profile?.full_name) {
      return profile.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    }
    if (user?.email) return user.email.charAt(0).toUpperCase();
    return 'U';
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);
    await updateProfile({ full_name: fullName });
    setIsSaving(false);
  };

  const handleSaveModel = async () => {
    setIsSaving(true);
    await updateProfile({ default_model: selectedModel });
    setIsSaving(false);
  };

  const handleThemeChange = async (newTheme: string) => {
    setTheme(newTheme as 'light' | 'dark' | 'system');
    await updateProfile({ theme: newTheme });
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  const formatNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
  };

  const getModelDisplayName = (modelId: string) => {
    const model = AI_MODELS.find(m => m.id === modelId);
    return model?.name || modelId;
  };

  // Group models by provider
  const modelsByProvider = AI_MODELS.reduce((acc, model) => {
    if (!acc[model.provider]) {
      acc[model.provider] = [];
    }
    acc[model.provider].push(model);
    return acc;
  }, {} as Record<string, typeof AI_MODELS>);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border/50 bg-background/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <h1 className="text-xl font-semibold">Settings</h1>
          </div>
          <Avatar className="h-10 w-10 rounded-xl">
            <AvatarImage src={user?.user_metadata?.avatar_url} />
            <AvatarFallback className="rounded-xl bg-primary/10 text-primary font-medium">
              {getInitials()}
            </AvatarFallback>
          </Avatar>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-4xl mx-auto px-4 py-8">
        <Tabs defaultValue="api-keys" className="space-y-6">
          <TabsList className="grid w-full grid-cols-4 h-auto p-1">
            <TabsTrigger value="api-keys" className="flex items-center gap-2 py-2.5">
              <Key className="h-4 w-4" />
              <span className="hidden sm:inline">API Keys</span>
            </TabsTrigger>
            <TabsTrigger value="usage" className="flex items-center gap-2 py-2.5">
              <BarChart3 className="h-4 w-4" />
              <span className="hidden sm:inline">Usage</span>
            </TabsTrigger>
            <TabsTrigger value="models" className="flex items-center gap-2 py-2.5">
              <Cpu className="h-4 w-4" />
              <span className="hidden sm:inline">Models</span>
            </TabsTrigger>
            <TabsTrigger value="account" className="flex items-center gap-2 py-2.5">
              <User className="h-4 w-4" />
              <span className="hidden sm:inline">Account</span>
            </TabsTrigger>
          </TabsList>

          {/* API Keys Tab */}
          <TabsContent value="api-keys" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>API Keys</CardTitle>
                <CardDescription>
                  Manage your AI provider API keys. These keys are securely stored and used to access various AI models.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {API_KEYS_CONFIG.map((config) => (
                  <div key={config.id} className="flex items-center justify-between p-4 rounded-lg border border-border bg-muted/30">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{config.name}</span>
                        <Badge variant="secondary" className="text-xs">
                          Configured
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{config.description}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                        ••••••••
                      </code>
                      <Button variant="outline" size="sm" disabled>
                        <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                        Manage
                      </Button>
                    </div>
                  </div>
                ))}
                <div className="pt-2 text-sm text-muted-foreground">
                  <p>
                    API keys are managed through Lovable Cloud for enhanced security. 
                    Keys are never exposed in your codebase.
                  </p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Usage History Tab */}
          <TabsContent value="usage" className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Total Messages</CardDescription>
                  <CardTitle className="text-3xl">{formatNumber(stats.totalMessages)}</CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Total Tokens</CardDescription>
                  <CardTitle className="text-3xl">{formatNumber(stats.totalTokens)}</CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Most Used Model</CardDescription>
                  <CardTitle className="text-lg truncate">
                    {stats.mostUsedModel ? getModelDisplayName(stats.mostUsedModel) : 'N/A'}
                  </CardTitle>
                </CardHeader>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Usage History</CardTitle>
                <CardDescription>Daily breakdown of your AI usage by model</CardDescription>
              </CardHeader>
              <CardContent>
                {statsLoading ? (
                  <div className="text-center py-8 text-muted-foreground">Loading usage data...</div>
                ) : stats.dailyUsage.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    No usage data yet. Start chatting to see your usage history.
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Model</TableHead>
                        <TableHead className="text-right">Messages</TableHead>
                        <TableHead className="text-right">Tokens</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {stats.dailyUsage.slice(0, 20).map((record, index) => (
                        <TableRow key={index}>
                          <TableCell className="font-medium">{record.date}</TableCell>
                          <TableCell>
                            <span className="text-sm">{getModelDisplayName(record.model)}</span>
                          </TableCell>
                          <TableCell className="text-right">{record.messageCount}</TableCell>
                          <TableCell className="text-right">{formatNumber(record.tokensUsed)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Default Model Tab */}
          <TabsContent value="models" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Default Model</CardTitle>
                <CardDescription>
                  Choose the AI model that will be selected by default when you start a new chat.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label>Current Default</Label>
                  <Select
                    value={selectedModel || profile?.default_model || 'google/gemini-3-flash-preview'}
                    onValueChange={setSelectedModel}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select a model" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(modelsByProvider).map(([provider, models]) => (
                        <SelectGroup key={provider}>
                          <SelectLabel className={getProviderColor(provider)}>
                            {getProviderName(provider)}
                          </SelectLabel>
                          {models.map((model) => (
                            <SelectItem key={model.id} value={model.id}>
                              <div className="flex items-center gap-2">
                                <span className={cn("w-2 h-2 rounded-full", getProviderColor(model.provider).replace('text-', 'bg-'))} />
                                <span>{model.name}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {selectedModel && (
                  <div className="p-4 rounded-lg border border-border bg-muted/30">
                    <div className="flex items-center gap-2 mb-2">
                      <span className={cn("w-3 h-3 rounded-full", getProviderColor(AI_MODELS.find(m => m.id === selectedModel)?.provider || '').replace('text-', 'bg-'))} />
                      <span className="font-medium">{getModelDisplayName(selectedModel)}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {AI_MODELS.find(m => m.id === selectedModel)?.description}
                    </p>
                  </div>
                )}

                <Button onClick={handleSaveModel} disabled={isSaving}>
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Account Tab */}
          <TabsContent value="account" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Profile</CardTitle>
                <CardDescription>Manage your account information</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center gap-4">
                  <Avatar className="h-20 w-20 rounded-xl">
                    <AvatarImage src={user?.user_metadata?.avatar_url} />
                    <AvatarFallback className="rounded-xl bg-primary/10 text-primary text-2xl font-medium">
                      {getInitials()}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="font-medium">{profile?.full_name || 'User'}</p>
                    <p className="text-sm text-muted-foreground">{user?.email}</p>
                  </div>
                </div>

                <Separator />

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="fullName">Full Name</Label>
                    <Input
                      id="fullName"
                      value={fullName || profile?.full_name || ''}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your name"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input value={user?.email || ''} disabled className="bg-muted" />
                    <p className="text-xs text-muted-foreground">Email cannot be changed</p>
                  </div>

                  <Button onClick={handleSaveProfile} disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save Profile'}
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>Customize how the app looks</CardDescription>
              </CardHeader>
              <CardContent>
                <RadioGroup
                  value={theme}
                  onValueChange={handleThemeChange}
                  className="grid grid-cols-3 gap-4"
                >
                  <Label
                    htmlFor="light"
                    className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                      theme === 'light' ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'
                    }`}
                  >
                    <RadioGroupItem value="light" id="light" className="sr-only" />
                    <Sun className="h-6 w-6" />
                    <span className="text-sm font-medium">Light</span>
                    {theme === 'light' && <Check className="h-4 w-4 text-primary" />}
                  </Label>
                  <Label
                    htmlFor="dark"
                    className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                      theme === 'dark' ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'
                    }`}
                  >
                    <RadioGroupItem value="dark" id="dark" className="sr-only" />
                    <Moon className="h-6 w-6" />
                    <span className="text-sm font-medium">Dark</span>
                    {theme === 'dark' && <Check className="h-4 w-4 text-primary" />}
                  </Label>
                  <Label
                    htmlFor="system"
                    className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                      theme === 'system' ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'
                    }`}
                  >
                    <RadioGroupItem value="system" id="system" className="sr-only" />
                    <Monitor className="h-6 w-6" />
                    <span className="text-sm font-medium">System</span>
                    {theme === 'system' && <Check className="h-4 w-4 text-primary" />}
                  </Label>
                </RadioGroup>
              </CardContent>
            </Card>

            <Card className="border-destructive/50">
              <CardHeader>
                <CardTitle>Sign Out</CardTitle>
                <CardDescription>Sign out of your account on this device</CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="destructive" onClick={handleSignOut}>
                  <LogOut className="h-4 w-4 mr-2" />
                  Sign Out
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
};

export default Settings;
