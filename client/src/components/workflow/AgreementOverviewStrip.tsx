import { DollarSign, CalendarDays, PenLine } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface AgreementOverviewStripProps {
  valueLabel: string;
  deadlineLabel: string;
  signedCount: number;
  totalParties: number;
  className?: string;
}

export function AgreementOverviewStrip({
  valueLabel,
  deadlineLabel,
  signedCount,
  totalParties,
  className,
}: AgreementOverviewStripProps) {
  const pct = totalParties > 0 ? Math.min(100, Math.round((signedCount / totalParties) * 100)) : 0;

  return (
    <section
      aria-label="Agreement summary"
      className={cn(
        'grid grid-cols-1 gap-3 sm:grid-cols-3',
        className,
      )}
    >
      <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
          <span>Agreement value</span>
          <DollarSign className="h-3.5 w-3.5 text-muted-foreground/70" aria-hidden="true" />
        </div>
        <p className="mt-2 font-mono text-[20px] font-semibold tracking-[-0.02em] text-foreground tabular-nums">
          {valueLabel}
        </p>
      </div>

      <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
          <span>Deadline</span>
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground/70" aria-hidden="true" />
        </div>
        <p className="mt-2 text-[20px] font-semibold tracking-[-0.02em] text-foreground tabular-nums">
          {deadlineLabel}
        </p>
      </div>

      <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
          <span>Signing progress</span>
          <PenLine className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <p className="text-[20px] font-semibold tracking-[-0.02em] text-foreground tabular-nums">
            {signedCount} of {totalParties} signed
          </p>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{pct}%</span>
        </div>
        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-subtle"
          role="progressbar"
          aria-label="Signing progress"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-[var(--success)] transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </section>
  );
}
