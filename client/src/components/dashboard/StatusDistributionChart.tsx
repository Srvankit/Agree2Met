import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { PieChart as PieChartIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/shared';
import { getStatusChartMeta } from '@/lib/analyticsHelpers';

export interface StatusDistributionItem {
  status: string;
  count: number;
  percentage: number;
}

export interface StatusDistributionChartProps {
  data: StatusDistributionItem[];
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
}

export function StatusDistributionChart({
  data,
  loading = false,
  error = false,
  onRetry,
}: StatusDistributionChartProps) {
  if (loading) {
    return (
      <div className="flex flex-col items-center gap-4 py-4">
        <Skeleton className="h-[172px] w-[172px] rounded-full" />
        <div className="w-full space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/6" />
        </div>
      </div>
    );
  }

  if (error || !Array.isArray(data)) {
    return (
      <ErrorState
        compact
        title="Unable to load status breakdown"
        message={
          !Array.isArray(data)
            ? 'Received an unexpected lifecycle distribution response format.'
            : 'Agreement lifecycle distribution could not be retrieved.'
        }
        {...(onRetry ? { onRetry } : {})}
      />
    );
  }

  const slices = data
    .filter((item) => item && item.count > 0)
    .map((item) => {
      const meta = getStatusChartMeta(item.status);
      return { ...item, label: meta.label, color: meta.color };
    });

  const total = slices.reduce((sum, s) => sum + s.count, 0);

  if (total === 0) {
    return (
      <EmptyState
        compact
        icon={<PieChartIcon className="h-5 w-5" aria-hidden="true" />}
        title="No agreements yet"
        description="Lifecycle status distribution will appear once agreements are created."
      />
    );
  }

  return (
    <figure className="m-0 space-y-4">
      <figcaption className="sr-only">
        Agreement status distribution across {total} total agreements
      </figcaption>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="relative h-[148px] w-[148px] shrink-0"
          aria-hidden="true"
          inert
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart accessibilityLayer={false}>
              <Pie
                data={slices}
                dataKey="count"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={48}
                outerRadius={68}
                paddingAngle={slices.length > 1 ? 2 : 0}
                strokeWidth={0}
                isAnimationActive={false}
              >
                {slices.map((slice) => (
                  <Cell key={slice.status} fill={slice.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--popover)',
                  borderColor: 'var(--border)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: 'var(--foreground)',
                  boxShadow: 'var(--shadow-md)',
                }}
                formatter={(value: number, name: string) => [
                  `${value} (${total > 0 ? Math.round((value / total) * 100) : 0}%)`,
                  name,
                ]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[22px] font-semibold leading-none tracking-[-0.02em] text-foreground tabular-nums">
              {total}
            </span>
            <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Total
            </span>
          </div>
        </div>

        <ul className="m-0 w-full min-w-0 flex-1 list-none space-y-2 p-0">
          {slices.map((slice) => {
            const pct = total > 0 ? ((slice.count / total) * 100).toFixed(1) : '0.0';
            return (
              <li
                key={slice.status}
                className="flex items-center justify-between gap-3 text-[13px]"
              >
                <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-foreground">{slice.label}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                  <strong className="font-semibold text-foreground">{slice.count}</strong> · {pct}%
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <details className="border-t border-border pt-2.5 text-xs text-muted-foreground">
        <summary className="inline-flex min-h-6 cursor-pointer select-none items-center font-medium hover:text-foreground">
          View status data table
        </summary>
        <div className="mt-2 overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-subtle/60 text-muted-foreground">
              <tr>
                <th className="px-3 py-1.5 font-medium">Status</th>
                <th className="px-3 py-1.5 font-medium text-right">Count</th>
                <th className="px-3 py-1.5 font-medium text-right">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {slices.map((slice) => (
                <tr key={slice.status}>
                  <td className="px-3 py-1.5 text-foreground">{slice.label}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{slice.count}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {total > 0 ? ((slice.count / total) * 100).toFixed(1) : '0.0'}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
