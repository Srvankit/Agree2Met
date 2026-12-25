import type { LucideIcon } from 'lucide-react';
import { Info, TrendingUp, TrendingDown, ArrowRight } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export interface MetricCardProps {
  label: string;
  value: string | number | null;
  icon: LucideIcon;
  definition: string;
  footnote?: string | null;
  delta?: number | null | undefined;
  deltaLabel?: string | null | undefined;
  loading?: boolean;
  error?: boolean;
  href?: string;
  accent?: 'default' | 'success' | 'warning' | 'danger' | 'primary';
  className?: string;
}

const ACCENT_ICON_STYLES: Record<NonNullable<MetricCardProps['accent']>, string> = {
  default: 'text-muted-foreground bg-subtle border-border',
  primary:
    'text-[var(--primary)] bg-[var(--accent)] border-[color-mix(in_oklch,var(--primary),transparent_82%)]',
  success:
    'text-[var(--success)] bg-[var(--success-bg)] border-[color-mix(in_oklch,var(--success),transparent_78%)]',
  warning:
    'text-[var(--warning)] bg-[var(--warning-bg)] border-[color-mix(in_oklch,var(--warning),transparent_78%)]',
  danger:
    'text-[var(--danger)] bg-[var(--danger-bg)] border-[color-mix(in_oklch,var(--danger),transparent_78%)]',
};

export function MetricCard({
  label,
  value,
  icon: Icon,
  definition,
  footnote,
  delta,
  deltaLabel,
  loading = false,
  error = false,
  href,
  accent = 'default',
  className,
}: MetricCardProps) {
  const showDelta =
    !error && !loading && typeof delta === 'number' && Number.isFinite(delta) && delta !== 0;

  const titleNode = href ? (
    <Link
      to={href}
      className="truncate text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded"
    >
      {label}
    </Link>
  ) : (
    <span className="truncate text-[13px] font-medium text-muted-foreground">{label}</span>
  );

  const metricBody = (
    <>
      <div className="mt-4">
        {loading ? (
          <Skeleton className="h-8 w-20" />
        ) : (
          <div className="text-[28px] font-semibold leading-none tracking-[-0.03em] text-foreground tabular-nums">
            {error || value === null || value === undefined ? '—' : value}
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {loading ? (
          <Skeleton className="h-3.5 w-28" />
        ) : error ? (
          <span className="text-[var(--danger)]">Unavailable</span>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {showDelta ? (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums',
                  delta! > 0
                    ? 'bg-[var(--success-bg)] text-[var(--success)]'
                    : 'bg-[var(--warning-bg)] text-[var(--warning)]',
                )}
              >
                {delta! > 0 ? (
                  <TrendingUp className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <TrendingDown className="h-3 w-3" aria-hidden="true" />
                )}
                {delta! > 0 ? `+${delta}%` : `${delta}%`}
              </span>
            ) : null}
            {(deltaLabel || footnote) && (
              <span className="truncate">{deltaLabel || footnote}</span>
            )}
          </div>
        )}

        {href && !loading && (
          <ArrowRight
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
            aria-hidden="true"
          />
        )}
      </div>
    </>
  );

  return (
    <div
      className={cn(
        'group relative flex h-full flex-col justify-between rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] transition-colors',
        href && 'hover:border-border-strong hover:bg-subtle/20',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {titleNode}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`Definition of ${label}`}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground/70 hover:bg-subtle hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-[240px] text-xs leading-relaxed">
              <p>{definition}</p>
            </TooltipContent>
          </Tooltip>
        </div>

        <span
          className={cn(
            'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
            ACCENT_ICON_STYLES[accent],
          )}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>

      {href ? (
        <Link
          to={href}
          className="block rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="sr-only">{label} </span>
          {metricBody}
        </Link>
      ) : (
        metricBody
      )}
    </div>
  );
}
