import { useState, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  UploadCloud,
  HardDrive,
  Eye,
  Download,
  Trash2,
  List,
  LayoutGrid,
  FolderOpen,
  RefreshCw,
} from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { usePermissions } from '@/hooks/usePermissions';
import { useDebouncedValue } from '@/hooks/useShellData';
import {
  formatFileSize,
  invalidateDocumentCaches,
  useAgreementsListQuery,
  useDocumentsLibraryQuery,
  useStorageUsageQuery,
} from '@/hooks/useRepositoryData';
import { documentsService } from '@/services/documentsService';
import { attachmentsService, type UnifiedLibraryItem } from '@/services/attachmentsService';
import { isServiceReal } from '@/services/serviceMode';
import { isAuthRequiredError, sanitizeAuthErrorMessage } from '@/lib/redirect';
import { formatShortDate } from '@/lib/analyticsHelpers';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  PageHeader,
  SearchInput,
  StatusBadge,
  PaginationBar,
  EmptyState,
  ErrorState,
  ConfirmDialog,
} from '@/components/shared';
import { SessionRequiredState } from '@/components/demo/RequireAuth';
import { FileTypeIcon } from '@/components/repository/FileTypeIcon';
import { DocumentUploadDialog } from '@/components/repository/DocumentUploadDialog';
import {
  DocumentPreviewDialog,
  type PreviewDocumentMeta,
} from '@/components/repository/DocumentPreviewDialog';
import { cn } from '@/lib/utils';

