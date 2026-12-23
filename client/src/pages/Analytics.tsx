import { useState, useMemo } from 'react';
import {
  Files,
  CheckCircle2,
  Timer,
  TrendingUp,
  Download,
  RefreshCw,
  Clock3,
  Users,
  DollarSign,
} from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { useAnalyticsOverviewQuery } from '@/hooks/useDashboardData';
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
  formatCurrencyValue,
  formatDurationHours,
  triggerCsvBlobDownload,
  type AnalyticsGranularity,
  type AnalyticsRangeKey,
} from '@/lib/analyticsHelpers';
import { Button } from '@/components/ui/button';
import { PageHeader, ErrorState } from '@/components/shared';
import { SessionRequiredState } from '@/components/demo/RequireAuth';
import { MetricCard } from '@/components/dashboard/MetricCard';
import { ActivityTrendChart } from '@/components/dashboard/ActivityTrendChart';
import { StatusDistributionChart } from '@/components/dashboard/StatusDistributionChart';
import { CategoryVolumeChart } from '@/components/dashboard/CategoryVolumeChart';
import { cn } from '@/lib/utils';

const GRANULARITY_OPTIONS: Array<{ key: AnalyticsGranularity; label: string }> = [
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
];

export function Analytics() {
  const ws = useWorkspace() as any;
  const { data, user, toast } = ws;
  const isReal = isServiceReal('analytics');
  const userId = user?.id || null;
  const orgId = data?.org || null;

  const [rangeKey, setRangeKey] = useState<AnalyticsRangeKey>('12m');
  const [granularity, setGranularity] = useState<AnalyticsGranularity>('month');
  const [exporting, setExporting] = useState(false);

  const overviewQuery = useAnalyticsOverviewQuery(
    { userId, orgId, enabled: isReal },
    rangeKey,
    granularity,
  );

  const handleRangeChange = (next: AnalyticsRangeKey) => {
    setRangeKey(next);
    const opt = ANALYTICS_RANGE_OPTIONS.find((o) => o.key === next);
    if (opt) setGranularity(opt.defaultGranularity);
  };

  // Explicit demo data (never used in real mode)
  const demoAgreements = useMemo(() => {
    if (isReal) return [];
    return (data?.agreements || []).filter((a: any) => a.org === orgId && !a.archived);
  }, [isReal, data?.agreements, orgId]);

  const demoSummary = useMemo(
    () => (isReal ? null : mockStats(demoAgreements)),
    [isReal, demoAgreements],
  );
  const demoSeries = useMemo(
    () => (isReal ? [] : buildDemoTimeSeries(demoAgreements, rangeKey)),
    [isReal, demoAgreements, rangeKey],
  );
  const demoStatus = useMemo(
    () => (isReal ? [] : buildDemoStatusDistribution(demoAgreements)),
    [isReal, demoAgreements],
  );
  const demoCategories = useMemo(
    () => (isReal ? [] : buildDemoCategoryDistribution(demoAgreements)),
    [isReal, demoAgreements],
  );
  const demoTotalValue = useMemo(
    () =>
      isReal
        ? 0
        : demoAgreements.reduce((sum: number, a: any) => sum + (Number(a.value) || 0), 0),
    [isReal, demoAgreements],
  );

  if (isReal && overviewQuery.error && isAuthRequiredError(overviewQuery.error)) {
    return <SessionRequiredState redirectTo="/app/analytics" />;
  }

  const real = overviewQuery.data;
  const isLoading = isReal && overviewQuery.isLoading;
  const isError = isReal && overviewQuery.isError;

  const activeRange =
    ANALYTICS_RANGE_OPTIONS.find((o) => o.key === rangeKey) ?? ANALYTICS_RANGE_OPTIONS[3]!;

  const totalCreated = isReal ? (real?.summary?.totalCreated ?? null) : (demoSummary?.total ?? 0);
  const totalCompleted = isReal
    ? (real?.summary?.totalCompleted ?? null)
    : (demoSummary?.completed ?? 0);
  const completionRate = isReal
    ? (real?.summary?.completionRate ?? null)
    : (demoSummary?.rate ?? 0);
  const totalValue = isReal ? (real?.summary?.totalValue ?? null) : demoTotalValue;

  const avgTurnaround = isReal ? real?.turnaroundMetrics?.avgTurnaroundHours : null;
  const medianTurnaround = isReal ? real?.turnaroundMetrics?.medianTurnaroundHours : null;
  const minTurnaround = isReal ? real?.turnaroundMetrics?.minTurnaroundHours : null;
  const maxTurnaround = isReal ? real?.turnaroundMetrics?.maxTurnaroundHours : null;
  const avgSignerResp = isReal ? real?.signerMetrics?.avgSignerResponseHours : null;
  const hasCompleted = (totalCompleted ?? 0) > 0;

  const handleExportCsv = async () => {
    if (isReal) {
      setExporting(true);
      try {
        const params = buildAnalyticsQueryParams(rangeKey, granularity);
        const blob = await analyticsService.exportCsv(
          { from: params.from, to: params.to },
          orgId || undefined,
        );
        triggerCsvBlobDownload(
          blob,
          `agree2met-analytics-${rangeKey}-${new Date().toISOString().split('T')[0]}.csv`,
        );
        toast?.('Analytics CSV exported successfully.');
      } catch {
        toast?.('Failed to export analytics CSV.');
      } finally {
        setExporting(false);
      }
      return;
    }

    const lines = [
      'Period,Created,Completed',
      ...demoSeries.map((p) => `${p.period},${p.created},${p.completed}`),
    ];
    mockDownload(`agree2met-analytics-${rangeKey}.csv`, lines.join('\n'), 'text/csv');
  };

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6 overflow-x-clip px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow={isReal ? 'Workspace Intelligence' : 'Workspace Intelligence · Demo mode'}
        title="Analytics"
        description={`Agreement volume, lifecycle breakdown, turnaround timing, and category trends · ${activeRange.label}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Date Range */}
            <div
              role="group"
              aria-label="Analytics date range"
              className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5"
            >
              {ANALYTICS_RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={rangeKey === opt.key}
                  onClick={() => handleRangeChange(opt.key)}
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

            {/* Granularity */}
            <div
              role="group"
              aria-label="Time-series granularity"
              className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5"
            >
              {GRANULARITY_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={granularity === opt.key}
                  onClick={() => setGranularity(opt.key)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                    granularity === opt.key
                      ? 'bg-subtle text-foreground shadow-[var(--shadow-xs)]'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {isReal && (
              <Button
                variant="outline"
                size="icon"
                onClick={() => void overviewQuery.refetch()}
                disabled={overviewQuery.isFetching}
                aria-label="Refresh analytics"
                className="h-8 w-8 bg-surface"
              >
                <RefreshCw
                  className={cn('h-3.5 w-3.5', overviewQuery.isFetching && 'animate-spin')}
                  aria-hidden="true"
                />
              </Button>
            )}

            <Button size="sm" onClick={handleExportCsv} loading={exporting}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
          </div>
        }
      />

      {isError && (
        <ErrorState
          title="Unable to load live analytics"
          message="The analytics service did not return data for this workspace and period."
          onRetry={() => void overviewQuery.refetch()}
        />
      )}

      {/* Headline KPIs */}
      <section aria-label="Analytics summary metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          label="Total agreements"
          value={totalCreated}
          icon={Files}
          accent="primary"
          loading={isLoading}
          error={isError}
          footnote={activeRange.label}
          definition="Non-archived agreements created during the selected date range."
        />
        <MetricCard
          label="Completion rate"
          value={completionRate !== null ? `${completionRate}%` : null}
          icon={TrendingUp}
          accent="success"
          loading={isLoading}
          error={isError}
          footnote="Resolved agreements signed"
          definition="completed / (completed + rejected + cancelled + expired) within the selected range."
        />
        <MetricCard
          label="Completed"
          value={totalCompleted}
          icon={CheckCircle2}
          accent="success"
          loading={isLoading}
          error={isError}
          footnote="Fully executed"
          definition="Agreements completed by all designated signers in the selected period."
        />
        <MetricCard
          label="Avg turnaround"
          value={isReal ? formatDurationHours(avgTurnaround, hasCompleted) : '—'}
          icon={Timer}
          loading={isLoading}
          error={isError}
          footnote={isReal ? 'Creation to completion' : 'Computed in live mode'}
          definition="Mean elapsed hours from agreement creation to final completion for completed agreements."
        />
        <MetricCard
          label="Contract value"
          value={formatCurrencyValue(totalValue)}
          icon={DollarSign}
          loading={isLoading}
          error={isError}
          footnote="Payment terms sum (USD)"
          definition="Sum of payment-term total amounts recorded on agreements in this range. Not recognized revenue."
        />
      </section>

      {/* Primary Time-Series Trend */}
      <section
        aria-labelledby="analytics-trend-heading"
        className="min-w-0 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="analytics-trend-heading" className="text-[15px] font-semibold text-foreground">
              Agreement volume over time
            </h2>
            <p className="text-xs text-muted-foreground">
              Discrete {granularity} counts · Created vs completed ({activeRange.label})
            </p>
          </div>
          {!isReal && (
            <span className="rounded border border-border bg-subtle px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Demo data
            </span>
          )}
        </div>
        <ActivityTrendChart
          data={isReal ? real?.timeSeries || [] : demoSeries}
          granularity={granularity}
          loading={isLoading}
          error={isError}
          onRetry={() => void overviewQuery.refetch()}
          height={290}
          isIllustrative={!isReal}
        />
      </section>

      {/* Status + Categories Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="analytics-status-heading"
          className="min-w-0 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
        >
          <div className="mb-4">
            <h2 id="analytics-status-heading" className="text-[15px] font-semibold text-foreground">
              Lifecycle distribution
            </h2>
            <p className="text-xs text-muted-foreground">
              Reconciled directly with agreements created in {activeRange.label.toLowerCase()}
            </p>
          </div>
          <StatusDistributionChart
            data={isReal ? real?.statusDistribution || [] : demoStatus}
            loading={isLoading}
            error={isError}
            onRetry={() => void overviewQuery.refetch()}
          />
        </section>

        <section
          aria-labelledby="analytics-categories-heading"
          className="min-w-0 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
        >
          <div className="mb-4">
            <h2 id="analytics-categories-heading" className="text-[15px] font-semibold text-foreground">
              Category breakdown
            </h2>
            <p className="text-xs text-muted-foreground">
              Agreement counts and recorded payment terms per category
            </p>
          </div>
          <CategoryVolumeChart
            data={isReal ? real?.categoryDistribution || [] : demoCategories}
            loading={isLoading}
            error={isError}
            onRetry={() => void overviewQuery.refetch()}
            showValue
            limit={8}
          />
        </section>
      </div>

      {/* Turnaround & Signer Response Timing */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
        <section
          aria-labelledby="turnaround-heading"
          className="min-w-0 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 id="turnaround-heading" className="text-[15px] font-semibold text-foreground">
                Turnaround timing
              </h2>
              <p className="text-xs text-muted-foreground">
                Creation-to-completion elapsed time across completed agreements
              </p>
            </div>
            <Clock3 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>

          {!isReal ? (
            <p className="rounded-lg border border-border bg-subtle/40 px-4 py-3 text-xs text-muted-foreground">
              Turnaround percentiles (average, median, min, max) are computed directly in PostgreSQL
              when connected to the live backend. Demo mode omits synthetic timing figures.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Average', formatDurationHours(avgTurnaround, hasCompleted)],
                ['Median (p50)', formatDurationHours(medianTurnaround, hasCompleted)],
                ['Fastest', formatDurationHours(minTurnaround, hasCompleted)],
                ['Longest', formatDurationHours(maxTurnaround, hasCompleted)],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-lg border border-border bg-background/60 px-3.5 py-3"
                >
                  <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
                  <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">{val}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section
          aria-labelledby="signer-timing-heading"
          className="min-w-0 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 id="signer-timing-heading" className="text-[15px] font-semibold text-foreground">
                Signer response time
              </h2>
              <p className="text-xs text-muted-foreground">
                Mean time from agreement creation to signature
              </p>
            </div>
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>

          <div className="rounded-lg border border-border bg-background/60 px-4 py-4">
            <p className="text-2xl font-semibold text-foreground tabular-nums">
              {isReal ? formatDurationHours(avgSignerResp, true) : '—'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {isReal
                ? 'Calculated across signed agreement parties in this range.'
                : 'Available when connected to live backend SQL metrics.'}
            </p>
          </div>
        </section>
      </div>

      {/* Methodology note */}
      <footer className="rounded-lg border border-border bg-subtle/40 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        CSV exports neutralize formula injection prefixes (<code className="font-mono">=</code>,{' '}
        <code className="font-mono">+</code>, <code className="font-mono">-</code>,{' '}
        <code className="font-mono">@</code>). Monetary totals reflect recorded payment terms only
        and do not represent recognized revenue.
      </footer>
    </main>
  );
}
