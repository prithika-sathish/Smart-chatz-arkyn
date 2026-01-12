import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Shield, Users, FileText, MessageSquare, ArrowLeft, RefreshCw } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { toast } from 'sonner';

interface UserUsage {
  id: string;
  user_id: string;
  messages_today: number;
  doc_uploads_today: number;
  doc_processing_today: number;
  messages_limit: number;
  doc_uploads_limit: number;
  doc_processing_limit: number;
  last_reset_date: string;
}

interface DocumentStats {
  total_docs: number;
  total_chats: number;
  total_messages: number;
}

export default function Admin() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [usageData, setUsageData] = useState<UserUsage[]>([]);
  const [stats, setStats] = useState<DocumentStats | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    checkAdminStatus();
  }, [user]);

  const checkAdminStatus = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }

    try {
      const { data, error } = await supabase.rpc('is_admin', { p_user_id: user.id });
      
      if (error) {
        console.error('Error checking admin status:', error);
        setIsAdmin(false);
      } else {
        setIsAdmin(data === true);
        if (data === true) {
          loadAdminData();
        }
      }
    } catch (e) {
      console.error('Admin check failed:', e);
      setIsAdmin(false);
    }
    setLoading(false);
  };

  const loadAdminData = async () => {
    setRefreshing(true);
    try {
      // Load user usage data
      const { data: usage } = await supabase
        .from('user_usage')
        .select('*')
        .order('messages_today', { ascending: false })
        .limit(50);
      
      if (usage) setUsageData(usage);

      // Get document and chat counts
      const { count: docCount } = await supabase
        .from('documents')
        .select('*', { count: 'exact', head: true });

      const { count: chatCount } = await supabase
        .from('chats')
        .select('*', { count: 'exact', head: true });

      const { count: msgCount } = await supabase
        .from('messages')
        .select('*', { count: 'exact', head: true });

      setStats({
        total_docs: docCount || 0,
        total_chats: chatCount || 0,
        total_messages: msgCount || 0,
      });
    } catch (e) {
      console.error('Failed to load admin data:', e);
      toast.error('Failed to load admin data');
    }
    setRefreshing(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center space-y-4">
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-4 w-32 mx-auto" />
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-destructive" />
              Access Denied
            </CardTitle>
            <CardDescription>
              You don't have permission to access the admin dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => navigate('/')} variant="outline" className="w-full">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Return to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-50 glass-header">
        <div className="flex items-center justify-between px-4 lg:px-6 py-3">
          <div className="flex items-center gap-3">
            <SidebarTrigger className="h-9 w-9" />
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-primary/10">
                <Shield className="w-4 h-4 text-primary" />
              </div>
              <h1 className="text-lg font-semibold">Admin Dashboard</h1>
            </div>
          </div>
          <Button onClick={loadAdminData} disabled={refreshing} variant="outline" size="sm">
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </header>

      <main className="flex-1 px-4 lg:px-6 py-6 space-y-8 overflow-y-auto">
        {/* Stats Cards */}
        {stats && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid gap-4 md:grid-cols-3"
          >
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Documents</CardDescription>
                <CardTitle className="text-3xl">{stats.total_docs}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <FileText className="h-4 w-4" />
                  Folder documents
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Chats</CardDescription>
                <CardTitle className="text-3xl">{stats.total_chats}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <MessageSquare className="h-4 w-4" />
                  Conversations
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Messages</CardDescription>
                <CardTitle className="text-3xl">{stats.total_messages}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Users className="h-4 w-4" />
                  All user messages
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* User Usage Section */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                User Usage Today
              </CardTitle>
              <CardDescription>
                Daily usage counters for all users
              </CardDescription>
            </CardHeader>
            <CardContent>
              {usageData.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">No usage data available</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User ID</TableHead>
                      <TableHead>Messages</TableHead>
                      <TableHead>Uploads</TableHead>
                      <TableHead>Processing</TableHead>
                      <TableHead>Last Reset</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {usageData.map((usage) => (
                      <TableRow key={usage.id}>
                        <TableCell className="font-mono text-xs">
                          {usage.user_id.slice(0, 8)}...
                        </TableCell>
                        <TableCell>
                          <span className={usage.messages_today >= usage.messages_limit ? 'text-destructive font-medium' : ''}>
                            {usage.messages_today}/{usage.messages_limit}
                          </span>
                        </TableCell>
                        <TableCell>
                          {usage.doc_uploads_today}/{usage.doc_uploads_limit}
                        </TableCell>
                        <TableCell>
                          {usage.doc_processing_today}/{usage.doc_processing_limit}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {usage.last_reset_date}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </main>
    </div>
  );
}