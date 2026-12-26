import { Link } from '@tanstack/react-router';
import { PenLine, CalendarClock, AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export interface NeedsAttentionPanelProps {
  pendingSignatures: number | null;
  expiringSoonCount: number | null;
  expiredCount: number | null;
  loading?: boolean;
  error?: boolean;
}

export function NeedsAttentionPanel({
  pendingSignatures,
  expiringSoonCount,
  expiredCount,
  loading = false,
  error = false,
}: NeedsAttentionPanelProps) {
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
      <p className="rounded-lg border border-border bg-subtle/40 px-3.5 py-3 text-xs text-muted-foreground">
        Attention counts are temporarily unavailable.
      </p>
    );
  }

  const items = [
    {
      id: 'pending-signatures',
      label: 'Awaiting signatures',
      desc: 'Organization agreements currently waiting on designated signers.',
      count: pendingSignatures ?? 0,
      icon: PenLine,
      tone: 'warning' as const,
      href: '/app/agreements',
      cta: 'Review queue',
    },
    {
      id: 'expiring-soon',
      label: 'Expiring within 7 days',
      desc: 'Active agreements approaching their scheduled expiration date.',
      count: expiringSoonCount ?? 0,
      icon: CalendarClock,
      tone: 'primary' as const,
      href: '/app/deadlines',
      cta: 'View deadlines',
    },
    {
      id: 'expired',
      label: 'Expired agreements',
      desc: 'Agreements past deadline without completed signatures.',
      count: expiredCount ?? 0,
      icon: AlertCircle,
      tone: 'danger' as const,
      href: '/app/agreements',
      cta: 'Inspect',
    },
  ].filter((item) => item.count > 0);

  if (!items.length) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-[color-mix(in_oklch,var(--success),transparent_78%)] bg-[var(--success-bg)]/60 px-4 py-3.5">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
        <div>
          <p className="text-[13px] font-medium text-foreground">All caught up</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            No pending signatures, imminent deadlines, or expired agreements in this workspace.
          </p>
        </div>
      </div>
    );
  }

  const toneClasses = {
    warning: 'text-[var(--warning)] bg-[var(--warning-bg)]',
    primary: 'text-[var(--primary)] bg-[var(--accent)]',
    danger: 'text-[var(--danger)] bg-[var(--danger-bg)]',
  };

  return (
    <ul className="m-0 list-none space-y-2 p-0">
      {items.map(({ id, label, desc, count, icon: Icon, tone, href, cta }) => (
        <li key={id}>
          <Link
            to={href}
            className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-background/60 px-3.5 py-3 transition-colors hover:border-border-strong hover:bg-subtle/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                className={cn(
                  'mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md',
                  toneClasses[tone],
                )}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[13px] font-semibold text-foreground">{label}</p>
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-subtle px-1.5 font-mono text-[11px] font-semibold text-foreground tabular-nums">
                    {count}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{desc}</p>
              </div>
            </div>
            <span className="hidden shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground sm:inline-flex">
              {cta}
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
