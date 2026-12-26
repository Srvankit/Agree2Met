import {
  Check,
  Clock3,
  CircleDashed,
  Send,
  PenLine,
  X,
  CircleX,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  Loader2,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type StatusTone = 'neutral' | 'brand' | 'info' | 'warning' | 'success' | 'danger';

interface StatusMeta {
  label: string;
  tone: StatusTone;
  icon: LucideIcon;
  spin?: boolean;
}

const STATUS_MAP: Record<string, StatusMeta> = {
  DRAFT: { label: 'Draft', tone: 'neutral', icon: CircleDashed },
  PENDING_REVIEW: { label: 'Pending Review', tone: 'brand', icon: Clock3 },
  SENT: { label: 'Sent', tone: 'info', icon: Send },
  AWAITING_SIGNATURES: { label: 'Awaiting Signatures', tone: 'warning', icon: Clock3 },
  PARTIALLY_SIGNED: { label: 'Partially Signed', tone: 'brand', icon: PenLine },
  COMPLETED: { label: 'Completed', tone: 'success', icon: Check },
  REJECTED: { label: 'Rejected', tone: 'danger', icon: CircleX },
  CANCELLED: { label: 'Cancelled', tone: 'neutral', icon: X },
  EXPIRED: { label: 'Expired', tone: 'danger', icon: AlertCircle },
  // Document & attachment scan statuses (distinct from agreement lifecycle!)
  READY: { label: 'Ready', tone: 'success', icon: Check },
  CLEAN: { label: 'Clean', tone: 'success', icon: ShieldCheck },
  SKIPPED: { label: 'Verified', tone: 'neutral', icon: ShieldCheck },
  PENDING: { label: 'Pending', tone: 'warning', icon: Clock3 },
  PROCESSING: { label: 'Processing', tone: 'info', icon: Loader2, spin: true },
  FAILED: { label: 'Failed', tone: 'danger', icon: CircleX },
  INFECTED: { label: 'Blocked', tone: 'danger', icon: ShieldAlert },
  OK: { label: 'Verified', tone: 'success', icon: ShieldCheck },
  MISMATCH: { label: 'Mismatch', tone: 'danger', icon: ShieldAlert },
  MISSING: { label: 'Missing', tone: 'danger', icon: AlertCircle },
};

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-[var(--subtle)] text-[var(--muted)] border-[var(--border)]',
  brand: 'bg-[var(--accent)] text-[var(--primary)] border-[color-mix(in_oklch,var(--primary),transparent_80%)]',
  info: 'bg-[var(--info-bg)] text-[var(--info)] border-[color-mix(in_oklch,var(--info),transparent_80%)]',
  warning: 'bg-[var(--warning-bg)] text-[var(--warning)] border-[color-mix(in_oklch,var(--warning),transparent_80%)]',
  success: 'bg-[var(--success-bg)] text-[var(--success)] border-[color-mix(in_oklch,var(--success),transparent_80%)]',
  danger: 'bg-[var(--danger-bg)] text-[var(--danger)] border-[color-mix(in_oklch,var(--danger),transparent_80%)]',
};

export interface StatusBadgeProps {
  status?: string | null;
  tone?: StatusTone;
  label?: string;
  className?: string;
  size?: 'sm' | 'md';
}

// eslint-disable-next-line react-refresh/only-export-components
export function normalizeStatusKey(status?: string | null): string {
  return String(status || 'DRAFT')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

export function StatusBadge({ status, tone, label, className, size = 'md' }: StatusBadgeProps) {
  const key = normalizeStatusKey(status);
  const meta = STATUS_MAP[key];
  const resolvedTone = tone ?? meta?.tone ?? 'neutral';
  const resolvedLabel = label ?? meta?.label ?? (status || 'Unknown');
  const Icon = meta?.icon ?? CircleDashed;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border font-medium whitespace-nowrap leading-none',
        size === 'sm' ? 'px-1.5 py-1 text-[11px]' : 'px-2 py-1 text-xs',
        TONE_CLASSES[resolvedTone],
        className,
      )}
    >
      <Icon
        className={cn(size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5', meta?.spin && 'animate-spin')}
        aria-hidden="true"
      />
      <span>{resolvedLabel}</span>
    </span>
  );
}
