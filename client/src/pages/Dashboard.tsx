import { useState, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Files,
  CheckCircle2,
  Activity,
  PenLine,
  Clock3,
  FileEdit,
  Download,
  Plus,
  ArrowUpRight,
  CalendarDays,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { usePermissions } from '@/hooks/usePermissions';
import {
  useDashboardStatsQuery,
  useDashboardDeadlinesQuery,
  useDashboardRecentQuery,
  useDashboardActivityQuery,
  useAnalyticsOverviewQuery,
} from '@/hooks/useDashboardData';
import { isServiceReal } from '@/services/serviceMode';
import { analyticsService } from '@/services/analyticsService';
import { stats as mockStats, download as mockDownload } from '@/services/mock';
import { isAuthRequiredError } from '@/lib/redirect';
import {
  ANALYTICS_RANGE_OPTIONS,
  buildAnalyticsQueryParams,
  buildDemoCategoryDistribution,
  buildDemoStatusDistribution,
  buildDemoTimeSeries,
  extractDraftCount,
  formatDeltaPercent,
  triggerCsvBlobDownload,
  type AnalyticsRangeKey,
} from '@/lib/analyticsHelpers';
import { Button } from '@/components/ui/button';
import { SessionRequiredState } from '@/components/demo/RequireAuth';
import { MetricCard } from '@/components/dashboard/MetricCard';
import { ActivityTrendChart } from '@/components/dashboard/ActivityTrendChart';
import { StatusDistributionChart } from '@/components/dashboard/StatusDistributionChart';
import { CategoryVolumeChart } from '@/components/dashboard/CategoryVolumeChart';
import { NeedsAttentionPanel } from '@/components/dashboard/NeedsAttentionPanel';
import { RecentAgreementsPanel, type RecentAgreementRow } from '@/components/dashboard/RecentAgreementsPanel';
import { UpcomingDeadlinesPanel, type DashboardDeadlineItem } from '@/components/dashboard/UpcomingDeadlinesPanel';
import { LatestActivityPanel, type ActivityListItem } from '@/components/dashboard/LatestActivityPanel';
import { QuickActionsStrip } from '@/components/dashboard/QuickActionsStrip';
import { cn } from '@/lib/utils';

export function Dashboard() {
  const ws = useWorkspace() as any;
  const { data, user, profile, toast, setAiDrawerOpen } = ws;
  const permissions = usePermissions();

  const isRealDashboard = isServiceReal('dashboard');
  const isRealAnalytics = isServiceReal('analytics');
  const userId = user?.id || null;
  const orgId = data?.org || null;

  const [rangeKey, setRangeKey] = useState<AnalyticsRangeKey>('30d');
  const [exporting, setExporting] = useState(false);

  const queryCtx = { userId, orgId, enabled: isRealDashboard };
  const statsQuery = useDashboardStatsQuery(queryCtx);
  const deadlinesQuery = useDashboardDeadlinesQuery(queryCtx, 30);
  const recentQuery = useDashboardRecentQuery(queryCtx, 6);
  const activityQuery = useDashboardActivityQuery(queryCtx, 6);
  const analyticsQuery = useAnalyticsOverviewQuery(
    { userId, orgId, enabled: isRealAnalytics },
    rangeKey,
  );

  // Explicit demo-mode dataset (never used as fallback in real mode)
  const demoAgreements = useMemo(() => {
    if (isRealDashboard) return [];
    return (data?.agreements || []).filter((a: any) => a.org === orgId && !a.archived);
  }, [isRealDashboard, data?.agreements, orgId]);

  const demoMetrics = useMemo(
    () => (isRealDashboard ? null : mockStats(demoAgreements)),
    [isRealDashboard, demoAgreements],
  );

  const demoSeries = useMemo(
    () => (isRealAnalytics ? [] : buildDemoTimeSeries(demoAgreements, rangeKey)),
    [isRealAnalytics, demoAgreements, rangeKey],
  );

  const demoStatusDist = useMemo(
    () => (isRealAnalytics ? [] : buildDemoStatusDistribution(demoAgreements)),
    [isRealAnalytics, demoAgreements],
  );

  const demoCategoryDist = useMemo(
    () => (isRealAnalytics ? [] : buildDemoCategoryDistribution(demoAgreements)),
    [isRealAnalytics, demoAgreements],
  );

  // Check if primary dashboard requests returned 401 auth-required
  const authError =
    (isRealDashboard && statsQuery.error && isAuthRequiredError(statsQuery.error)) ||
    (isRealDashboard && recentQuery.error && isAuthRequiredError(recentQuery.error));

  if (authError) {
    return <SessionRequiredState redirectTo="/app" />;
  }

  const firstName = (
    profile?.display_name ||
    user?.user_metadata?.display_name ||
    user?.name ||
    (isRealDashboard ? '' : data?.profile?.name) ||
    'there'
  ).split(' ')[0];

  const activeRange =
    ANALYTICS_RANGE_OPTIONS.find((opt) => opt.key === rangeKey) ?? ANALYTICS_RANGE_OPTIONS[1]!;

  // Resolved real-vs-demo KPI values (never convert real API errors to 0)
  const statsError = isRealDashboard && statsQuery.isError;
  const statsLoading = isRealDashboard && statsQuery.isLoading;
  const realStats = statsQuery.data;

  const totalCount = isRealDashboard ? (realStats?.total ?? null) : (demoMetrics?.total ?? 0);
  const completedCount = isRealDashboard
    ? (realStats?.completed ?? null)
    : (demoMetrics?.completed ?? 0);
  const runningCount = isRealDashboard
    ? (realStats?.running ?? null)
    : (demoMetrics?.running ?? 0);
  const pendingCount = isRealDashboard
    ? (realStats?.pendingSignatures ?? null)
    : (demoMetrics?.pending ?? 0);
  const expiredCount = isRealDashboard
    ? (realStats?.expired ?? null)
    : (demoMetrics?.expired ?? 0);
  const completionRate = isRealDashboard
    ? (realStats?.completionRate ?? null)
    : (demoMetrics?.rate ?? 0);

  const activeStatusDist = isRealAnalytics
    ? analyticsQuery.data?.statusDistribution || []
    : demoStatusDist;

  const draftCount = isRealAnalytics
    ? extractDraftCount(analyticsQuery.data?.statusDistribution)
    : extractDraftCount(demoStatusDist);

  // Recent agreements strictly mapped from real backend (zero hardcoded $25k / 2026-12-31)
  const recentRows: RecentAgreementRow[] = isRealDashboard
    ? (recentQuery.data || []).map((a: any) => ({
        id: a.id,
        referenceNumber: a.referenceNumber || a.id,
        title: a.title,
        status: a.status,
        categoryName: a.category?.name,
        parties: (a.parties || []).map((p: any) => ({
          name: p.name || p.companyName || p.email || 'Party',
          email: p.email,
        })),
        totalSignersCount: a.totalSignersCount,
        completedSignersCount: a.completedSignersCount,
        createdAt: a.createdAt,
        expirationDate: a.expirationDate,
      }))
    : demoAgreements.slice(0, 6).map((a: any) => ({
        id: a.id,
        referenceNumber: a.referenceNumber || a.id,
        title: a.title,
        status: a.status,
        categoryName: a.category,
        parties: (a.parties || []).map((p: any) => ({ name: p.name || 'Party', email: p.email })),
        createdAt: a.created,
        expirationDate: a.deadline,
      }));

  // Deadlines mapped cleanly with relative day math
  const deadlineItems: DashboardDeadlineItem[] = isRealDashboard
    ? (deadlinesQuery.data || []).map((d) => ({
        id: d.id,
        title: d.title,
        subtitle: d.categoryName,
        expirationDate: d.expirationDate,
        daysRemaining: d.daysRemaining,
        status: d.status,
      }))
    : demoAgreements
        .filter((a: any) =>
          ['Awaiting Signatures', 'Partially Signed', 'Sent', 'Pending Review'].includes(a.status),
        )
        .map((a: any) => {
          const target = new Date(`${a.deadline}T00:00:00Z`);
          const now = new Date();
          const diffDays = Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
          return {
            id: a.id,
            title: a.title,
            subtitle: a.client || a.category,
            expirationDate: a.deadline,
            daysRemaining: Number.isFinite(diffDays) ? diffDays : 0,
            status: a.status,
          };
        })
        .sort((a: DashboardDeadlineItem, b: DashboardDeadlineItem) => a.daysRemaining - b.daysRemaining)
        .slice(0, 4);

  const expiringSoonCount = isRealDashboard
    ? deadlinesQuery.isError
      ? null
      : (deadlinesQuery.data || []).filter((d) => d.daysRemaining <= 7).length
    : deadlineItems.filter((d) => d.daysRemaining <= 7).length;

  const activityItems: ActivityListItem[] = isRealDashboard
    ? (activityQuery.data?.data || []).map((act) => ({
        id: act.id,
        actorName: act.actor?.name || 'System',
        actorAvatarUrl: act.actor?.avatarUrl,
        summary: act.summary,
        timestamp: act.createdAt,
      }))
    : (data?.notifications || []).slice(0, 5).map((n: any, idx: number) => ({
        id: n.id,
        actorName: idx === 1 ? 'Sarah Chen' : 'Alex Morgan',
        summary: n.title,
        subtitle: n.text,
      }));

  const handleExportReport = async () => {
    if (isRealAnalytics) {
      setExporting(true);
      try {
        const params = buildAnalyticsQueryParams(rangeKey);
        const blob = await analyticsService.exportCsv({ from: params.from, to: params.to }, orgId || undefined);
        triggerCsvBlobDownload(
          blob,
          `agree2met-dashboard-report-${new Date().toISOString().split('T')[0]}.csv`,
        );
        toast?.('Report exported successfully.');
      } catch {
        toast?.('Failed to export report.');
      } finally {
        setExporting(false);
      }
      return;
    }
    mockDownload(
      'workspace-summary.csv',
      `Metric,Value\nTotal,${totalCount ?? 0}\nCompleted,${completedCount ?? 0}\nIn progress,${runningCount ?? 0}\nPending signatures,${pendingCount ?? 0}\nExpired,${expiredCount ?? 0}`,
      'text/csv',
    );
  };

  const handleRefreshAll = () => {
    if (isRealDashboard) {
      void statsQuery.refetch();
      void deadlinesQuery.refetch();
      void recentQuery.refetch();
      void activityQuery.refetch();
    }
    if (isRealAnalytics) {
      void analyticsQuery.refetch();
    }
  };

  const isRefreshing =
    statsQuery.isFetching ||
    deadlinesQuery.isFetching ||
    recentQuery.isFetching ||
    activityQuery.isFetching ||
    analyticsQuery.isFetching;

  const canCreate = permissions.canWrite;
  const canManageTeam = permissions.canManage;

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6 overflow-x-clip px-4 py-6 sm:px-6 lg:px-8">
      {/* Workspace Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-foreground leading-tight sm:text-[26px]">
              Good morning, {firstName}
            </h1>
            {!isRealDashboard && (
              <span className="rounded border border-border bg-subtle px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Demo workspace
              </span>
            )}
          </div>
          <p className="text-[13px] text-muted-foreground">
            {data?.orgName ? `${data.orgName} · ` : ''}
            {isRealDashboard
              ? 'Live workspace metrics, deadlines, and recent agreement activity.'
              : 'Local preview of your agreement pipeline, lifecycle health, and deadlines.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date Range Segmented Control */}
          <div
            role="group"
            aria-label="Activity chart date range"
            className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5"
          >
            {ANALYTICS_RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={rangeKey === opt.key}
                onClick={() => setRangeKey(opt.key)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  rangeKey === opt.key
                    ? 'bg-[var(--accent)] text-[var(--primary)] shadow-[var(--shadow-xs)]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          {isRealDashboard && (
            <Button
              variant="outline"
              size="icon"
              onClick={handleRefreshAll}
              disabled={isRefreshing}
              aria-label="Refresh dashboard"
              className="h-8 w-8 bg-surface"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')}
                aria-hidden="true"
              />
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportReport}
            loading={exporting}
            className="bg-surface"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export report
          </Button>

          {canCreate && (
            <Button asChild size="sm">
              <Link to="/app/new">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New agreement
              </Link>
            </Button>
          )}
        </div>
      </header>

      {/* KPI Metrics Grid (6 real-data cards — balanced 3x2 on desktop so zero labels truncate) */}
      <section aria-label="Workspace key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          label="Total agreements"
          value={totalCount}
          icon={Files}
          accent="primary"
          loading={statsLoading}
          error={statsError}
          delta={isRealDashboard ? realStats?.deltas?.total : null}
          deltaLabel={
            isRealDashboard
              ? formatDeltaPercent(realStats?.deltas?.total)
              : `${data?.categories?.length || 0} categories`
          }
          definition="All non-archived agreements created in this organization across lifecycle statuses."
          href="/app/agreements"
        />
        <MetricCard
          label="Drafts"
          value={draftCount}
          icon={FileEdit}
          loading={isRealAnalytics && analyticsQuery.isLoading}
          error={isRealAnalytics && analyticsQuery.isError}
          footnote={`In ${activeRange.label.toLowerCase()}`}
          definition="Agreements in DRAFT status created within the selected period."
          href="/app/agreements"
        />
        <MetricCard
          label="In progress"
          value={runningCount}
          icon={Activity}
          loading={statsLoading}
          error={statsError}
          delta={isRealDashboard ? realStats?.deltas?.running : null}
          deltaLabel={
            isRealDashboard ? formatDeltaPercent(realStats?.deltas?.running) : 'Sent & signing'
          }
          definition="Active agreements currently in flight (Sent, Awaiting Signatures, or Partially Signed)."
          href="/app/agreements"
        />
        <MetricCard
          label="Awaiting signature"
          value={pendingCount}
          icon={PenLine}
          accent="warning"
          loading={statsLoading}
          error={statsError}
          delta={isRealDashboard ? realStats?.deltas?.pendingSignatures : null}
          deltaLabel={
            isRealDashboard
              ? formatDeltaPercent(realStats?.deltas?.pendingSignatures)
              : 'Waiting on parties'
          }
          definition="Agreements actively waiting for designated signer action."
          href="/app/agreements"
        />
        <MetricCard
          label="Completed"
          value={completedCount}
          icon={CheckCircle2}
          accent="success"
          loading={statsLoading}
          error={statsError}
          footnote={completionRate !== null ? `${completionRate}% completion rate` : null}
          definition="Fully signed agreements. Completion rate = completed / (completed + rejected + cancelled + expired)."
          href="/app/agreements"
        />
        <MetricCard
          label="Expired"
          value={expiredCount}
          icon={Clock3}
          accent={expiredCount && expiredCount > 0 ? 'danger' : 'default'}
          loading={statsLoading}
          error={statsError}
          footnote={expiredCount && expiredCount > 0 ? 'Needs review' : 'No expired items'}
          definition="Agreements that reached their expiration date before full execution."
          href="/app/agreements"
        />
      </section>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.55fr_1fr]">
        <section
          aria-labelledby="activity-chart-heading"
          className="min-w-0 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 id="activity-chart-heading" className="text-[15px] font-semibold text-foreground">
                Agreement activity
              </h2>
              <p className="text-xs text-muted-foreground">
                Created and completed volume · {activeRange.label}
              </p>
            </div>
            <Link
              to="/app/$page"
              params={{ page: 'analytics' }}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Open analytics
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <ActivityTrendChart
            data={isRealAnalytics ? analyticsQuery.data?.timeSeries || [] : demoSeries}
            granularity={activeRange.defaultGranularity}
            loading={isRealAnalytics && analyticsQuery.isLoading}
            error={isRealAnalytics && analyticsQuery.isError}
            onRetry={() => void analyticsQuery.refetch()}
            isIllustrative={!isRealAnalytics}
          />
        </section>

        <section
          aria-labelledby="status-chart-heading"
          className="min-w-0 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
        >
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 id="status-chart-heading" className="text-[15px] font-semibold text-foreground">
                Lifecycle distribution
              </h2>
              <p className="text-xs text-muted-foreground">
                Status breakdown · {activeRange.label}
              </p>
            </div>
            <Link
              to="/app/$page"
              params={{ page: 'analytics' }}
              aria-label="View agreement status analytics"
              className="rounded-md p-1 text-muted-foreground hover:bg-subtle hover:text-foreground"
            >
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <StatusDistributionChart
            data={activeStatusDist}
            loading={isRealAnalytics && analyticsQuery.isLoading}
            error={isRealAnalytics && analyticsQuery.isError}
            onRetry={() => void analyticsQuery.refetch()}
          />
        </section>
      </div>

      {/* Needs Attention + Main Recent Agreements + Deadlines Column */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.55fr_1fr]">
        <div className="min-w-0 space-y-4">
          <section
            aria-labelledby="attention-heading"
            className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
          >
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <div>
                <h2 id="attention-heading" className="text-[15px] font-semibold text-foreground">
                  Needs your attention
                </h2>
                <p className="text-xs text-muted-foreground">
                  Organization-level queues requiring follow-up
                </p>
              </div>
            </div>
            <NeedsAttentionPanel
              pendingSignatures={pendingCount}
              expiringSoonCount={expiringSoonCount}
              expiredCount={expiredCount}
              loading={statsLoading || (isRealDashboard && deadlinesQuery.isLoading)}
              error={statsError || (isRealDashboard && deadlinesQuery.isError)}
            />
          </section>

          <section
            aria-labelledby="recent-heading"
            className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 id="recent-heading" className="text-[15px] font-semibold text-foreground">
                  Recent agreements
                </h2>
                <p className="text-xs text-muted-foreground">Latest non-archived records</p>
              </div>
            </div>
            <RecentAgreementsPanel
              rows={recentRows}
              totalCount={totalCount}
              loading={isRealDashboard && recentQuery.isLoading}
              error={isRealDashboard && recentQuery.isError}
              onRetry={() => void recentQuery.refetch()}
            />
          </section>
        </div>

        <aside className="min-w-0 space-y-4">
          <section
            aria-labelledby="deadlines-heading"
            className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 id="deadlines-heading" className="text-[15px] font-semibold text-foreground">
                  Upcoming deadlines
                </h2>
                <p className="text-xs text-muted-foreground">Next 30 days</p>
              </div>
              <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <UpcomingDeadlinesPanel
              items={deadlineItems}
              loading={isRealDashboard && deadlinesQuery.isLoading}
              error={isRealDashboard && deadlinesQuery.isError}
              onRetry={() => void deadlinesQuery.refetch()}
            />
          </section>

          <section
            aria-labelledby="activity-feed-heading"
            className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 id="activity-feed-heading" className="text-[15px] font-semibold text-foreground">
                  Latest activity
                </h2>
                <p className="text-xs text-muted-foreground">Recent workspace events</p>
              </div>
            </div>
            <LatestActivityPanel
              items={activityItems}
              loading={isRealDashboard && activityQuery.isLoading}
              error={isRealDashboard && activityQuery.isError}
              onRetry={() => void activityQuery.refetch()}
            />
          </section>
        </aside>
      </div>

      {/* Categories & AI Copilot Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.55fr_1fr]">
        <section
          aria-labelledby="categories-heading"
          className="min-w-0 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
        >
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 id="categories-heading" className="text-[15px] font-semibold text-foreground">
                Agreements by category
              </h2>
              <p className="text-xs text-muted-foreground">
                Volume distribution · {activeRange.label}
              </p>
            </div>
            <Link
              to="/app/$page"
              params={{ page: 'analytics' }}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Details
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <CategoryVolumeChart
            data={isRealAnalytics ? analyticsQuery.data?.categoryDistribution || [] : demoCategoryDist}
            loading={isRealAnalytics && analyticsQuery.isLoading}
            error={isRealAnalytics && analyticsQuery.isError}
            onRetry={() => void analyticsQuery.refetch()}
          />
        </section>

        <section
          aria-labelledby="copilot-heading"
          className="flex flex-col justify-between rounded-xl border border-[color-mix(in_oklch,var(--primary),transparent_80%)] bg-[var(--accent)]/45 p-5 sm:p-6"
        >
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklch,var(--primary),transparent_78%)] bg-surface px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--primary)]">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              AI Assistant · Optional
            </span>
            <h2 id="copilot-heading" className="text-[16px] font-semibold text-foreground">
              Review clauses with clarity
            </h2>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Draft mutual confidentiality terms, explain payment language in plain English, or run
              a checklist review before dispatching for signatures.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => (typeof setAiDrawerOpen === 'function' ? setAiDrawerOpen(true) : undefined)}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Open AI Assistant
            </Button>
            <Button asChild variant="outline" size="sm" className="bg-surface">
              <Link to="/app/$page" params={{ page: 'ai' }}>
                Full workspace
              </Link>
            </Button>
          </div>
        </section>
      </div>

      {/* Quick Actions */}
      <section aria-label="Quick actions" className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          Quick actions
        </h2>
        <QuickActionsStrip
          canCreate={canCreate}
          canManageTeam={canManageTeam}
          {...(typeof setAiDrawerOpen === 'function'
            ? { onOpenAi: () => setAiDrawerOpen(true) }
            : {})}
        />
      </section>
    </main>
  );
}
