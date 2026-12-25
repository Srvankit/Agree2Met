import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/shared';
import { formatPeriodLabel, type AnalyticsGranularity } from '@/lib/analyticsHelpers';

export interface ActivitySeriesPoint {
  period: string;
  created: number;
  completed: number;
}

export interface ActivityTrendChartProps {
  data: ActivitySeriesPoint[];
  granularity?: AnalyticsGranularity;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  height?: number;
  isIllustrative?: boolean;
}

export function ActivityTrendChart({
  data,
  granularity = 'month',
  loading = false,
  error = false,
  onRetry,
  height = 240,
  isIllustrative = false,
}: ActivityTrendChartProps) {
  if (loading) {
    return (
      <div className="space-y-3" style={{ minHeight: height }}>
        <Skeleton className="h-full w-full min-h-[220px] rounded-lg" />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        compact
        title="Unable to load activity chart"
        message="Agreement trend data could not be retrieved right now."
        {...(onRetry ? { onRetry } : {})}
      />
    );
  }

  const hasActivity = data.some((d) => d.created > 0 || d.completed > 0);
  if (!data.length || !hasActivity) {
    return (
      <EmptyState
        compact
        icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
        title="No activity in this period"
        description="Agreement creation and completion events will appear here once recorded."
      />
    );
  }

  const chartData = data.map((point) => ({
    ...point,
    label: formatPeriodLabel(point.period, granularity),
  }));

  return (
    <div className="space-y-3">
      <div
        aria-hidden="true"
        inert
        style={{ width: '100%', height }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={chartData}
            accessibilityLayer={false}
            margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
          >
            <defs>
              <linearGradient id="a2mCreatedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--primary-solid)" stopOpacity={0.22} />
                <stop offset="95%" stopColor="var(--primary-solid)" stopOpacity={0.01} />
              </linearGradient>
              <linearGradient id="a2mCompletedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--success)" stopOpacity={0.18} />
                <stop offset="95%" stopColor="var(--success)" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid
              stroke="var(--border)"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="label"
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border)' }}
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'var(--popover)',
                borderColor: 'var(--border)',
                borderRadius: '8px',
                fontSize: '12px',
                color: 'var(--foreground)',
                boxShadow: 'var(--shadow-md)',
              }}
              labelStyle={{ fontWeight: 600, marginBottom: 4, color: 'var(--foreground)' }}
            />
            <Area
              type="linear"
              dataKey="created"
              name="Created"
              stroke="var(--primary-solid)"
              strokeWidth={2}
              fill="url(#a2mCreatedGrad)"
              isAnimationActive={false}
              dot={data.length <= 3 ? { r: 3.5, strokeWidth: 0, fill: 'var(--primary-solid)' } : false}
              activeDot={{ r: 4, strokeWidth: 0, fill: 'var(--primary-solid)' }}
            />
            <Area
              type="linear"
              dataKey="completed"
              name="Completed"
              stroke="var(--success)"
              strokeWidth={2}
              fill="url(#a2mCompletedGrad)"
              isAnimationActive={false}
              dot={data.length <= 3 ? { r: 3.5, strokeWidth: 0, fill: 'var(--success)' } : false}
              activeDot={{ r: 4, strokeWidth: 0, fill: 'var(--success)' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--primary-solid)]" aria-hidden="true" />
            Created
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--success)]" aria-hidden="true" />
            Completed
          </span>
        </div>
        {isIllustrative && (
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Demo data
          </span>
        )}
      </div>

      <details className="text-xs text-muted-foreground">
        <summary className="inline-flex min-h-6 cursor-pointer select-none items-center font-medium hover:text-foreground">
          View chart data table
        </summary>
        <div className="mt-2 overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-subtle/60 text-muted-foreground">
              <tr>
                <th className="px-3 py-1.5 font-medium">Period</th>
                <th className="px-3 py-1.5 font-medium text-right">Created</th>
                <th className="px-3 py-1.5 font-medium text-right">Completed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {chartData.map((row) => (
                <tr key={row.period}>
                  <td className="px-3 py-1.5 text-foreground">{row.label}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{row.created}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{row.completed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