export function Documents() {
  const ws = useWorkspace() as any;
  const { data, user, toast } = ws;
  const queryClient = useQueryClient();
  const permissions = usePermissions();
  const isReal = isServiceReal('documents') || isServiceReal('documents-library');
  const userId = user?.id || null;
  const orgId = data?.org || null;

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [kind, setKind] = useState<'ALL' | 'PDF' | 'ATTACHMENT'>('ALL');
  const [view, setView] = useState<'table' | 'grid'>('table');
  const [page, setPage] = useState(1);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<PreviewDocumentMeta | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<UnifiedLibraryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const libraryQuery = useDocumentsLibraryQuery({
    userId,
    orgId,
    enabled: isReal,
    page,
    limit: 12,
    kind,
    search: debouncedSearch || undefined,
  });

  const storageQuery = useStorageUsageQuery({ userId, orgId, enabled: isReal });

  // Fetch recent agreements for the Upload dialog selector
  const agreementsForUploadQuery = useAgreementsListQuery({
    userId,
    orgId,
    enabled: Boolean(isReal && uploadOpen),
    queryParams: { page: 1, limit: 30, archived: false, sortBy: 'createdAt', sortOrder: 'desc' },
  });

  // Explicit demo items (never used as fallback in real mode)
  const demoItems: UnifiedLibraryItem[] = useMemo(() => {
    if (isReal) return [];
    const agreements = (data?.agreements || []).filter((a: any) => a.org === orgId);
    const list: UnifiedLibraryItem[] = [];
    for (const a of agreements) {
      list.push({
        id: `pdf-${a.id}`,
        kind: 'PDF',
        agreementId: a.id,
        agreementTitle: a.title,
        referenceNumber: a.referenceNumber || a.id,
        agreementStatus: a.status,
        filename: `${a.id}_${a.title.replace(/\s+/g, '_')}.pdf`,
        documentType: a.status === 'Completed' ? 'EXECUTED_PDF' : 'GENERATED_PDF',
        mimeType: 'application/pdf',
        status: 'READY',
        fileSizeBytes: 184320,
        sha256: 'a91f48b2c7d4108e31a60d8c9b1e742f5a0c1d3e8f2a4b6c9d0e1f2a3b4c5d6e',
        pageCount: 3,
        versionNumber: 1,
        createdAt: a.created || new Date().toISOString(),
      });
      for (const f of a.files || []) {
        list.push({
          id: f.id,
          kind: 'ATTACHMENT',
          agreementId: a.id,
          agreementTitle: a.title,
          referenceNumber: a.referenceNumber || a.id,
          agreementStatus: a.status,
          filename: f.name,
          documentType: 'ATTACHMENT',
          mimeType: f.type || 'application/octet-stream',
          status: 'SKIPPED',
          fileSizeBytes: f.size || 24576,
          sha256: f.sha256 || null,
          pageCount: null,
          versionNumber: null,
          createdAt: a.created || new Date().toISOString(),
        });
      }
    }
    const q = search.trim().toLowerCase();
    return list.filter(
      (item) =>
        (kind === 'ALL' || item.kind === kind) &&
        (!q ||
          item.filename.toLowerCase().includes(q) ||
          item.agreementTitle.toLowerCase().includes(q) ||
          item.referenceNumber.toLowerCase().includes(q)),
    );
  }, [isReal, data?.agreements, orgId, search, kind]);

  const pageSize = 12;
  const totalCount = isReal ? (libraryQuery.data?.pagination?.total ?? 0) : demoItems.length;
  const totalPages = isReal
    ? (libraryQuery.data?.pagination?.totalPages ?? 1)
    : Math.max(1, Math.ceil(demoItems.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = isReal
    ? libraryQuery.data?.items || []
    : demoItems.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const authError = isReal && libraryQuery.error && isAuthRequiredError(libraryQuery.error);
  if (authError) {
    return <SessionRequiredState redirectTo="/app/documents" />;
  }

  const uploadAgreementOptions = isReal
    ? (agreementsForUploadQuery.data?.data || []).map((a) => ({
        id: a.id,
        title: a.title,
        referenceNumber: a.referenceNumber,
      }))
    : (data?.agreements || [])
        .filter((a: any) => a.org === orgId && !a.archived)
        .map((a: any) => ({ id: a.id, title: a.title, referenceNumber: a.id }));

  const handleOpenPreview = async (item: UnifiedLibraryItem) => {
    if (String(item.status || '').toUpperCase() === 'INFECTED') {
      toast?.('Preview blocked: file flagged by security scanner.');
      return;
    }

    if (!isReal) {
      setPreviewDoc({
        id: item.id,
        filename: item.filename,
        mimeType: item.mimeType,
        fileSizeBytes: item.fileSizeBytes,
        sha256: item.sha256,
        scanStatus: item.status,
        agreementTitle: item.agreementTitle,
      });
      setPreviewUrl('');
      setPreviewOpen(true);
      return;
    }

    try {
      if (item.kind === 'ATTACHMENT') {
        const dl = await attachmentsService.getDownloadUrl(
          item.agreementId,
          item.id,
          'inline',
          orgId || undefined,
        );
        setPreviewDoc({
          id: item.id,
          filename: dl.filename || item.filename,
          mimeType: dl.mimeType || item.mimeType,
          fileSizeBytes: dl.fileSizeBytes ?? item.fileSizeBytes,
          sha256: dl.sha256 || item.sha256,
          scanStatus: item.status,
          agreementTitle: item.agreementTitle,
        });
        setPreviewUrl(dl.downloadUrl);
      } else {
        const dl = await documentsService.downloadDocument(item.id, orgId || undefined);
        setPreviewDoc({
          id: item.id,
          filename: dl.filename || item.filename,
          mimeType: 'application/pdf',
          fileSizeBytes: item.fileSizeBytes,
          sha256: item.sha256,
          scanStatus: item.status,
          agreementTitle: item.agreementTitle,
        });
        setPreviewUrl(dl.downloadUrl);
      }
      setPreviewOpen(true);
    } catch (err: any) {
      toast?.(err?.message || 'Unable to open document preview.');
    }
  };

  const handleDownload = async (item: UnifiedLibraryItem) => {
    if (String(item.status || '').toUpperCase() === 'INFECTED') {
      toast?.('Download blocked: file flagged by security scanner.');
      return;
    }
    try {
      if (item.kind === 'ATTACHMENT' && isReal) {
        const dl = await attachmentsService.getDownloadUrl(
          item.agreementId,
          item.id,
          'attachment',
          orgId || undefined,
        );
        await documentsService.triggerBrowserDownload(dl.downloadUrl, dl.filename || item.filename);
      } else {
        const dl = await documentsService.downloadDocument(item.id, orgId || undefined);
        await documentsService.triggerBrowserDownload(dl.downloadUrl, dl.filename || item.filename);
      }
    } catch (err: any) {
      toast?.(err?.message || 'Download failed.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await attachmentsService.deleteAttachment(
        deleteTarget.agreementId,
        deleteTarget.id,
        orgId || undefined,
      );
      await invalidateDocumentCaches(queryClient, orgId);
      setDeleteTarget(null);
      toast?.('Attachment deleted.');
    } catch (err: any) {
      toast?.(err?.message || 'Failed to delete attachment.');
    } finally {
      setDeleting(false);
    }
  };

  const usage = storageQuery.data;

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow={isReal ? 'Documents' : 'Documents · Demo mode'}
        title="Document library"
        description="Generated PDFs and verified attachments across your organization agreements."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isReal && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Refresh documents"
                disabled={libraryQuery.isFetching}
                onClick={() => {
                  void libraryQuery.refetch();
                  void storageQuery.refetch();
                }}
                className="h-8 w-8 bg-surface"
              >
                <RefreshCw
                  className={cn('h-3.5 w-3.5', libraryQuery.isFetching && 'animate-spin')}
                  aria-hidden="true"
                />
              </Button>
            )}
            {permissions.canWrite && (
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                Upload document
              </Button>
            )}
          </div>
        }
      />

      {/* Verified Backend Storage Quota Card (real mode only — always reserves height to prevent CLS) */}
      {isReal && !storageQuery.isError && (
        <section
          aria-label="Organization storage usage"
          className="min-h-[92px] rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-xs)] sm:min-h-[70px] sm:px-5"
        >
          {usage ? (
            <>
              <div className="flex flex-col gap-1 text-[13px] sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                <span className="inline-flex h-5 items-center gap-2 font-semibold text-foreground">
                  <HardDrive className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                  Storage usage
                </span>
                <span className="min-h-[32px] font-mono text-xs leading-4 text-muted-foreground tabular-nums sm:min-h-[20px] sm:leading-5">
                  {formatFileSize(usage.usedBytes)} of {formatFileSize(usage.quotaBytes)} ({usage.percentUsed}%) ·{' '}
                  {usage.documentCount} PDFs · {usage.attachmentCount} attachments
                </span>
              </div>
              <div
                className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-subtle"
                role="progressbar"
                aria-label="Organization storage quota usage"
                aria-valuenow={usage.percentUsed}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-300',
                    usage.percentUsed > 85 ? 'bg-[var(--danger)]' : 'bg-[var(--primary-solid)]',
                  )}
                  style={{ width: `${Math.min(100, usage.percentUsed)}%` }}
                />
              </div>
            </>
          ) : (
            <div aria-busy="true" aria-label="Loading storage usage" className="space-y-2.5">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <Skeleton className="h-5 w-32 rounded" />
                <Skeleton className="h-8 w-56 rounded sm:h-5" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          )}
        </section>
      )}

      {/* Search, Kind Filter & View Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <SearchInput
            aria-label="Search documents"
            placeholder="Search filename, agreement, or reference…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            onClear={() => {
              setSearch('');
              setPage(1);
            }}
            containerClassName="w-full sm:w-[320px]"
          />

          <select
            aria-label="Filter document type"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as 'ALL' | 'PDF' | 'ATTACHMENT');
              setPage(1);
            }}
            className="h-9 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="ALL">All files</option>
            <option value="PDF">Generated PDFs</option>
            <option value="ATTACHMENT">Attachments</option>
          </select>
        </div>

        <div className="inline-flex shrink-0 items-center self-start rounded-lg border border-border bg-surface p-0.5 sm:self-auto">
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
            aria-label="Grid view"
            aria-pressed={view === 'grid'}
            onClick={() => setView('grid')}
            className={cn(
              'h-7 w-7 rounded-md',
              view === 'grid' && 'bg-[var(--accent)] text-[var(--primary)]',
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Body */}
      {isReal && libraryQuery.isError ? (
        <ErrorState
          title="Unable to load documents"
          message={sanitizeAuthErrorMessage(
            (libraryQuery.error as any)?.message || 'The document library could not be retrieved.',
            (libraryQuery.error as any)?.statusCode,
          )}
          onRetry={() => void libraryQuery.refetch()}
        />
      ) : isReal && libraryQuery.isLoading ? (
        <div className="min-h-[340px] space-y-2.5 rounded-xl border border-border bg-surface p-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState
            icon={<FolderOpen className="h-5 w-5" aria-hidden="true" />}
            title={search.trim() || kind !== 'ALL' ? 'No matching documents' : 'No documents yet'}
            description={
              search.trim() || kind !== 'ALL'
                ? 'Try clearing your search or switching the file type filter.'
                : 'Generated agreement PDFs and uploaded supporting files will appear here.'
            }
            action={
              permissions.canWrite ? (
                <Button size="sm" onClick={() => setUploadOpen(true)}>
                  <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload document
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : view === 'table' ? (
        <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border bg-subtle/50 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 pl-4 pr-3 font-medium">Document</th>
                  <th className="hidden py-3 px-3 font-medium md:table-cell">Agreement</th>
                  <th className="py-3 px-3 font-medium">Type</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="hidden py-3 px-3 font-medium lg:table-cell">Size</th>
                  <th className="hidden py-3 px-3 font-medium lg:table-cell">Added</th>
                  <th className="py-3 pl-2 pr-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visible.map((doc) => (
                  <tr
                    key={`${doc.kind}-${doc.id}`}
                    className="transition-colors hover:bg-subtle/40"
                  >
                    <td className="max-w-[280px] py-3 pl-4 pr-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <FileTypeIcon mimeType={doc.mimeType} filename={doc.filename} size="md" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{doc.filename}</p>
                          <p className="truncate font-mono text-[11px] text-muted-foreground">
                            {doc.sha256 ? `SHA-256 · ${doc.sha256.slice(0, 12)}…` : doc.mimeType}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden max-w-[220px] py-3 px-3 md:table-cell">
                      <Link
                        to="/app/agreements/$id"
                        params={{ id: doc.agreementId }}
                        className="block truncate text-foreground hover:text-[var(--primary)] hover:underline"
                      >
                        {doc.agreementTitle}
                      </Link>
                      <span className="block font-mono text-[11px] text-muted-foreground">
                        {doc.referenceNumber}
                        {doc.versionNumber ? ` · v${doc.versionNumber}` : ''}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-xs text-muted-foreground">
                      {doc.kind === 'ATTACHMENT' ? 'Attachment' : 'Generated PDF'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusBadge status={doc.status} size="sm" />
                    </td>
                    <td className="hidden py-3 px-3 font-mono text-xs text-muted-foreground tabular-nums lg:table-cell">
                      {formatFileSize(doc.fileSizeBytes)}
                    </td>
                    <td className="hidden py-3 px-3 text-xs text-muted-foreground tabular-nums lg:table-cell">
                      {formatShortDate(doc.createdAt)}
                    </td>
                    <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Preview ${doc.filename}`}
                          onClick={() => void handleOpenPreview(doc)}
                          className="h-8 w-8"
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Download ${doc.filename}`}
                          onClick={() => void handleDownload(doc)}
                          className="h-8 w-8"
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {doc.kind === 'ATTACHMENT' && permissions.canWrite && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${doc.filename}`}
                            onClick={() => setDeleteTarget(doc)}
                            className="h-8 w-8 text-muted-foreground hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile List */}
          <ul className="m-0 list-none divide-y divide-border p-0 sm:hidden">
            {visible.map((doc) => (
              <li key={`${doc.kind}-${doc.id}`} className="space-y-2.5 p-4">
                <div className="flex items-start gap-3">
                  <FileTypeIcon mimeType={doc.mimeType} filename={doc.filename} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-foreground">
                      {doc.filename}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {doc.agreementTitle} · {formatFileSize(doc.fileSizeBytes)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge status={doc.status} size="sm" />
                  <div className="flex items-center gap-1">
                    <Button variant="outline" size="sm" onClick={() => void handleOpenPreview(doc)}>
                      Preview
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Download ${doc.filename}`} onClick={() => void handleDownload(doc)} className="h-8 w-8">
                      <Download className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((doc) => (
            <article
              key={`${doc.kind}-${doc.id}`}
              className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-xs)] transition-colors hover:border-border-strong"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <FileTypeIcon mimeType={doc.mimeType} filename={doc.filename} size="lg" />
                  <StatusBadge status={doc.status} size="sm" />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-[14px] font-semibold text-foreground">
                    {doc.filename}
                  </h2>
                  <Link
                    to="/app/agreements/$id"
                    params={{ id: doc.agreementId }}
                    className="mt-0.5 block truncate text-xs text-muted-foreground hover:text-[var(--primary)]"
                  >
                    {doc.agreementTitle}
                  </Link>
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>{doc.kind === 'ATTACHMENT' ? 'Attachment' : 'Generated PDF'}</span>
                  <span className="font-mono">{formatFileSize(doc.fileSizeBytes)}</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 border-t border-border pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 bg-surface"
                  onClick={() => void handleOpenPreview(doc)}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Preview
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Download ${doc.filename}`}
                  onClick={() => void handleDownload(doc)}
                  className="h-8 w-8"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                </Button>
                {doc.kind === 'ATTACHMENT' && permissions.canWrite && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${doc.filename}`}
                    onClick={() => setDeleteTarget(doc)}
                    className="h-8 w-8 text-muted-foreground hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {totalCount > 0 && (
        <PaginationBar
          page={currentPage}
          totalPages={totalPages}
          totalItems={totalCount}
          onPageChange={setPage}
        />
      )}

      <DocumentUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        agreements={uploadAgreementOptions}
        orgId={orgId || undefined}
        maxUploadBytes={usage?.maxUploadBytes}
        onUploaded={() => void invalidateDocumentCaches(queryClient, orgId)}
      />

      <DocumentPreviewDialog
        open={previewOpen}
        onOpenChange={(next) => {
          setPreviewOpen(next);
          if (!next) {
            setPreviewDoc(null);
            setPreviewUrl('');
          }
        }}
        document={previewDoc}
        previewUrl={previewUrl}
        onDownload={(doc) => {
          const found = visible.find((v) => v.id === doc.id);
          if (found) void handleDownload(found);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => !next && setDeleteTarget(null)}
        title="Delete attachment?"
        description={`Delete “${deleteTarget?.filename || ''}”? It will be removed from this agreement and scheduled for purge.`}
        confirmLabel="Delete attachment"
        variant="destructive"
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />
    </main>
  );
}
