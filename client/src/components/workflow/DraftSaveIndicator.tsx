import { CheckCircle2, Loader2, AlertTriangle, CloudOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DraftSaveIndicatorProps {
  status: string;
}

export function DraftSaveIndicator({ status }: DraftSaveIndicatorProps) {
  const lower = String(status || '').toLowerCase();
  const isSaving = lower.includes('saving');
  const isConflict = lower.includes('conflict');
  const isError = lower.includes('failed') || lower.includes('error') || lower.includes('unable');
  const isSaved = lower.includes('saved');

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap',
        isConflict || isError
          ? 'border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] text-[var(--danger)]'
          : isSaving
            ? 'border-[color-mix(in_oklch,var(--primary),transparent_78%)] bg-[var(--accent)] text-[var(--primary)]'
            : isSaved
              ? 'border-[color-mix(in_oklch,var(--success),transparent_78%)] bg-[var(--success-bg)] text-[var(--success)]'
              : 'border-border bg-subtle/60 text-muted-foreground',
      )}
    >
      {isSaving ? (
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
      ) : isConflict ? (
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
      ) : isError ? (
        <CloudOff className="h-3 w-3" aria-hidden="true" />
      ) : isSaved ? (
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      ) : null}
      <span>{status || 'Unsaved draft'}</span>
    </span>
  );
}
