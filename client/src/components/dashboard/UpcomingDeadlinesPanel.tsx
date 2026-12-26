import { Link } from '@tanstack/react-router';
import { CalendarDays, ArrowRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/shared';
import { formatRelativeDays, formatShortDate } from '@/lib/analyticsHelpers';
import { cn } from '@/lib/utils';

export interface DashboardDeadlineItem {
  id: string;
  title: string;
  subtitle?: string;
  expirationDate: string;
  daysRemaining: number;
  status?: string;
}

export interface UpcomingDeadlinesPanelProps {
  items: DashboardDeadlineItem[];
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
}

export function UpcomingDeadlinesPanel({
  items,
  loading = false,
  error = false,
  onRetry,
}: UpcomingDeadlinesPanelProps) {
  if (loading) {
    return (
      <div className="space-y-2.5">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        compact
        title="Deadlines unavailable"
        message="Upcoming agreement deadlines could not be loaded."
        {...(onRetry ? { onRetry } : {})}
      />
    );
  }

  if (!items.length) {
    return (
      <EmptyState
        compact
        icon={<CalendarDays className="h-5 w-5" aria-hidden="true" />}
        title="No upcoming deadlines"
        description="Active agreements expiring within the next 30 days will appear here."
      />
    );
  }

  return (
    <div className="space-y-2.5">
      <ul className="m-0 list-none space-y-2 p-0">
        {items.slice(0, 4).map((item) => {
          const urgent = item.daysRemaining <= 7;
          const overdue = item.daysRemaining < 0;
          return (
            <li key={item.id}>
              <Link
                to="/app/agreements/$id"
                params={{ id: item.id }}
                className="flex items-start gap-3 rounded-lg border border-border bg-background/60 p-3 transition-colors hover:border-border-strong hover:bg-subtle/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div
                  className={cn(
                    'flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-md border text-center leading-none tabular-nums',
                    overdue
                      ? 'border-[color-mix(in_oklch,var(--danger),transparent_72%)] bg-[var(--danger-bg)] text-[var(--danger)]'
                      : urgent
                        ? 'border-[color-mix(in_oklch,var(--warning),transparent_72%)] bg-[var(--warning-bg)] text-[var(--warning)]'
                        : 'border-border bg-subtle text-foreground',
                  )}
                >
                  <span className="font-mono text-[10px] uppercase opacity-80">
                    {overdue ? 'Late' : 'In'}
                  </span>
                  <span className="mt-0.5 text-sm font-semibold">
                    {Math.abs(item.daysRemaining)}d
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-foreground">{item.title}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {item.subtitle || 'Agreement'}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground tabular-nums">
                    {formatRelativeDays(item.daysRemaining)} · {formatShortDate(item.expirationDate)}
                  </p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="pt-1">
        <Link
          to="/app/$page"
          params={{ page: 'deadlines' }}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          View deadline calendar
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
