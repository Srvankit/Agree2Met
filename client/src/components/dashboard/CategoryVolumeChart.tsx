import { Layers3 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/shared';
import { formatCurrencyValue } from '@/lib/analyticsHelpers';

export interface CategoryDistributionItem {
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  iconName?: string;
  count: number;
  totalValue?: number;
}

export interface CategoryVolumeChartProps {
  data: CategoryDistributionItem[];
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  showValue?: boolean;
  limit?: number;
}

export function CategoryVolumeChart({
  data,
  loading = false,
  error = false,
  onRetry,
  showValue = false,
  limit = 6,
}: CategoryVolumeChartProps) {
  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-8 w-full rounded-md" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        compact
        title="Unable to load categories"
        message="Agreement category distribution could not be loaded."
        {...(onRetry ? { onRetry } : {})}
      />
    );
  }

  const rows = [...data].sort((a, b) => b.count - a.count).slice(0, limit);
  const max = Math.max(1, ...rows.map((r) => r.count));

  if (!rows.length) {
    return (
      <EmptyState
        compact
        icon={<Layers3 className="h-5 w-5" aria-hidden="true" />}
        title="No category data yet"
        description="Categorized agreements will appear here as your workspace grows."
      />
    );
  }

  return (
    <div className="space-y-3">
      {rows.map((item) => {
        const widthPct = Math.max(4, Math.round((item.count / max) * 100));
        return (
          <div key={item.categoryId} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="truncate font-medium text-foreground">{item.categoryName}</span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                {item.count}
                {showValue && item.totalValue ? ` · ${formatCurrencyValue(item.totalValue)}` : ''}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
              <div
                className="h-full rounded-full bg-[var(--primary-solid)] transition-[width] duration-300"
                style={{ width: `${widthPct}%` }}
                aria-hidden="true"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
