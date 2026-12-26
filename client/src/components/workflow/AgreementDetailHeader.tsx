import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { StatusBadge } from '@/components/shared';

export interface AgreementDetailHeaderProps {
  title: string;
  referenceNumber: string;
  category: string;
  status: string;
  createdLabel: string;
  actions?: ReactNode;
}

export function AgreementDetailHeader({
  title,
  referenceNumber,
  category,
  status,
  createdLabel,
  actions,
}: AgreementDetailHeaderProps) {
  return (
    <header className="space-y-4">
      <Link
        to="/app/$page"
        params={{ page: 'agreements' }}
        className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        All agreements
      </Link>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-foreground leading-tight sm:text-[26px]">
              {title}
            </h1>
            <StatusBadge status={status} />
          </div>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="rounded border border-border bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              {referenceNumber}
            </span>
            <span aria-hidden="true">·</span>
            <span>{category}</span>
            <span aria-hidden="true">·</span>
            <span>Created {createdLabel}</span>
          </p>
        </div>

        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
