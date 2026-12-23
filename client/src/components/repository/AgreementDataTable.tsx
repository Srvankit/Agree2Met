import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  FileText,
  MoreHorizontal,
  Eye,
  PenLine,
  Copy,
  Archive,
  ArchiveRestore,
  Download,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { StatusBadge, AvatarGroup, ConfirmDialog } from '@/components/shared';
import { canDelete, canEdit, validActions } from '@/domain/lifecycle';
import { formatCurrencyValue, formatShortDate } from '@/lib/analyticsHelpers';

export interface AgreementRepositoryRow {
  id: string;
  referenceNumber: string;
  title: string;
  client: string;
  category: string;
  status: string;
  archived: boolean;
  value: number | null;
  deadline: string | null;
  created: string;
  parties: Array<{ name: string; email?: string }>;
  totalSignersCount?: number | undefined;
  completedSignersCount?: number | undefined;
}

export interface AgreementRowMenuProps {
  agreement: AgreementRepositoryRow;
  canWrite: boolean;
  onDuplicate: (agreement: AgreementRepositoryRow) => Promise<void> | void;
  onToggleArchive: (agreement: AgreementRepositoryRow) => Promise<void> | void;
  onCancel: (agreement: AgreementRepositoryRow) => Promise<void> | void;
  onDelete: (agreement: AgreementRepositoryRow) => Promise<void> | void;
  onDownloadPdf: (agreement: AgreementRepositoryRow) => Promise<void> | void;
}

