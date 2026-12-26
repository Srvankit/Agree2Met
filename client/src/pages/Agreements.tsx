import { useState, useMemo, useEffect } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Download,
  Archive,
  ArchiveRestore,
  Trash2,
  List,
  LayoutGrid,
  ArrowLeft,
  Files,
  RefreshCw,
} from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { usePermissions } from '@/hooks/usePermissions';
import { useDebouncedValue } from '@/hooks/useShellData';
import {
  getAgreementDateBounds,
  invalidateAgreementCaches,
  useAgreementCategoriesQuery,
  useAgreementsListQuery,
} from '@/hooks/useRepositoryData';
import { agreementsService } from '@/services/agreementsService';
import { analyticsService } from '@/services/analyticsService';
import { documentsService } from '@/services/documentsService';
import { isServiceReal } from '@/services/serviceMode';
import { isAuthRequiredError, sanitizeAuthErrorMessage } from '@/lib/redirect';
import { formatCurrencyValue, formatShortDate, triggerCsvBlobDownload } from '@/lib/analyticsHelpers';
import { download as mockDownload, documentText } from '@/services/mock';
import { statuses } from '@/domain/lifecycle';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  PageHeader,
  SearchInput,
  PaginationBar,
  EmptyState,
  ErrorState,
  ConfirmDialog,
  StatusBadge,
} from '@/components/shared';
import { SessionRequiredState } from '@/components/demo/RequireAuth';
import { StatusTabs } from '@/components/repository/StatusTabs';
import { ActiveFilterChips, type ActiveFilterChip } from '@/components/repository/ActiveFilterChips';
import {
  AgreementDataTable,
  AgreementRowMenu,
  type AgreementRepositoryRow,
} from '@/components/repository/AgreementDataTable';
import { cn } from '@/lib/utils';

const STATUS_LABEL_MAP: Record<string, string> = {
  COMPLETED: 'Completed',
  DRAFT: 'Draft',
  PENDING_REVIEW: 'Pending Review',
  AWAITING_SIGNATURES: 'Awaiting Signatures',
  PARTIALLY_SIGNED: 'Partially Signed',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  SENT: 'Sent',
};

const TAB_STATUS_MAP: Record<string, string | undefined> = {
  'All agreements': undefined,
  'Needs action': 'PENDING_REVIEW,AWAITING_SIGNATURES,PARTIALLY_SIGNED',
  Drafts: 'DRAFT',
  Completed: 'COMPLETED',
  Expired: 'EXPIRED',
};

const REAL_SORT_OPTIONS = [
  'Newest first',
  'Oldest first',
  'Name A–Z',
  'Deadline soonest',
] as const;

const DEMO_SORT_OPTIONS = [...REAL_SORT_OPTIONS, 'Highest value'] as const;

const PERIOD_OPTIONS = ['All dates', 'Last 7 days', 'Last 30 days', 'Last 90 days'] as const;

function initParam(key: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return new URLSearchParams(window.location.search).get(key) || fallback;
}

export interface AgreementsProps {
  archive?: boolean;
}

