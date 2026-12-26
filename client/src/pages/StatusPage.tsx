import { useState, useEffect, useCallback } from 'react';
import { Link } from '@tanstack/react-router';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  Server,
  Mail,
  Database,
  HardDrive,
  Layers,
  ArrowLeft,
  AlertTriangle,
} from 'lucide-react';
import { apiClient } from '@/services/api';
import { useWorkspace } from '@/context/Workspace';
import { Button } from '@/components/ui/button';
import { MarketingHeader } from '@/components/marketing/MarketingHeader';
import { MarketingFooter } from '@/components/marketing/MarketingFooter';
import type { ThemePreference } from '@/lib/theme';

interface HealthData {
  status: string;
  uptimeSeconds?: number;
  version?: string;
  timestamp?: string;
  services?: Record<string, boolean>;
}

export function StatusPage() {
  const ws = useWorkspace() as any;
  const user = ws?.user;
  const theme = (ws?.theme || 'system') as ThemePreference;
  const setTheme = (next: ThemePreference) => ws?.setTheme?.(next);

  const [healthData, setHealthData] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [emailStatus, setEmailStatus] = useState<{ success: boolean; message: string } | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const fetchHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.getHealth();
      setHealthData(response.data);
    } catch (err: any) {
      setError(err);
      if (err?.details && err.details[0]) {
        setHealthData(err.details[0]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHealth();
  }, [fetchHealth]);

  const handleSendTestEmail = async () => {
    if (!import.meta.env.DEV) return;
    setSendingEmail(true);
    setEmailStatus(null);
    try {
      const res = await apiClient.post('/dev' + '/test-email', {
        to: 'dev.verification@agree2met.local',
        subject: 'Queue Verification',
      });
      setEmailStatus({
        success: true,
        message: `Test email enqueued. Job ID: ${res.data?.jobId || 'dev-job'}.`,
      });
    } catch (err: any) {
      setEmailStatus({
        success: false,
        message: err?.message || 'Failed to enqueue test email',
      });
    } finally {
      setSendingEmail(false);
    }
  };

  const isHealthy = healthData?.status === 'healthy';

  const getServiceIcon = (name: string) => {
    switch (name.toLowerCase()) {
      case 'database':
        return <Database className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
      case 'redis':
        return <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
      case 'storage':
        return <HardDrive className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
      case 'smtp':
        return <Mail className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
      default:
        return <Server className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
    }
  };

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col">
      <MarketingHeader
        isAuthenticated={Boolean(user)}
        registrationMode="open"
        theme={theme}
        onSelectTheme={setTheme}
      />

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 sm:py-16 space-y-6">
        <Link
          to={user ? '/app' : '/'}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {user ? 'Return to dashboard' : 'Back to Agree2Met'}
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-foreground">
              System status
            </h1>
            <p className="text-[14px] text-muted-foreground">
              Live service health for the Agree2Met API and core dependencies.
            </p>
          </div>
          <Button variant="outline" size="sm" loading={loading} onClick={() => void fetchHealth()} className="bg-surface">
            {!loading && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            {loading ? 'Checking…' : 'Refresh status'}
          </Button>
        </div>

        {error && !healthData && (
          <div
            role="alert"
            className="rounded-xl border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] p-5 space-y-1.5"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--danger)]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Unable to reach the status endpoint
            </div>
            <p className="text-[13px] text-[var(--danger)]/90">
              {error.message || 'The API health check did not respond. Please try again shortly.'}
            </p>
          </div>
        )}

        {loading && !healthData && (
          <div className="rounded-xl border border-border bg-surface p-12 text-center text-sm text-muted-foreground">
            Checking core service dependencies…
          </div>
        )}

        {healthData && (
          <div className="space-y-6">
            <section className="rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Overall system state</h2>
                  {healthData.uptimeSeconds !== undefined && (
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                      Uptime: {healthData.uptimeSeconds}s · Version: {healthData.version || '1.0.0'}
                    </p>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                    isHealthy
                      ? 'bg-[var(--success-bg)] text-[var(--success)]'
                      : 'bg-[var(--danger-bg)] text-[var(--danger)]'
                  }`}
                >
                  {isHealthy ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {healthData.status}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries(healthData.services || {}).map(([service, status]) => (
                  <div
                    key={service}
                    className="rounded-lg border border-border bg-background/60 p-4 space-y-2"
                  >
                    <div className="flex items-center gap-2 text-sm font-medium capitalize text-foreground">
                      {getServiceIcon(service)}
                      <span>{service}</span>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                        status ? 'text-[var(--success)]' : 'text-[var(--danger)]'
                      }`}
                    >
                      {status ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {status ? 'Connected' : 'Unavailable'}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {import.meta.env.DEV && (
              <section className="rounded-xl border border-dashed border-border-strong bg-subtle/40 p-5 space-y-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Development queue &amp; email check
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Visible in local development builds only.
                  </p>
                </div>
                <Button size="sm" variant="outline" loading={sendingEmail} onClick={handleSendTestEmail} className="bg-surface">
                  {!sendingEmail && <Mail className="h-3.5 w-3.5" aria-hidden="true" />}
                  {sendingEmail ? 'Enqueuing…' : 'Send test verification email'}
                </Button>
                {emailStatus && (
                  <div
                    role="status"
                    className={`rounded-md px-3 py-2 text-xs ${
                      emailStatus.success
                        ? 'bg-[var(--success-bg)] text-[var(--success)]'
                        : 'bg-[var(--danger-bg)] text-[var(--danger)]'
                    }`}
                  >
                    {emailStatus.message}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      <MarketingFooter isAuthenticated={Boolean(user)} registrationMode="open" />
    </div>
  );
}