export function AgreementRowMenu({
  agreement: a,
  canWrite,
  onDuplicate,
  onToggleArchive,
  onCancel,
  onDelete,
  onDownloadPdf,
}: AgreementRowMenuProps) {
  const navigate = useNavigate();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const isEditable = canEdit(a.status) && !a.archived;
  const isDeletable = canDelete(a.status);
  const actions = validActions(a.status);
  const canCancel =
    !a.archived &&
    (actions.includes('Cancelled') ||
      actions.includes('CANCELLED') ||
      ['DRAFT', 'PENDING_REVIEW', 'Draft', 'Pending Review'].includes(a.status));

  const runWithBusy = async (fn: () => Promise<void> | void, close?: () => void) => {
    setBusy(true);
    try {
      await fn();
      close?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${a.title}`}
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem
            onSelect={() => void navigate({ to: '/app/agreements/$id', params: { id: a.id } })}
          >
            <Eye className="mr-2 h-4 w-4" aria-hidden="true" />
            Open agreement
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void onDownloadPdf(a)}>
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            Download PDF
          </DropdownMenuItem>

          {canWrite && (
            <>
              <DropdownMenuSeparator />
              {isEditable && (
                <DropdownMenuItem
                  onSelect={() =>
                    void navigate({ to: '/app/new', search: { edit: a.id } })
                  }
                >
                  <PenLine className="mr-2 h-4 w-4" aria-hidden="true" />
                  Edit draft
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => void onDuplicate(a)}>
                <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void onToggleArchive(a)}>
                {a.archived ? (
                  <>
                    <ArchiveRestore className="mr-2 h-4 w-4" aria-hidden="true" />
                    Restore
                  </>
                ) : (
                  <>
                    <Archive className="mr-2 h-4 w-4" aria-hidden="true" />
                    Archive
                  </>
                )}
              </DropdownMenuItem>
              {canCancel && (
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    setConfirmCancelOpen(true);
                  }}
                >
                  <XCircle className="mr-2 h-4 w-4" aria-hidden="true" />
                  Cancel agreement
                </DropdownMenuItem>
              )}
              {isDeletable && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-[var(--danger)] focus:text-[var(--danger)]"
                    onSelect={(e) => {
                      e.preventDefault();
                      setConfirmDeleteOpen(true);
                    }}
                  >
                    <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                    Delete draft
                  </DropdownMenuItem>
                </>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete draft agreement?"
        description={`Delete “${a.title}”? This action cannot be undone.`}
        confirmLabel="Delete draft"
        variant="destructive"
        loading={busy}
        onConfirm={() => runWithBusy(() => onDelete(a), () => setConfirmDeleteOpen(false))}
      />

      <ConfirmDialog
        open={confirmCancelOpen}
        onOpenChange={setConfirmCancelOpen}
        title="Cancel agreement?"
        description={`Cancel “${a.title}”? Active signature invitations will stop and status will become Cancelled.`}
        confirmLabel="Cancel agreement"
        variant="destructive"
        loading={busy}
        onConfirm={() => runWithBusy(() => onCancel(a), () => setConfirmCancelOpen(false))}
      />
    </>
  );
}

export interface AgreementDataTableProps {
  rows: AgreementRepositoryRow[];
  selected: string[];
  onSelect: (ids: string[]) => void;
  canWrite: boolean;
  onDuplicate: (agreement: AgreementRepositoryRow) => Promise<void> | void;
  onToggleArchive: (agreement: AgreementRepositoryRow) => Promise<void> | void;
  onCancel: (agreement: AgreementRepositoryRow) => Promise<void> | void;
  onDelete: (agreement: AgreementRepositoryRow) => Promise<void> | void;
  onDownloadPdf: (agreement: AgreementRepositoryRow) => Promise<void> | void;
}

export function AgreementDataTable({
  rows,
  selected,
  onSelect,
  canWrite,
  onDuplicate,
  onToggleArchive,
  onCancel,
  onDelete,
  onDownloadPdf,
}: AgreementDataTableProps) {
  const allSelected = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  const toggleAll = (checked: boolean) => onSelect(checked ? rows.map((r) => r.id) : []);
  const toggleOne = (id: string, checked: boolean) =>
    onSelect(checked ? [...selected, id] : selected.filter((x) => x !== id));

  const rowMenuProps = (a: AgreementRepositoryRow) => ({
    agreement: a,
    canWrite,
    onDuplicate,
    onToggleArchive,
    onCancel,
    onDelete,
    onDownloadPdf,
  });

  return (
    <>
      {/* Desktop Table */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border bg-subtle/50 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              <th className="w-10 py-3 pl-4 pr-2">
                <Checkbox
                  aria-label="Select all agreements"
                  checked={allSelected}
                  onCheckedChange={(v) => toggleAll(Boolean(v))}
                />
              </th>
              <th className="py-3 pr-4 font-medium">Agreement</th>
              <th className="hidden py-3 px-3 font-medium xl:table-cell">Category</th>
              <th className="py-3 px-3 font-medium">Status</th>
              <th className="hidden py-3 px-3 font-medium xl:table-cell">Parties</th>
              <th className="hidden py-3 px-3 font-medium xl:table-cell">Value</th>
              <th className="hidden py-3 px-3 font-medium xl:table-cell">Deadline</th>
              <th className="py-3 px-3 font-medium text-right">Created</th>
              <th className="w-12 py-3 pl-2 pr-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((a) => {
              const isChecked = selected.includes(a.id);
              return (
                <tr
                  key={a.id}
                  data-selected={isChecked || undefined}
                  className="group transition-colors hover:bg-subtle/40 data-[selected=true]:bg-[var(--accent)]/40"
                >
                  <td className="py-3 pl-4 pr-2">
                    <Checkbox
                      aria-label={`Select ${a.title}`}
                      checked={isChecked}
                      onCheckedChange={(v) => toggleOne(a.id, Boolean(v))}
                    />
                  </td>
                  <td className="max-w-[300px] py-3 pr-4">
                    <Link
                      to="/app/agreements/$id"
                      params={{ id: a.id }}
                      className="flex min-w-0 items-center gap-3 rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-subtle text-muted-foreground group-hover:text-[var(--primary)]">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-foreground group-hover:text-[var(--primary)]">
                          {a.title}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-muted-foreground">
                          {a.referenceNumber}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="hidden py-3 px-3 text-muted-foreground xl:table-cell">
                    {a.category}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <StatusBadge status={a.status} size="sm" />
                  </td>
                  <td className="hidden py-3 px-3 xl:table-cell">
                    {a.parties.length > 0 ? (
                      <AvatarGroup items={a.parties} max={3} size="sm" />
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="hidden py-3 px-3 font-mono text-xs text-foreground tabular-nums xl:table-cell">
                    {formatCurrencyValue(a.value)}
                  </td>
                  <td className="hidden py-3 px-3 text-xs text-muted-foreground tabular-nums xl:table-cell">
                    {formatShortDate(a.deadline)}
                  </td>
                  <td className="py-3 px-3 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                    {formatShortDate(a.created)}
                  </td>
                  <td className="py-3 pl-2 pr-3 text-right">
                    <AgreementRowMenu {...rowMenuProps(a)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <ul className="m-0 list-none divide-y divide-border p-0 sm:hidden">
        {rows.map((a) => {
          const isChecked = selected.includes(a.id);
          return (
            <li key={a.id} className="space-y-2.5 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2.5">
                  <Checkbox
                    className="mt-1"
                    aria-label={`Select ${a.title}`}
                    checked={isChecked}
                    onCheckedChange={(v) => toggleOne(a.id, Boolean(v))}
                  />
                  <Link
                    to="/app/agreements/$id"
                    params={{ id: a.id }}
                    className="min-w-0 rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <p className="truncate text-[13px] font-semibold text-foreground">{a.title}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {a.referenceNumber} · {a.category}
                    </p>
                  </Link>
                </div>
                <AgreementRowMenu {...rowMenuProps(a)} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
                <StatusBadge status={a.status} size="sm" />
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                  {a.value ? <span className="font-mono text-foreground">{formatCurrencyValue(a.value)}</span> : null}
                  <span>{formatShortDate(a.deadline || a.created)}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
