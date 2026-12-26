import type { ReactNode } from 'react';
import { Inbox, AlertTriangle, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'px-4 py-8 gap-2' : 'px-6 py-14 gap-3',
        className,
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-subtle text-muted-foreground">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      <div className="space-y-1 max-w-sm">
        <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
        {description && (
          <p className="text-[13px] text-muted-foreground leading-relaxed">{description}</p>
        )}
      </div>
      {action && <div className="flex flex-wrap items-center justify-center gap-2 pt-1">{action}</div>}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  code?: string | undefined;
  onRetry?: (() => void) | undefined;
  retryLabel?: string;
  className?: string;
  compact?: boolean;
}

export function ErrorState({
  title = 'Unable to load content',
  message,
  code,
  onRetry,
  retryLabel = 'Try again',
  className,
  compact = false,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center text-center rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_78%)] bg-[var(--danger-bg)]',
        compact ? 'px-4 py-6 gap-2' : 'px-6 py-12 gap-3',
        className,
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface text-[var(--danger)] shadow-[var(--shadow-xs)]">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="text-[14px] font-semibold text-foreground">{title}</h3>
        <p className="text-[13px] text-[var(--danger)] leading-relaxed">{message}</p>
        {code && (
          <p className="font-mono text-[11px] text-muted-foreground">Code: {code}</p>
        )}
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-1 bg-surface">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
