import { Link } from '@tanstack/react-router';
import { FileText, ArrowRight } from 'lucide-react';
import { StatusBadge, EmptyState, ErrorState, AvatarGroup } from '@/components/shared';
import { Skeleton } from '@/components/ui/skeleton';
import { formatShortDate } from '@/lib/analyticsHelpers';

export interface RecentAgreementRow {
  id: string;
  referenceNumber?: string;
  title: string;
  status: string;
  categoryName?: string;
  parties: Array<{ name: string; email?: string }>;
  totalSignersCount?: number;
  completedSignersCount?: number;
  createdAt?: string;
  expirationDate?: string | null;
}

export interface RecentAgreementsPanelProps {
  rows: RecentAgreementRow[];
  totalCount?: number | null;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
}

export function RecentAgreementsPanel({
  rows,
  totalCount,
  loading = false,
  error = false,
  onRetry,
}: RecentAgreementsPanelProps) {
  if (loading) {
    return (
      <div className="space-y-2.5">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-12 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        compact
        title="Unable to load recent agreements"
        message="The latest agreement records could not be retrieved right now."
        {...(onRetry ? { onRetry } : {})}
      />
    );
  }

  if (!rows.length) {
    return (
      <EmptyState
        compact
        icon={<FileText className="h-5 w-5" aria-hidden="true" />}
        title="No agreements yet"
        description="Agreements created in this workspace will appear here."
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Desktop Table */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              <th className="py-2.5 pr-4 font-medium">Agreement</th>
              <th className="py-2.5 px-3 font-medium">Status</th>
              <th className="py-2.5 px-3 font-medium hidden md:table-cell">Parties</th>
              <th className="py-2.5 px-3 font-medium hidden lg:table-cell">Signatures</th>
              <th className="py-2.5 pl-3 text-right font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr
                key={row.id}
                className="group transition-colors hover:bg-subtle/40"
              >
                <td className="py-3 pr-4">
                  <Link
                    to="/app/agreements/$id"
                    params={{ id: row.id }}
                    className="flex min-w-0 items-center gap-3 rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-subtle text-muted-foreground group-hover:text-[var(--primary)]">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-foreground group-hover:text-[var(--primary)]">
                        {row.title}
                      </span>
                      <span className="block truncate font-mono text-[11px] text-muted-foreground">
                        {row.referenceNumber || row.id}
                        {row.categoryName ? ` · ${row.categoryName}` : ''}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="py-3 px-3 whitespace-nowrap">
                  <StatusBadge status={row.status} size="sm" />
                </td>
                <td className="py-3 px-3 hidden md:table-cell">
                  {row.parties.length > 0 ? (
                    <AvatarGroup items={row.parties} max={3} size="sm" />
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
                <td className="py-3 px-3 hidden lg:table-cell whitespace-nowrap font-mono text-xs text-muted-foreground tabular-nums">
                  {typeof row.totalSignersCount === 'number' && row.totalSignersCount > 0
                    ? `${row.completedSignersCount ?? 0} / ${row.totalSignersCount}`
                    : '—'}
                </td>
                <td className="py-3 pl-3 text-right whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                  {formatShortDate(row.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <ul className="m-0 list-none space-y-2 p-0 sm:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              to="/app/agreements/$id"
              params={{ id: row.id }}
              className="block rounded-lg border border-border bg-background/60 p-3.5 transition-colors hover:border-border-strong focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-foreground">{row.title}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {row.referenceNumber || row.id}
                  </p>
                </div>
                <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <StatusBadge status={row.status} size="sm" />
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {formatShortDate(row.createdAt)}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
        <span className="tabular-nums">
          Showing {rows.length}
          {typeof totalCount === 'number' ? ` of ${totalCount}` : ''} agreement
          {rows.length === 1 ? '' : 's'}
        </span>
        <Link
          to="/app/$page"
          params={{ page: 'agreements' }}
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          View all agreements
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
