import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  Clock,
  ShieldAlert,
  UploadCloud,
  Download,
  Trash2,
  Copy,
  RefreshCw,
  Lock,
} from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { vaultService, type VaultDocument } from '@/services/vaultService';
import { formatFileSize } from '@/hooks/useRepositoryData';
import { formatShortDate } from '@/lib/analyticsHelpers';
import { sanitizeAuthErrorMessage } from '@/lib/redirect';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import {
  PageHeader,
  SearchInput,
  EmptyState,
  ErrorState,
  ConfirmDialog,
} from '@/components/shared';
import { FileTypeIcon } from '@/components/repository/FileTypeIcon';
import { cn } from '@/lib/utils';

type StatusFilter = 'ALL' | 'CLEAN' | 'PENDING_SCAN' | 'BLOCKED';

function getScanBadge(status: string) {
  if (status === 'CLEAN') {
    return {
      label: 'Clean',
      icon: ShieldCheck,
      className: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300',
    };
  }
  if (status === 'PENDING_SCAN') {
    return {
      label: 'Pending scan',
      icon: Clock,
      className: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300',
    };
  }
  return {
    label: status === 'INFECTED' ? 'Blocked' : 'Scan error',
    icon: ShieldAlert,
    className: 'border-red-200 bg-red-50 text-red-700 dark:border-red-800/60 dark:bg-red-950/50 dark:text-red-300',
  };
}

