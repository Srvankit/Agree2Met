import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  FolderLock,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { BetaUser, VaultDocument, VaultUsage } from '../betaApi';
import { formatBytes, formatDateTime, mimeShortLabel, scanStatusMeta } from '../utils';

type FilterTab = 'ALL' | 'CLEAN' | 'PENDING_SCAN' | 'BLOCKED';

interface BetaVaultViewProps {
  user: BetaUser;
  usage: VaultUsage | null;
  documents: VaultDocument[];
  loading: boolean;
  busy: boolean;
  onRefresh: () => void;
  onUpload: (file: File) => void;
  onDownload: (docId: string) => void;
  onDelete: (docId: string) => Promise<void>;
}

export function BetaVaultView({
  user,
  usage,
  documents,
  loading,
  busy,
  onRefresh,
  onUpload,
  onDownload,
  onDelete,
}: BetaVaultViewProps) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<FilterTab>('ALL');
  const [dragActive, setDragActive] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultDocument | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((doc) => {
      const matchesTab =
        tab === 'ALL'
          ? true
          : tab === 'BLOCKED'
            ? doc.scanStatus === 'INFECTED' || doc.scanStatus === 'SCAN_ERROR'
            : doc.scanStatus === tab;
      if (!matchesTab) return false;
      if (!q) return true;
      return (
        doc.sanitizedFilename.toLowerCase().includes(q) ||
        doc.sha256.toLowerCase().includes(q) ||
        doc.mimeType.toLowerCase().includes(q)
      );
    });
  }, [documents, query, tab]);

  const usedBytes = usage?.usedBytes ?? 0;
  const quotaBytes = usage?.quotaBytes ?? 26214400;
  const usedPercent = Math.min(100, quotaBytes > 0 ? Math.round((usedBytes / quotaBytes) * 100) : 0);

  const handleCopyHash = async (doc: VaultDocument) => {
    try {
      await navigator.clipboard.writeText(doc.sha256);
      setCopiedId(doc.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === doc.id ? null : cur)), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (!user.isEmailVerified || busy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) onUpload(file);
  };

  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'ALL', label: 'All', count: documents.length },
    {
      id: 'CLEAN',
      label: 'Clean',
      count: documents.filter((d) => d.scanStatus === 'CLEAN').length,
    },
    {
      id: 'PENDING_SCAN',
      label: 'Pending scan',
      count: documents.filter((d) => d.scanStatus === 'PENDING_SCAN').length,
    },
    {
      id: 'BLOCKED',
      label: 'Blocked',
      count: documents.filter(
        (d) => d.scanStatus === 'INFECTED' || d.scanStatus === 'SCAN_ERROR',
      ).length,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
            Document vault
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Private encrypted object storage with SHA-256 checksums and fail-closed malware
            quarantine.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="bg-surface"
          disabled={loading}
          onClick={onRefresh}
        >
          <RefreshCw
            className={cn('h-3.5 w-3.5', loading && 'animate-spin')}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      {/* Quota + Upload Drop Zone */}
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (user.isEmailVerified && !busy) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={cn(
            'flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-7 text-center transition-colors sm:flex-row sm:justify-between sm:text-left gap-4',
            dragActive
              ? 'border-[var(--primary)] bg-[var(--accent)]/60'
              : 'border-border-strong/70 bg-surface',
          )}
        >
          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-subtle text-[var(--primary)]">
              {busy ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-foreground">
                {user.isEmailVerified
                  ? 'Upload a document to quarantine'
                  : 'Verify your email to unlock uploads'}
              </p>
              <p className="text-xs text-muted-foreground">
                PDF, DOCX, XLSX, TXT, PNG, or JPEG · Max{' '}
                {formatBytes(usage?.maxUploadBytes ?? 10485760)} per file. Blocked until ClamAV
                clears it.
              </p>
            </div>
          </div>

          {user.isEmailVerified && (
            <label
              className={cn(
                'inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-md bg-[var(--primary-solid)] px-4 text-xs font-medium text-[var(--primary-solid-foreground)] transition-colors hover:bg-[var(--primary-solid-hover)]',
                busy && 'pointer-events-none opacity-60',
              )}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {busy ? 'Uploading…' : 'Choose file'}
              <input
                type="file"
                className="hidden"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onUpload(file);
                }}
              />
            </label>
          )}
        </div>

        <div className="flex flex-col justify-center rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-muted-foreground">Personal storage quota</span>
            <span className="font-mono font-medium tabular-nums text-foreground">
              {usedPercent}%
            </span>
          </div>
          <Progress value={usedPercent} className="h-2" aria-label="Storage quota used" />
          <div className="flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
            <span>{formatBytes(usedBytes)} used</span>
            <span>{formatBytes(quotaBytes)} total</span>
          </div>
        </div>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter documents by scan status"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface p-1"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'bg-[var(--accent)] text-[var(--primary)]'
                    : 'text-muted-foreground hover:bg-subtle hover:text-foreground',
                )}
              >
                <span>{t.label}</span>
                <span className="tabular-nums opacity-75">{t.count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search filename or SHA-256"
            aria-label="Search vault documents"
            className="h-9 bg-surface pl-8 text-xs"
          />
        </div>
      </div>

      {/* Document List / Empty State */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-2.5">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-subtle text-[var(--primary)]">
              <FolderLock className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              {documents.length === 0
                ? 'Your personal vault is empty'
                : 'No documents match your current filter'}
            </p>
            <p className="mx-auto max-w-sm text-xs text-muted-foreground">
              {documents.length === 0
                ? 'Uploaded documents appear here immediately with their SHA-256 checksum and real scan status.'
                : 'Try clearing your search term or switching scan-status tabs.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border bg-subtle/50 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    <th className="px-5 py-3">Document</th>
                    <th className="px-4 py-3">SHA-256</th>
                    <th className="px-4 py-3">Size</th>
                    <th className="px-4 py-3">Uploaded</th>
                    <th className="px-4 py-3">Scan status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((doc) => {
                    const meta = scanStatusMeta(doc.scanStatus);
                    return (
                      <tr key={doc.id} className="hover:bg-subtle/30 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5 min-w-0 max-w-[260px]">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-subtle text-[10px] font-mono font-semibold text-[var(--primary)]">
                              {mimeShortLabel(doc.mimeType)}
                            </span>
                            <span className="truncate font-medium text-foreground">
                              {doc.sanitizedFilename}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyHash(doc)}
                            title="Copy full SHA-256 checksum"
                            className="inline-flex items-center gap-1.5 rounded border border-border bg-subtle/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground"
                          >
                            <span>{doc.sha256.slice(0, 12)}…</span>
                            {copiedId === doc.id ? (
                              <Check className="h-3 w-3 text-[var(--success)]" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                          {formatBytes(doc.fileSizeBytes)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs text-muted-foreground">
                          {formatDateTime(doc.createdAt)}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            title={meta.description}
                            className={cn(
                              'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                              meta.toneClass,
                            )}
                          >
                            <span className={cn('h-1.5 w-1.5 rounded-full', meta.dotClass)} />
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-2">
                            {doc.scanStatus === 'CLEAN' && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-xs bg-surface"
                                onClick={() => onDownload(doc.id)}
                              >
                                <Download className="h-3 w-3" aria-hidden="true" />
                                Download
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              className="h-7 px-2 text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                              aria-label={`Delete ${doc.sanitizedFilename}`}
                              onClick={() => setDeleteTarget(doc)}
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout */}
            <div className="divide-y divide-border md:hidden">
              {filtered.map((doc) => {
                const meta = scanStatusMeta(doc.scanStatus);
                return (
                  <article key={doc.id} className="space-y-3 p-4">
                    <div className="flex items-start gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-subtle text-[10px] font-mono font-semibold text-[var(--primary)]">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate text-[13px] font-medium text-foreground">
                          {doc.sanitizedFilename}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {mimeShortLabel(doc.mimeType)} · {formatBytes(doc.fileSizeBytes)} ·{' '}
                          {doc.sha256.slice(0, 12)}…
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                          meta.toneClass,
                        )}
                      >
                        <span className={cn('h-1.5 w-1.5 rounded-full', meta.dotClass)} />
                        {meta.label}
                      </span>

                      <div className="flex items-center gap-2">
                        {doc.scanStatus === 'CLEAN' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2.5 text-xs bg-surface"
                            onClick={() => onDownload(doc.id)}
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            Download
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          className="h-7 px-2.5 text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                          onClick={() => setDeleteTarget(doc)}
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="bg-surface">
          <DialogHeader>
            <DialogTitle>Delete document?</DialogTitle>
            <DialogDescription>
              This permanently removes{' '}
              <strong className="text-foreground">{deleteTarget?.sanitizedFilename}</strong> from
              your vault and schedules deletion from private storage.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                if (!deleteTarget) return;
                const id = deleteTarget.id;
                setDeleteTarget(null);
                await onDelete(id);
              }}
            >
              {busy ? 'Deleting…' : 'Delete document'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
