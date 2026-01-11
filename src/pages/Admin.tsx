import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Shield, Users, FileText, MessageSquare, AlertTriangle, Clock, TrendingUp, RefreshCw } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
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

interface FailedJob {
  id: string;
  document_id: string | null;
  chat_document_id: string | null;
  scope: string;
  status: string;
  attempts: number;
  last_error: string | null;
  next_run_at: string;
  created_at: string;
  user_id: string;
}

interface ProcessingMetrics {
  total_docs: number;
  completed_docs: number;
  failed_docs: number;
  avg_duration_ms: number;
  p50_duration_ms: number;
  p95_duration_ms: number;
}

export default function Admin() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [usageData, setUsageData] = useState<UserUsage[]>([]);
  const [failedJobs, setFailedJobs] = useState<FailedJob[]>([]);
  const [metrics, setMetrics] = useState<ProcessingMetrics | null>(null);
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
      // Load user usage data - use service-level access via edge function in production
      // For now, we'll try to load what we can see
      const { data: usage } = await supabase
        .from('user_usage')
        .select('*')
        .order('messages_today', { ascending: false })
        .limit(50);
      
      if (usage) setUsageData(usage);

      // Load failed/dead jobs
      const { data: jobs } = await supabase
        .from('document_jobs')
        .select('*')
        .in('status', ['failed', 'dead'])
        .order('created_at', { ascending: false })
        .limit(50);
      
      if (jobs) setFailedJobs(jobs as FailedJob[]);

      // Calculate metrics from processing logs
      const { data: logs } = await supabase
        .from('processing_logs')
        .select('duration_ms, event_type')
        .eq('event_type', 'doc_complete')
        .order('created_at', { ascending: false })
        .limit(1000);

      if (logs && logs.length > 0) {
        const durations = logs
          .map(l => l.duration_ms)
          .filter((d): d is number => d !== null)
          .sort((a, b) => a - b);
        
        const { count: totalCount } = await supabase
          .from('processing_logs')
          .select('*', { count: 'exact', head: true });

        const { count: completedCount } = await supabase
          .from('processing_logs')
          .select('*', { count: 'exact', head: true })
          .eq('event_type', 'doc_complete');

        const { count: failedCount } = await supabase
          .from('processing_logs')
          .select('*', { count: 'exact', head: true })
          .eq('event_type', 'doc_fail');

        setMetrics({
          total_docs: totalCount || 0,
          completed_docs: completedCount || 0,
          failed_docs: failedCount || 0,
          avg_duration_ms: durations.length > 0 
            ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
            : 0,
          p50_duration_ms: durations.length > 0 
            ? durations[Math.floor(durations.length * 0.5)]
            : 0,
          p95_duration_ms: durations.length > 0 
            ? durations[Math.floor(durations.length * 0.95)]
            : 0,
        });
      }
    } catch (e) {
      console.error('Failed to load admin data:', e);
      toast.error('Failed to load admin data');
    }
    setRefreshing(false);
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      const { error } = await supabase
        .from('document_jobs')
        .update({
          status: 'queued',
          attempts: 0,
          next_run_at: new Date().toISOString(),
          last_error: null,
        })
        .eq('id', jobId);

      if (error) throw error;
      toast.success('Job re-queued for processing');
      loadAdminData();
    } catch (e) {
      toast.error('Failed to retry job');
    }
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
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 glass border-b">
        <div className="container mx-auto flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate('/')}
              className="rounded-xl"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary/10">
                <Shield className="w-5 h-5 text-primary" />
              </div>
              <h1 className="text-xl font-bold tracking-tight">Admin Dashboard</h1>
            </div>
          </div>
          <Button onClick={loadAdminData} disabled={refreshing} variant="outline">
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8 space-y-8">
        {/* Metrics Cards */}
        {metrics && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid gap-4 md:grid-cols-2 lg:grid-cols-4"
          >
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Documents</CardDescription>
                <CardTitle className="text-3xl">{metrics.total_docs}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <FileText className="h-4 w-4" />
                  Processed all time
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Success Rate</CardDescription>
                <CardTitle className="text-3xl">
                  {metrics.total_docs > 0 
                    ? `${Math.round((metrics.completed_docs / metrics.total_docs) * 100)}%`
                    : 'N/A'}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <TrendingUp className="h-4 w-4" />
                  {metrics.completed_docs} completed, {metrics.failed_docs} failed
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>p50 Latency</CardDescription>
                <CardTitle className="text-3xl">
                  {metrics.p50_duration_ms > 0 
                    ? `${(metrics.p50_duration_ms / 1000).toFixed(1)}s`
                    : 'N/A'}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="h-4 w-4" />
                  Median processing time
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>p95 Latency</CardDescription>
                <CardTitle className="text-3xl">
                  {metrics.p95_duration_ms > 0 
                    ? `${(metrics.p95_duration_ms / 1000).toFixed(1)}s`
                    : 'N/A'}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="h-4 w-4" />
                  95th percentile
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

        {/* Failed Jobs Section */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-destructive" />
                Failed Document Jobs
              </CardTitle>
              <CardDescription>
                Jobs that failed or reached max attempts
              </CardDescription>
            </CardHeader>
            <CardContent>
              {failedJobs.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">No failed jobs 🎉</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Job ID</TableHead>
                      <TableHead>Scope</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Attempts</TableHead>
                      <TableHead>Error</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {failedJobs.map((job) => (
                      <TableRow key={job.id}>
                        <TableCell className="font-mono text-xs">
                          {job.id.slice(0, 8)}...
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{job.scope}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={job.status === 'dead' ? 'destructive' : 'secondary'}>
                            {job.status}
                          </Badge>
                        </TableCell>
                        <TableCell>{job.attempts}/3</TableCell>
                        <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">
                          {job.last_error || 'Unknown error'}
                        </TableCell>
                        <TableCell>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRetryJob(job.id)}
                          >
                            <RefreshCw className="h-3 w-3 mr-1" />
                            Retry
                          </Button>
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