export function Vault() {
  const ws = useWorkspace() as any;
  const { user, toast } = ws;
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const usageQuery = useQuery({
    queryKey: ['beta-vault', 'usage', user?.id],
    queryFn: () => vaultService.getUsage(),
    enabled: Boolean(user?.id),
    staleTime: 15_000,
  });

  const docsQuery = useQuery({
    queryKey: ['beta-vault', 'documents', user?.id],
    queryFn: () => vaultService.listDocuments(),
    enabled: Boolean(user?.id),
    staleTime: 15_000,
  });

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['beta-vault'] });
  };

  const handleUploadFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      await vaultService.uploadDocument(file);
      toast?.('Document uploaded to quarantine pending security scan.');
      refreshAll();
    } catch (err: any) {
      setUploadError(sanitizeAuthErrorMessage(err?.message || 'Could not upload document.', err?.statusCode));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownload = async (doc: VaultDocument) => {
    if (doc.scanStatus !== 'CLEAN') return;
    setDownloadingId(doc.id);
    try {
      const data = await vaultService.getDownloadUrl(doc.id, 'attachment');
      const a = document.createElement('a');
      a.href = data.downloadUrl;
      a.rel = 'noopener noreferrer';
      a.download = data.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err: any) {
      toast?.(sanitizeAuthErrorMessage(err?.message || 'Download blocked or unavailable.', err?.statusCode));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await vaultService.deleteDocument(deleteTarget.id);
      toast?.('Document removed from your personal vault.');
      setDeleteTarget(null);
      refreshAll();
    } catch (err: any) {
      toast?.(sanitizeAuthErrorMessage(err?.message || 'Failed to delete document.', err?.statusCode));
    } finally {
      setDeleting(false);
    }
  };

  const copyHash = async (sha256: string) => {
    try {
      await navigator.clipboard.writeText(sha256);
      toast?.('SHA-256 checksum copied.');
    } catch {
      toast?.('Unable to copy checksum.');
    }
  };

  const usage = usageQuery.data;
  const docs = docsQuery.data ?? [];
  const usedPercent =
    usage && usage.quotaBytes > 0
      ? Math.min(100, Math.round((usage.usedBytes / usage.quotaBytes) * 100))
      : 0;

  const filteredDocs = docs.filter((doc) => {
    if (filter === 'CLEAN' && doc.scanStatus !== 'CLEAN') return false;
    if (filter === 'PENDING_SCAN' && doc.scanStatus !== 'PENDING_SCAN') return false;
    if (filter === 'BLOCKED' && (doc.scanStatus === 'CLEAN' || doc.scanStatus === 'PENDING_SCAN')) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      doc.originalFilename.toLowerCase().includes(q) ||
      doc.sanitizedFilename.toLowerCase().includes(q) ||
      doc.sha256.toLowerCase().includes(q)
    );
  });

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow="Personal Storage"
        title="Personal Vault"
        description="Your private Public Beta document vault. Files remain quarantined until verified clean by malware scanning."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={refreshAll} disabled={docsQuery.isFetching}>
              <RefreshCw className={cn('h-4 w-4', docsQuery.isFetching && 'animate-spin')} />
              Refresh
            </Button>
            <Button size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
              <UploadCloud className="h-4 w-4" />
              {uploading ? 'Uploading…' : 'Upload document'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => void handleUploadFile(e.target.files?.[0])}
              aria-label="Upload file to personal vault"
            />
          </div>
        }
      />

      {uploadError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          {uploadError}
        </div>
      )}

      {/* Usage & Quota Card */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total documents</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {usageQuery.isLoading ? '—' : (usage?.documentCount ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Clean &amp; downloadable</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {usageQuery.isLoading ? '—' : (usage?.cleanCount ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Pending scan</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {usageQuery.isLoading ? '—' : (usage?.pendingScanCount ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Storage used</span>
            <span className="tabular-nums">{usedPercent}%</span>
          </div>
          <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
            {usage ? `${formatFileSize(usage.usedBytes)} / ${formatFileSize(usage.quotaBytes)}` : '—'}
          </p>
          <Progress value={usedPercent} className="mt-2 h-1.5" />
        </div>
      </section>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {([
            ['ALL', 'All'],
            ['CLEAN', 'Clean'],
            ['PENDING_SCAN', 'Pending scan'],
            ['BLOCKED', 'Blocked'],
          ] as Array<[StatusFilter, string]>).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                filter === key
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search filename or SHA-256…"
          className="w-full sm:w-72"
        />
      </div>

      {/* Document List */}
      {docsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : docsQuery.isError ? (
        <ErrorState
          title="Could not load vault documents"
          message={sanitizeAuthErrorMessage(
            (docsQuery.error as any)?.message || 'Please try refreshing.',
            (docsQuery.error as any)?.statusCode,
          )}
          onRetry={refreshAll}
        />
      ) : filteredDocs.length === 0 ? (
        <EmptyState
          icon={<Lock className="h-5 w-5" aria-hidden="true" />}
          title={docs.length === 0 ? 'Your personal vault is empty' : 'No matching documents'}
          description={
            docs.length === 0
              ? 'Documents uploaded in Public Beta v1.0 appear here automatically. New uploads stay quarantined until verified clean.'
              : 'Try changing the status filter or search query.'
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Document</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Uploaded</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredDocs.map((doc) => {
                const badge = getScanBadge(doc.scanStatus);
                const BadgeIcon = badge.icon;
                const canDownload = doc.scanStatus === 'CLEAN';
                return (
                  <tr key={doc.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <FileTypeIcon mimeType={doc.mimeType} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{doc.sanitizedFilename}</p>
                          <button
                            type="button"
                            onClick={() => void copyHash(doc.sha256)}
                            className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground hover:text-foreground"
                            title="Copy SHA-256 checksum"
                          >
                            {doc.sha256.slice(0, 14)}…
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
                          badge.className,
                        )}
                      >
                        <BadgeIcon className="h-3.5 w-3.5" />
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">
                      {formatFileSize(doc.fileSizeBytes)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatShortDate(doc.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canDownload ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={downloadingId === doc.id}
                            onClick={() => void handleDownload(doc)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </Button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 text-xs text-muted-foreground">
                            <Lock className="h-3.5 w-3.5" />
                            Quarantined
                          </span>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(doc)}
                          aria-label={`Delete ${doc.sanitizedFilename}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-red-600" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete vault document?"
        description={
          deleteTarget
            ? `Permanently remove "${deleteTarget.sanitizedFilename}" from your personal vault.`
            : ''
        }
        confirmLabel="Delete document"
        variant="destructive"
        loading={deleting}
        onConfirm={() => void handleDeleteConfirm()}
      />
    </main>
  );
}
