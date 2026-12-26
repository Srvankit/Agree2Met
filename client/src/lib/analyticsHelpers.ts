import { normalizeStatusKey } from '@/components/shared/StatusBadge';

export type AnalyticsRangeKey = '7d' | '30d' | '90d' | '12m';
export type AnalyticsGranularity = 'day' | 'week' | 'month';

export interface DateRangeOption {
  key: AnalyticsRangeKey;
  label: string;
  shortLabel: string;
  days: number;
  defaultGranularity: AnalyticsGranularity;
}

export const ANALYTICS_RANGE_OPTIONS: DateRangeOption[] = [
  { key: '7d', label: 'Last 7 days', shortLabel: '7d', days: 7, defaultGranularity: 'day' },
  { key: '30d', label: 'Last 30 days', shortLabel: '30d', days: 30, defaultGranularity: 'day' },
  { key: '90d', label: 'Last 90 days', shortLabel: '90d', days: 90, defaultGranularity: 'week' },
  { key: '12m', label: 'Last 12 months', shortLabel: '12m', days: 365, defaultGranularity: 'month' },
];

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function buildAnalyticsQueryParams(
  rangeKey: AnalyticsRangeKey,
  granularityOverride?: AnalyticsGranularity,
  now = new Date(),
): { from: string; to: string; granularity: AnalyticsGranularity; timezone: string } {
  const option =
    ANALYTICS_RANGE_OPTIONS.find((opt) => opt.key === rangeKey) ?? ANALYTICS_RANGE_OPTIONS[1]!;
  const to = new Date(now.getTime());
  const from = new Date(now.getTime() - option.days * 24 * 60 * 60 * 1000);
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    granularity: granularityOverride || option.defaultGranularity,
    timezone: getBrowserTimezone(),
  };
}

export interface StatusChartMeta {
  key: string;
  label: string;
  color: string;
}

export const STATUS_CHART_COLORS: Record<string, StatusChartMeta> = {
  COMPLETED: { key: 'COMPLETED', label: 'Completed', color: 'var(--success)' },
  SIGNED: { key: 'SIGNED', label: 'Signed', color: 'var(--success)' },
  AWAITING_SIGNATURES: {
    key: 'AWAITING_SIGNATURES',
    label: 'Awaiting Signatures',
    color: 'var(--warning)',
  },
  PARTIALLY_SIGNED: {
    key: 'PARTIALLY_SIGNED',
    label: 'Partially Signed',
    color: 'var(--primary-solid)',
  },
  SENT: { key: 'SENT', label: 'Sent', color: 'var(--info)' },
  PENDING_REVIEW: { key: 'PENDING_REVIEW', label: 'Pending Review', color: 'var(--info)' },
  DRAFT: { key: 'DRAFT', label: 'Draft', color: 'var(--muted-foreground)' },
  EXPIRED: { key: 'EXPIRED', label: 'Expired', color: 'var(--danger)' },
  REJECTED: { key: 'REJECTED', label: 'Rejected', color: 'var(--danger)' },
  CANCELLED: { key: 'CANCELLED', label: 'Cancelled', color: 'var(--border-strong)' },
  ARCHIVED: { key: 'ARCHIVED', label: 'Archived', color: 'var(--border-strong)' },
};

export function getStatusChartMeta(status: string): StatusChartMeta {
  const key = normalizeStatusKey(status);
  return (
    STATUS_CHART_COLORS[key] || {
      key,
      label: key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      color: 'var(--muted-foreground)',
    }
  );
}

export function formatPeriodLabel(period: string, granularity: AnalyticsGranularity = 'month'): string {
  if (!period) return '';
  const parsed = new Date(period.length === 10 ? `${period}T00:00:00Z` : period);
  if (Number.isNaN(parsed.getTime())) return period;
  if (granularity === 'month') {
    return parsed.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  }
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: iso.length === 10 ? 'UTC' : undefined,
  });
}

export function formatRelativeDays(daysRemaining: number): string {
  if (daysRemaining < 0) {
    const abs = Math.abs(daysRemaining);
    return abs === 1 ? '1 day overdue' : `${abs} days overdue`;
  }
  if (daysRemaining === 0) return 'Due today';
  if (daysRemaining === 1) return '1 day left';
  return `${daysRemaining} days left`;
}

export function formatDurationHours(hours?: number | null, hasCompleted = true): string {
  if (!hasCompleted || hours === null || hours === undefined || Number.isNaN(hours)) return '—';
  if (hours <= 0) return '—';
  if (hours < 24) return `${Number(hours.toFixed(1))}h`;
  const days = Math.floor(hours / 24);
  const rem = Math.round(hours % 24);
  return rem > 0 ? `${days}d ${rem}h` : `${days}d`;
}

export function formatCurrencyValue(value?: number | null): string {
  if (value === null || value === undefined || Number.isNaN(value) || value === 0) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * Formats a server-computed MoM delta cleanly. Returns null when undefined
 * or non-finite so the UI omits unverified deltas instead of showing fake trends.
 */
export function formatDeltaPercent(delta?: number | null): string | null {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return null;
  if (delta === 0) return '0% vs prior month';
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta}% vs prior month`;
}

/**
 * Derives Demo-mode time-series bins from local agreements using actual `created`
 * dates (no hardcoded "Nov " labels). Never called in real mode.
 */
export function buildDemoTimeSeries(
  rows: Array<{ created?: string; status?: string }>,
  rangeKey: AnalyticsRangeKey,
): Array<{ period: string; created: number; completed: number }> {
  const bucketMap = new Map<string, { period: string; created: number; completed: number }>();
  for (const row of rows) {
    if (!row.created) continue;
    const key = rangeKey === '12m' ? `${row.created.slice(0, 7)}-01` : row.created.slice(0, 10);
    const existing = bucketMap.get(key) || { period: key, created: 0, completed: 0 };
    existing.created += 1;
    if (normalizeStatusKey(row.status) === 'COMPLETED') {
      existing.completed += 1;
    }
    bucketMap.set(key, existing);
  }
  return Array.from(bucketMap.values()).sort((a, b) => a.period.localeCompare(b.period));
}

export function buildDemoStatusDistribution(
  rows: Array<{ status?: string }>,
): Array<{ status: string; count: number; percentage: number }> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = normalizeStatusKey(row.status);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const total = rows.length;
  return Array.from(counts.entries())
    .map(([status, count]) => ({
      status,
      count,
      percentage: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

export function buildDemoCategoryDistribution(
  rows: Array<{ category?: string; value?: number }>,
): Array<{
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  iconName: string;
  count: number;
  totalValue: number;
}> {
  const map = new Map<string, { count: number; totalValue: number }>();
  for (const row of rows) {
    const name = row.category || 'Uncategorized';
    const current = map.get(name) || { count: 0, totalValue: 0 };
    current.count += 1;
    current.totalValue += Number(row.value) || 0;
    map.set(name, current);
  }
  return Array.from(map.entries())
    .map(([name, info]) => ({
      categoryId: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      categoryName: name,
      categorySlug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      iconName: 'FileText',
      count: info.count,
      totalValue: info.totalValue,
    }))
    .sort((a, b) => b.count - a.count);
}

export function extractDraftCount(
  statusDistribution?: Array<{ status: string; count: number }> | null,
): number | null {
  if (!Array.isArray(statusDistribution)) return null;
  const found = statusDistribution.find((s) => normalizeStatusKey(s.status) === 'DRAFT');
  return found ? found.count : 0;
}

export function triggerCsvBlobDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}