export function Agreements({ archive = false }: AgreementsProps) {
  const ws = useWorkspace() as any;
  const { data, user, update, editAgreement, toast } = ws;
  const queryClient = useQueryClient();
  const permissions = usePermissions();
  const isReal = isServiceReal('agreements') || isServiceReal('agreements-read');
  const isWriteReal = isServiceReal('agreements') || isServiceReal('agreements-write');

  const userId = user?.id || null;
  const orgId = data?.org || null;

  const [search, setSearch] = useState(() => initParam('search', ''));
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [status, setStatus] = useState(() => initParam('status', 'All statuses'));
  const [category, setCategory] = useState(() => initParam('category', 'All categories'));
  const [sort, setSort] = useState(() => initParam('sort', 'Newest first'));
  const [period, setPeriod] = useState(() => initParam('period', 'All dates'));
  const [view, setView] = useState<'table' | 'cards'>(() =>
    initParam('view', 'table') === 'cards' ? 'cards' : 'table',
  );
  const [page, setPage] = useState(() => Math.max(1, Number(initParam('page', '1')) || 1));
  const [tab, setTab] = useState(() => initParam('tab', 'All agreements'));
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Sync URL parameters cleanly
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams();
    if (search.trim()) sp.set('search', search.trim());
    if (status !== 'All statuses') sp.set('status', status);
    if (category !== 'All categories') sp.set('category', category);
    if (sort !== 'Newest first') sp.set('sort', sort);
    if (period !== 'All dates') sp.set('period', period);
    if (!archive && tab !== 'All agreements') sp.set('tab', tab);
    if (view === 'cards') sp.set('view', 'cards');
    if (page > 1) sp.set('page', String(page));
    const qs = sp.toString();
    const target = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (window.location.pathname + window.location.search !== target) {
      window.history.replaceState(null, '', target);
    }
  }, [search, status, category, sort, period, tab, view, page, archive]);

  const categoriesQuery = useAgreementCategoriesQuery({ orgId, enabled: isReal });
  const realCategories = categoriesQuery.data || [];

  const selectedCategoryId =
    isReal && category !== 'All categories'
      ? realCategories.find((c) => c.name === category)?.id
      : undefined;

  const effectiveStatus =
    status !== 'All statuses'
      ? status.toUpperCase().replace(/\s+/g, '_')
      : archive
        ? undefined
        : TAB_STATUS_MAP[tab];

  const dateBounds = isReal ? getAgreementDateBounds(period) : {};
  const sortBy =
    sort === 'Name A–Z'
      ? 'title'
      : sort === 'Deadline soonest'
        ? 'expirationDate'
        : 'createdAt';
  const sortOrder = sort === 'Name A–Z' || sort === 'Oldest first' || sort === 'Deadline soonest'
    ? 'asc'
    : 'desc';

  const listQuery = useAgreementsListQuery({
    userId,
    orgId,
    enabled: isReal,
    queryParams: {
      page,
      limit: 10,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(effectiveStatus ? { status: effectiveStatus } : {}),
      ...(selectedCategoryId ? { categoryId: selectedCategoryId } : {}),
      ...(archive ? { archived: true } : { archived: false }),
      ...(dateBounds.from ? { from: dateBounds.from } : {}),
      ...(dateBounds.to ? { to: dateBounds.to } : {}),
      sortBy,
      sortOrder,
    },
  });

  // Mapped real rows (ZERO hardcoded $25,000 or 2026-12-31!)
  const realRows: AgreementRepositoryRow[] = useMemo(() => {
    if (!isReal) return [];
    return (listQuery.data?.data || []).map((a) => ({
      id: a.id,
      referenceNumber: a.referenceNumber || a.id,
      title: a.title,
      client: a.parties?.[0]?.companyName || a.parties?.[0]?.name || '—',
      category: a.category?.name || 'General',
      status: STATUS_LABEL_MAP[a.status] || a.status || 'Sent',
      archived: Boolean(a.isArchived),
      value: a.paymentTerms?.totalAmount !== undefined && a.paymentTerms?.totalAmount !== null
        ? Number(a.paymentTerms.totalAmount)
        : null,
      deadline: a.expirationDate ? String(a.expirationDate).split('T')[0] || null : null,
      created: String(a.createdAt || '').split('T')[0] || '',
      parties: (a.parties || []).map((p) => ({
        name: p.name || p.companyName || p.email || 'Party',
        email: p.email,
      })),
      totalSignersCount: a.totalSignersCount,
      completedSignersCount: a.completedSignersCount,
    }));
  }, [isReal, listQuery.data?.data]);

  // Explicit demo mode dataset (never used as fallback in real mode)
  const demoRows: AgreementRepositoryRow[] = useMemo(() => {
    if (isReal) return [];
    const q = search.trim().toLowerCase();
    return (data?.agreements || [])
      .filter((a: any) => {
        if (a.org !== orgId) return false;
        if (Boolean(a.archived) !== archive) return false;
        if (q && !`${a.title} ${a.id} ${a.client || ''}`.toLowerCase().includes(q)) return false;
        if (status !== 'All statuses' && a.status !== status) return false;
        if (category !== 'All categories' && a.category !== category) return false;
        if (period === 'Last 7 days' && String(a.created || '') < '2026-11-20') return false;
        if (!archive) {
          if (tab === 'Completed' && a.status !== 'Completed') return false;
          if (tab === 'Drafts' && a.status !== 'Draft') return false;
          if (tab === 'Expired' && a.status !== 'Expired') return false;
          if (
            tab === 'Needs action' &&
            !['Pending Review', 'Awaiting Signatures', 'Partially Signed'].includes(a.status)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a: any, b: any) => {
        if (sort === 'Name A–Z') return a.title.localeCompare(b.title);
        if (sort === 'Oldest first') return String(a.created).localeCompare(String(b.created));
        if (sort === 'Deadline soonest') return String(a.deadline || '').localeCompare(String(b.deadline || ''));
        if (sort === 'Highest value') return (Number(b.value) || 0) - (Number(a.value) || 0);
        return String(b.created).localeCompare(String(a.created));
      })
      .map((a: any) => ({
        id: a.id,
        referenceNumber: a.referenceNumber || a.id,
        title: a.title,
        client: a.client || 'Counterparty',
        category: a.category || 'General',
        status: a.status,
        archived: Boolean(a.archived),
        value: typeof a.value === 'number' ? a.value : null,
        deadline: a.deadline || null,
        created: a.created || '',
        parties: (a.parties || []).map((p: any) => ({ name: p.name || 'Party', email: p.email })),
      }));
  }, [isReal, data?.agreements, orgId, archive, search, status, category, period, tab, sort]);

  const pageSize = 10;
  const totalCount = isReal ? (listQuery.data?.meta?.total ?? 0) : demoRows.length;
  const totalPages = isReal
    ? (listQuery.data?.meta?.totalPages ?? 1)
    : Math.max(1, Math.ceil(demoRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = isReal
    ? realRows
    : demoRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const authError = isReal && listQuery.error && isAuthRequiredError(listQuery.error);
  if (authError) {
    return <SessionRequiredState redirectTo={archive ? '/app/archive' : '/app/agreements'} />;
  }

  const resetPageAndSelection = () => {
    setPage(1);
    setSelected([]);
  };

  const clearAllFilters = () => {
    setSearch('');
    setStatus('All statuses');
    setCategory('All categories');
    setPeriod('All dates');
    setSort('Newest first');
    if (!archive) setTab('All agreements');
    resetPageAndSelection();
  };

  const chips: ActiveFilterChip[] = [
    ...(search.trim()
      ? [{ key: 'search', label: 'Search', value: search.trim(), onRemove: () => { setSearch(''); resetPageAndSelection(); } }]
      : []),
    ...(status !== 'All statuses'
      ? [{ key: 'status', label: 'Status', value: status, onRemove: () => { setStatus('All statuses'); resetPageAndSelection(); } }]
      : []),
    ...(category !== 'All categories'
      ? [{ key: 'category', label: 'Category', value: category, onRemove: () => { setCategory('All categories'); resetPageAndSelection(); } }]
      : []),
    ...(period !== 'All dates'
      ? [{ key: 'period', label: 'Date', value: period, onRemove: () => { setPeriod('All dates'); resetPageAndSelection(); } }]
      : []),
  ];

  // Row & Bulk Actions
  const handleDuplicate = async (a: AgreementRepositoryRow) => {
    if (isWriteReal) {
      try {
        await agreementsService.duplicateAgreement(a.id, orgId || undefined);
        await invalidateAgreementCaches(queryClient, orgId);
        toast?.('Agreement duplicated');
      } catch (err: any) {
        toast?.(err?.message || 'Failed to duplicate agreement');
      }
      return;
    }
    const existing = (data?.agreements || []).find((x: any) => x.id === a.id);
    if (!existing) return;
    const copy = {
      ...existing,
      id: `AG-2026-${Date.now()}`,
      title: `${existing.title} (copy)`,
      status: 'Draft',
      token: `demo-${Date.now()}`,
      audit: [],
      archived: false,
      parties: (existing.parties || []).map((p: any) => ({ ...p, signed: false })),
    };
    update((d: any) => ({ ...d, agreements: [copy, ...d.agreements] }));
    toast?.('Agreement duplicated');
  };

  const handleToggleArchive = async (a: AgreementRepositoryRow) => {
    if (isWriteReal) {
      try {
        await agreementsService.archiveAgreement(a.id, !a.archived, orgId || undefined);
        await invalidateAgreementCaches(queryClient, orgId);
        toast?.(a.archived ? 'Agreement restored' : 'Agreement archived');
      } catch (err: any) {
        toast?.(err?.message || 'Failed to update archive status');
      }
      return;
    }
    await editAgreement(
      a.id,
      { archived: !a.archived },
      a.archived ? 'Agreement restored' : 'Agreement archived',
    );
  };

  const handleCancel = async (a: AgreementRepositoryRow) => {
    if (isWriteReal) {
      try {
        await agreementsService.changeStatus(a.id, 'CANCELLED', 'Agreement cancelled', orgId || undefined);
        await invalidateAgreementCaches(queryClient, orgId);
        toast?.('Agreement cancelled');
      } catch (err: any) {
        toast?.(err?.message || 'Failed to cancel agreement');
      }
      return;
    }
    await editAgreement(a.id, { status: 'Cancelled' }, 'Agreement cancelled');
  };

  const handleDelete = async (a: AgreementRepositoryRow) => {
    if (isWriteReal) {
      try {
        await agreementsService.deleteAgreement(a.id, orgId || undefined);
        await invalidateAgreementCaches(queryClient, orgId);
        setSelected((prev) => prev.filter((id) => id !== a.id));
        toast?.('Agreement deleted');
      } catch (err: any) {
        toast?.(err?.message || 'Failed to delete agreement');
      }
      return;
    }
    update((d: any) => ({ ...d, agreements: d.agreements.filter((x: any) => x.id !== a.id) }));
    setSelected((prev) => prev.filter((id) => id !== a.id));
    toast?.('Agreement deleted');
  };

  const handleDownloadPdf = async (a: AgreementRepositoryRow) => {
    if (documentsService.isReal()) {
      try {
        toast?.('Requesting PDF generation…');
        const doc = await documentsService.requestPdf(a.id, {}, orgId || undefined);
        const ready =
          doc.status === 'READY'
            ? doc
            : await documentsService.pollPdfUntilReady(doc.id, 30, 1500, orgId || undefined);
        const dl = await documentsService.downloadDocument(ready.id, orgId || undefined);
        await documentsService.triggerBrowserDownload(dl.downloadUrl, dl.filename);
        toast?.('PDF downloaded successfully');
      } catch (err: any) {
        toast?.(err?.message || 'Failed to download PDF');
      }
      return;
    }
    const raw = (data?.agreements || []).find((x: any) => x.id === a.id) || a;
    mockDownload(`${a.id}.txt`, documentText(raw));
  };

  const handleBulkArchive = async () => {
    setBulkBusy(true);
    try {
      if (isWriteReal) {
        const res = await agreementsService.bulkAction(
          archive ? 'unarchive' : 'archive',
          selected,
          orgId || undefined,
        );
        setSelected([]);
        await invalidateAgreementCaches(queryClient, orgId);
        if (res.failureCount > 0) {
          toast?.(`${res.successCount} updated, ${res.failureCount} failed: ${res.failed?.[0]?.reason || 'Action not permitted'}`);
        } else {
          toast?.(archive ? `${res.successCount} agreement(s) restored` : `${res.successCount} agreement(s) archived`);
        }
      } else {
        update((d: any) => ({
          ...d,
          agreements: d.agreements.map((a: any) =>
            selected.includes(a.id) ? { ...a, archived: !archive } : a,
          ),
        }));
        setSelected([]);
        toast?.(archive ? 'Agreements restored' : 'Agreements archived');
      }
    } catch (err: any) {
      toast?.(err?.message || 'Bulk archive failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDeleteDrafts = async () => {
    setBulkBusy(true);
    try {
      if (isWriteReal) {
        const res = await agreementsService.bulkAction('delete-draft', selected, orgId || undefined);
        setSelected([]);
        setConfirmBulkDeleteOpen(false);
        await invalidateAgreementCaches(queryClient, orgId);
        if (res.failureCount > 0) {
          toast?.(`${res.successCount} deleted, ${res.failureCount} failed: ${res.failed?.[0]?.reason || 'Only Draft agreements can be deleted'}`);
        } else {
          toast?.(`${res.successCount} draft(s) deleted`);
        }
      } else {
        update((d: any) => ({
          ...d,
          agreements: d.agreements.filter(
            (a: any) => !selected.includes(a.id) || a.status !== 'Draft',
          ),
        }));
        setSelected([]);
        setConfirmBulkDeleteOpen(false);
        toast?.('Drafts deleted');
      }
    } catch (err: any) {
      toast?.(err?.message || 'Bulk delete failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExport = async () => {
    if (isReal) {
      setExporting(true);
      try {
        const blob = await analyticsService.exportCsv(dateBounds, orgId || undefined);
        triggerCsvBlobDownload(blob, `agree2met-agreements-${new Date().toISOString().split('T')[0]}.csv`);
        toast?.('Agreements exported successfully.');
      } catch {
        toast?.('Failed to export agreements CSV.');
      } finally {
        setExporting(false);
      }
      return;
    }
    const targetRows = selected.length ? demoRows.filter((a) => selected.includes(a.id)) : demoRows;
    const csv = [
      'Reference,Title,Category,Status,Deadline,Created',
      ...targetRows.map((a) =>
        [a.referenceNumber, a.title, a.category, a.status, a.deadline || '', a.created]
          .map((v) => `"${String(v).replaceAll('"', '""')}"`)
          .join(','),
      ),
    ].join('\n');
    mockDownload('agree2met-agreements.csv', csv, 'text/csv');
  };

  const categoryOptions =
    isReal && realCategories.length > 0
      ? realCategories.map((c) => c.name)
      : (data?.categories || []);

  const sortOptions = isReal ? REAL_SORT_OPTIONS : DEMO_SORT_OPTIONS;

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow={archive ? 'Archive' : isReal ? 'Repository' : 'Repository · Demo mode'}
        title={archive ? 'Archive' : 'Agreements'}
        description={
          archive
            ? 'Archived agreements are separated from active pipelines. Restore eligible records anytime. Cancelled, rejected, and expired agreements remain in your active repository.'
            : isReal
              ? listQuery.isError
                ? 'Agreement count unavailable.'
                : listQuery.isLoading
                  ? 'Loading organization agreements…'
                  : `${totalCount} non-archived agreement${totalCount === 1 ? '' : 's'} in this organization.`
              : 'Every agreement. One organized workspace.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {archive && (
              <Button asChild variant="outline" size="sm" className="bg-surface">
                <Link to="/app/$page" params={{ page: 'agreements' }}>
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Active agreements
                </Link>
              </Button>
            )}
            {isReal && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Refresh agreements"
                disabled={listQuery.isFetching}
                onClick={() => void listQuery.refetch()}
                className="h-8 w-8 bg-surface"
              >
                <RefreshCw
                  className={cn('h-3.5 w-3.5', listQuery.isFetching && 'animate-spin')}
                  aria-hidden="true"
                />
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              loading={exporting}
              onClick={handleExport}
              className="bg-surface"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export
            </Button>
            {!archive && permissions.canWrite && (
              <Button asChild size="sm">
                <Link to="/app/new">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  New Agreement
                </Link>
              </Button>
            )}
          </div>
        }
      />

      {!archive && (
        <StatusTabs
          items={[
            { id: 'All agreements', label: 'All agreements' },
            { id: 'Needs action', label: 'Needs action' },
            { id: 'Drafts', label: 'Drafts' },
            { id: 'Completed', label: 'Completed' },
            { id: 'Expired', label: 'Expired' },
          ]}
          value={tab}
          onChange={(next) => {
            setTab(next);
            resetPageAndSelection();
          }}
        />
      )}

      {/* Search & Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <SearchInput
              aria-label="Search agreements"
              placeholder="Search by title, reference, or party…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                resetPageAndSelection();
              }}
              onClear={() => {
                setSearch('');
                resetPageAndSelection();
              }}
              containerClassName="w-full sm:w-[290px]"
            />

            <select
              aria-label="Status filter"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                resetPageAndSelection();
              }}
              className="h-9 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="All statuses">All statuses</option>
              {statuses.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              aria-label="Category filter"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                resetPageAndSelection();
              }}
              className="h-9 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="All categories">All categories</option>
              {categoryOptions.map((cat: string) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Date filter"
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                resetPageAndSelection();
              }}
              className="h-9 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              {PERIOD_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort agreements"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                resetPageAndSelection();
              }}
              className="h-9 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              {sortOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex shrink-0 items-center self-start rounded-lg border border-border bg-surface p-0.5 lg:self-auto">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Table view"
              aria-pressed={view === 'table'}
              onClick={() => setView('table')}
              className={cn(
                'h-7 w-7 rounded-md',
                view === 'table' && 'bg-[var(--accent)] text-[var(--primary)]',
              )}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Card view"
              aria-pressed={view === 'cards'}
              onClick={() => setView('cards')}
              className={cn(
                'h-7 w-7 rounded-md',
                view === 'cards' && 'bg-[var(--accent)] text-[var(--primary)]',
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <ActiveFilterChips chips={chips} onClearAll={clearAllFilters} />
      </div>

      {/* Bulk Selection Action Bar */}
      {selected.length > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[color-mix(in_oklch,var(--primary),transparent_78%)] bg-[var(--accent)]/60 px-4 py-2.5"
        >
          <span className="text-[13px] font-semibold text-foreground tabular-nums">
            {selected.length} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleExport} className="bg-surface">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export selected
            </Button>
            {permissions.canWrite && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={bulkBusy}
                  onClick={handleBulkArchive}
                  className="bg-surface"
                >
                  {archive ? (
                    <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {archive ? 'Restore selected' : 'Archive selected'}
                </Button>
                {!archive && (
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={bulkBusy}
                    onClick={() => setConfirmBulkDeleteOpen(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete selected drafts
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Repository Body */}
      {isReal && listQuery.isError ? (
        <ErrorState
          title="Unable to load agreements"
          message={sanitizeAuthErrorMessage(
            (listQuery.error as any)?.message || 'Agreements could not be retrieved right now.',
            (listQuery.error as any)?.statusCode,
          )}
          onRetry={() => void listQuery.refetch()}
        />
      ) : isReal && listQuery.isLoading ? (
        <div className="space-y-2.5 rounded-xl border border-border bg-surface p-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState
            icon={<Files className="h-5 w-5" aria-hidden="true" />}
            title={
              chips.length > 0 || (!archive && tab !== 'All agreements')
                ? 'No matching agreements'
                : archive
                  ? 'No archived agreements'
                  : 'No agreements yet'
            }
            description={
              chips.length > 0 || (!archive && tab !== 'All agreements')
                ? 'Try clearing your search or adjusting the active filters.'
                : archive
                  ? 'Agreements you archive will be safely stored here for future reference or restoration.'
                  : 'Create your first agreement draft to get started.'
            }
            action={
              chips.length > 0 || (!archive && tab !== 'All agreements') ? (
                <Button variant="outline" size="sm" onClick={clearAllFilters}>
                  Clear filters
                </Button>
              ) : !archive && permissions.canWrite ? (
                <Button asChild size="sm">
                  <Link to="/app/new">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    New Agreement
                  </Link>
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : view === 'table' ? (
        <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
          <AgreementDataTable
            rows={visible}
            selected={selected}
            onSelect={setSelected}
            canWrite={permissions.canWrite}
            onDuplicate={handleDuplicate}
            onToggleArchive={handleToggleArchive}
            onCancel={handleCancel}
            onDelete={handleDelete}
            onDownloadPdf={handleDownloadPdf}
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((a) => (
            <article
              key={a.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] transition-colors hover:border-border-strong"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <StatusBadge status={a.status} size="sm" />
                  <AgreementRowMenu
                    agreement={a}
                    canWrite={permissions.canWrite}
                    onDuplicate={handleDuplicate}
                    onToggleArchive={handleToggleArchive}
                    onCancel={handleCancel}
                    onDelete={handleDelete}
                    onDownloadPdf={handleDownloadPdf}
                  />
                </div>
                <Link
                  to="/app/agreements/$id"
                  params={{ id: a.id }}
                  className="block rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <h2 className="truncate text-[15px] font-semibold text-foreground hover:text-[var(--primary)]">
                    {a.title}
                  </h2>
                  <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                    {a.referenceNumber}
                  </p>
                </Link>
                <p className="truncate text-xs text-muted-foreground">
                  {a.client} · {a.category}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-xs">
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {formatCurrencyValue(a.value)}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {a.deadline ? `Due ${formatShortDate(a.deadline)}` : formatShortDate(a.created)}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalCount > 0 && (
        <PaginationBar
          page={currentPage}
          totalPages={totalPages}
          totalItems={totalCount}
          onPageChange={setPage}
        />
      )}

      <ConfirmDialog
        open={confirmBulkDeleteOpen}
        onOpenChange={setConfirmBulkDeleteOpen}
        title="Delete selected draft agreements?"
        description={`Delete ${selected.length} selected item(s)? Only Draft agreements can be deleted; other statuses will be skipped and reported.`}
        confirmLabel="Delete drafts"
        variant="destructive"
        loading={bulkBusy}
        onConfirm={handleBulkDeleteDrafts}
      />
    </main>
  );
}
