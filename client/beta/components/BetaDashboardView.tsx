import {
  ArrowRight,
  Clock3,
  Download,
  FileText,
  FolderLock,
  HardDrive,
  Mail,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { BetaUser, VaultDocument, VaultUsage } from '../betaApi';
import {
  formatBytes,
  formatDate,
  getUserDisplayName,
  scanStatusMeta,
  type BetaView,
} from '../utils';

interface BetaDashboardViewProps {
  user: BetaUser;
  usage: VaultUsage | null;
  documents: VaultDocument[];
  loading: boolean;
  busy: boolean;
  onRefresh: () => void;
  onResendVerification: () => void;
  onUpload: (file: File) => void;
  onDownload: (docId: string) => void;
  onNavigate: (next: BetaView, path: string) => void;
}

export function BetaDashboardView({
  user,
  usage,
  documents,
  loading,
  busy,
  onRefresh,
  onResendVerification,
  onUpload,
  onDownload,
  onNavigate,
}: BetaDashboardViewProps) {
  const displayName = getUserDisplayName(user);
  const firstName = user.profile?.firstName?.trim() || displayName.split(/\s+/)[0] || 'there';

  const usedBytes = usage?.usedBytes ?? 0;
  const quotaBytes = usage?.quotaBytes ?? 26214400;
  const usedPercent = Math.min(100, quotaBytes > 0 ? Math.round((usedBytes / quotaBytes) * 100) : 0);
  const recentDocs = documents.slice(0, 5);

  if (!user.isEmailVerified) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
            Welcome, {firstName}
          </h1>
          <p className="text-sm text-muted-foreground">
            One quick step before uploading documents to your private vault.
          </p>
        </div>

        <div className="rounded-xl border border-[color-mix(in_oklch,var(--warning),transparent_68%)] bg-[var(--warning-bg)] p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Mail className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-[15px] font-semibold text-foreground">
                Verify your email address
              </h2>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                We sent a verification link to <strong className="text-foreground">{user.email}</strong>.
                Uploads remain locked until your email address is confirmed.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={onResendVerification}>
              Resend verification email
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="bg-surface"
              onClick={() => onNavigate('settings', '/app/settings')}
            >
              Account settings
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
            Welcome back, {firstName}
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Real-time status for your private document vault. Every metric below comes directly
            from your account.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
          <Button
            type="button"
            size="sm"
            onClick={() => onNavigate('vault', '/app/vault')}
          >
            Open vault
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* KPI Grid (Real Backend Data Only) */}
      <section aria-label="Workspace metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading && !usage ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-border bg-surface p-5 space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-7 w-16" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))
        ) : (
          <>
            <article className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Total documents</span>
                <FileText className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              </div>
              <p className="text-3xl font-semibold tracking-[-0.03em] tabular-nums text-foreground">
                {usage?.documentCount ?? 0}
              </p>
              <p className="text-xs text-muted-foreground">
                {usage?.documentCount ? 'Stored in private vault' : 'Workspace starts empty'}
              </p>
            </article>

            <article className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Clean &amp; available</span>
                <ShieldCheck className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
              </div>
              <p className="text-3xl font-semibold tracking-[-0.03em] tabular-nums text-[var(--success)]">
                {usage?.cleanCount ?? 0}
              </p>
              <p className="text-xs text-muted-foreground">Cleared for signed download</p>
            </article>

            <article className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Pending scan</span>
                <Clock3 className="h-4 w-4 text-[var(--warning)]" aria-hidden="true" />
              </div>
              <p className="text-3xl font-semibold tracking-[-0.03em] tabular-nums text-[var(--warning)]">
                {usage?.pendingScanCount ?? 0}
              </p>
              <p className="text-xs text-muted-foreground">
                {usage?.blockedCount ? `${usage.blockedCount} blocked` : 'Awaiting ClamAV check'}
              </p>
            </article>

            <article className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Storage used</span>
                <HardDrive className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              </div>
              <p className="text-xl font-semibold tracking-[-0.02em] tabular-nums text-foreground">
                {formatBytes(usedBytes)}
              </p>
              <Progress value={usedPercent} className="h-1.5" aria-label="Storage quota used" />
              <p className="text-[11px] tabular-nums text-muted-foreground">
                {usedPercent}% of {formatBytes(quotaBytes)} quota
              </p>
            </article>
          </>
        )}
      </section>

      {/* Main Grid: Recent Documents + Beta Scope */}
      <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
        <section className="min-w-0 rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)] overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 className="text-[15px] font-semibold text-foreground">Recent documents</h2>
              <p className="text-xs text-muted-foreground">
                Latest files uploaded to your private vault.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onNavigate('vault', '/app/vault')}
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>

          {recentDocs.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-subtle text-[var(--primary)]">
                <FolderLock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">No documents yet</p>
                <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
                  Upload a PDF, DOCX, XLSX, TXT, PNG, or JPEG (up to{' '}
                  {formatBytes(usage?.maxUploadBytes ?? 10485760)}) to verify the real quarantine
                  and scanning workflow.
                </p>
              </div>
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-[var(--primary-solid)] px-4 text-xs font-medium text-[var(--primary-solid-foreground)] transition-colors hover:bg-[var(--primary-solid-hover)]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {busy ? 'Uploading…' : 'Upload first document'}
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
            </div>
          ) : (
            <ul className="divide-y divide-border m-0 p-0 list-none">
              {recentDocs.map((doc) => {
                const meta = scanStatusMeta(doc.scanStatus);
                return (
                  <li
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate text-[13px] font-medium text-foreground">
                        {doc.sanitizedFilename}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {formatBytes(doc.fileSizeBytes)} · {formatDate(doc.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                          meta.toneClass,
                        )}
                      >
                        <span className={cn('h-1.5 w-1.5 rounded-full', meta.dotClass)} />
                        {meta.shortLabel}
                      </span>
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
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Honest Public Beta Availability Card */}
        <aside className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] space-y-4">
          <div className="space-y-1">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[var(--primary)]">
              Public Beta v1.0 scope
            </p>
            <h2 className="text-[15px] font-semibold text-foreground">What’s live right now</h2>
          </div>

          <div className="space-y-2 text-[13px]">
            {[
              'Real email/password auth & verification',
              'Google OAuth sign-in & account linking',
              'Private document vault with SHA-256 hashes',
              'Fail-closed ClamAV malware quarantine',
              'Active session management & revocation',
            ].map((item) => (
              <div key={item} className="flex items-start gap-2 text-foreground">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </div>
            ))}
          </div>

          <div className="border-t border-border pt-4 space-y-1.5 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">Coming in later releases</p>
            <p>
              Agreement drafting wizard, multi-party signing &amp; execution, generated PDFs,
              automated reminders, team roles, and optional AI assistance.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
