import { useState } from 'react';
import {
  FileText,
  ShieldCheck,
  PenLine,
  LayoutDashboard,
  CheckCircle2,
  Clock3,
  Lock,
} from 'lucide-react';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { cn } from '@/lib/utils';

type PreviewTab = 'workspace' | 'document' | 'audit';

const PREVIEW_AGREEMENTS = [
  {
    ref: 'ACM-2026-041',
    title: 'Master Services Agreement',
    party: 'Northwind Studio',
    status: 'COMPLETED',
    value: '$48,000',
  },
  {
    ref: 'ACM-2026-042',
    title: 'Mutual Non-Disclosure Agreement',
    party: 'Harbor Labs',
    status: 'AWAITING_SIGNATURES',
    value: '—',
  },
  {
    ref: 'ACM-2026-043',
    title: 'Product Advisory Retainer',
    party: 'Kestrel Digital',
    status: 'PARTIALLY_SIGNED',
    value: '$12,500',
  },
  {
    ref: 'ACM-2026-044',
    title: 'Annual Vendor Renewal SOW',
    party: 'Cedar Logistics',
    status: 'DRAFT',
    value: '$24,000',
  },
] as const;

const PREVIEW_AUDIT = [
  {
    seq: '#04',
    event: 'AGREEMENT_COMPLETED',
    actor: 'Workflow Engine',
    time: 'Signed by 2 of 2 parties',
    hash: '9f84b2c7...e31a60d8',
  },
  {
    seq: '#03',
    event: 'AGREEMENT_SIGNED',
    actor: 'Counterparty Signer',
    time: 'Electronic consent recorded',
    hash: '4c12d9e0...8b72a51f',
  },
  {
    seq: '#02',
    event: 'INVITATION_VIEWED',
    actor: 'Counterparty Signer',
    time: 'Verified access code',
    hash: '7a03f412...c65e91b2',
  },
  {
    seq: '#01',
    event: 'AGREEMENT_SENT',
    actor: 'Workspace Owner',
    time: 'Document snapshot frozen',
    hash: '2e91c8b4...5d0a7f34',
  },
] as const;

/**
 * Interactive hero workspace preview illustrating Agree2Met's core UI patterns.
 * Clearly labelled as an illustrative preview (no fabricated live metrics).
 */
export function ProductPreview() {
  const [tab, setTab] = useState<PreviewTab>('workspace');

  const tabs: Array<{ id: PreviewTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'workspace', label: 'Workspace', icon: LayoutDashboard },
    { id: 'document', label: 'Document preview', icon: FileText },
    { id: 'audit', label: 'Audit chain', icon: ShieldCheck },
  ];

  return (
    <div className="relative mx-auto w-full max-w-5xl">
      {/* Subtle restrained radial backdrop behind frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-6 h-56 rounded-full bg-[radial-gradient(ellipse_at_center,color-mix(in_oklch,var(--primary),transparent_88%),transparent_70%)]"
      />

      <div className="relative overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-lg)]">
        {/* Browser Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-subtle/60 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-border-strong/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-border-strong/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-border-strong/70" />
            </div>
            <span className="ml-2 inline-flex items-center gap-1.5 rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
              <Lock className="h-2.5 w-2.5" aria-hidden="true" />
              workspace preview
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Product preview views"
            className="inline-flex items-center rounded-md border border-border bg-surface p-0.5"
          >
            {tabs.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-label={label}
                  aria-selected={active}
                  onClick={() => setTab(id)}
                  className={cn(
                    'inline-flex min-h-6 items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors',
                    active
                      ? 'bg-[var(--accent)] text-[var(--primary)]'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Window Body */}
        <div className="grid min-h-[360px] md:grid-cols-[196px_1fr]">
          {/* Mini Sidebar */}
          <aside className="hidden md:flex flex-col border-r border-border bg-surface p-3.5">
            <div className="mb-4 px-1">
              <BrandLogo variant="horizontal" size="sm" decorative />
            </div>
            <div className="space-y-0.5 text-xs">
              {[
                ['Dashboard', false],
                ['Agreements', tab === 'workspace'],
                ['Documents', tab === 'document'],
                ['Templates', false],
                ['Deadlines', false],
                ['Audit & Integrity', tab === 'audit'],
              ].map(([label, active]) => (
                <div
                  key={String(label)}
                  className={cn(
                    'flex items-center justify-between rounded-md px-2.5 py-1.5 font-medium',
                    active
                      ? 'bg-[var(--accent)] text-[var(--primary)]'
                      : 'text-muted-foreground',
                  )}
                >
                  <span>{label}</span>
                </div>
              ))}
            </div>
            <div className="mt-auto rounded-md border border-border bg-subtle/50 p-2.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Illustrative data
              </p>
              <p className="mt-0.5 text-[11px] text-foreground/80 leading-snug">
                Sample layout for product walkthrough.
              </p>
            </div>
          </aside>

          {/* Main Preview Stage */}
          <div className="bg-background/60 p-4 sm:p-6">
            {tab === 'workspace' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[15px] font-semibold text-foreground">
                      Agreements repository
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Illustrative workspace snapshot showing lifecycle states
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status="COMPLETED" size="sm" />
                    <StatusBadge status="AWAITING_SIGNATURES" size="sm" />
                  </div>
                </div>

                {/* Mini summary strip */}
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { title: 'Structured drafts', sub: 'Step-by-step builder', icon: FileText },
                    { title: 'Multi-party signing', sub: 'Parallel or sequential', icon: PenLine },
                    { title: 'Audit integrity', sub: 'SHA-256 hash chain', icon: ShieldCheck },
                  ].map(({ title, sub, icon: Comp }) => (
                    <div
                      key={title}
                      className="rounded-lg border border-border bg-surface p-3"
                    >
                      <Comp className="h-4 w-4 text-[var(--primary)] mb-1.5" aria-hidden="true" />
                      <p className="text-xs font-semibold text-foreground">{title}</p>
                      <p className="text-[11px] text-muted-foreground hidden sm:block mt-0.5">
                        {sub}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Table */}
                <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-subtle/60 text-muted-foreground">
                        <th className="px-3.5 py-2 font-medium">Agreement</th>
                        <th className="px-3.5 py-2 font-medium hidden sm:table-cell">Counterparty</th>
                        <th className="px-3.5 py-2 font-medium">Status</th>
                        <th className="px-3.5 py-2 font-medium text-right hidden sm:table-cell">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {PREVIEW_AGREEMENTS.map((row) => (
                        <tr key={row.ref} className="hover:bg-subtle/40">
                          <td className="px-3.5 py-2.5">
                            <p className="font-medium text-foreground">{row.title}</p>
                            <p className="font-mono text-[10px] text-muted-foreground">{row.ref}</p>
                          </td>
                          <td className="px-3.5 py-2.5 text-muted-foreground hidden sm:table-cell">
                            {row.party}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <StatusBadge status={row.status} size="sm" />
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-medium text-foreground tabular-nums hidden sm:table-cell">
                            {row.value}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'document' && (
              <div className="mx-auto max-w-xl rounded-lg border border-border bg-surface p-6 sm:p-8 shadow-[var(--shadow-sm)]">
                <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    ACM-2026-041 · Executed preview
                  </span>
                  <StatusBadge status="COMPLETED" size="sm" />
                </div>
                <div style={{ fontFamily: 'var(--font-document)' }} className="space-y-3 text-foreground">
                  <h3 className="text-xl font-semibold">Master Services Agreement</h3>
                  <p className="text-[13px] leading-[1.7] text-muted-foreground">
                    1.0 Scope of Work — The Provider shall deliver the agreed project milestones
                    described in the attached statement of work, subject to review and sign-off by
                    all designated participants.
                  </p>
                  <p className="text-[13px] leading-[1.7] text-muted-foreground">
                    2.0 Confidentiality — Each party agrees to protect non-public information shared
                    under this agreement using reasonable safeguards for the term of engagement.
                  </p>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4 text-xs">
                  <div>
                    <p className="font-medium text-foreground inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                      Workspace Owner
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground mt-0.5">
                      Signed · Consent recorded
                    </p>
                  </div>
                  <div>
                    <p className="font-medium text-foreground inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                      Counterparty Signer
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground mt-0.5">
                      Signed · Access code verified
                    </p>
                  </div>
                </div>
              </div>
            )}

            {tab === 'audit' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[15px] font-semibold text-foreground">
                      Tamper-evident audit chain
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Every lifecycle and signature event links to the previous SHA-256 hash
                    </p>
                  </div>
                  <StatusBadge status="OK" label="Chain valid" size="sm" />
                </div>
                <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                  {PREVIEW_AUDIT.map((item, idx) => (
                    <div
                      key={item.seq}
                      className={cn(
                        'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 pb-3',
                        idx < PREVIEW_AUDIT.length - 1 && 'border-b border-border',
                        idx === PREVIEW_AUDIT.length - 1 && 'pb-0',
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 inline-flex h-5 w-7 shrink-0 items-center justify-center rounded bg-[var(--accent)] font-mono text-[10px] font-semibold text-[var(--primary)]">
                          {item.seq}
                        </span>
                        <div>
                          <p className="font-mono text-xs font-normal text-foreground">
                            {item.event}
                          </p>
                          <p className="text-[11px] text-muted-foreground inline-flex items-center gap-1.5">
                            <Clock3 className="h-3 w-3" aria-hidden="true" />
                            {item.actor} · {item.time}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-[10px] rounded border border-border bg-subtle px-2 py-0.5 text-muted-foreground self-start sm:self-center">
                        SHA-256 {item.hash}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="mt-3 text-center text-[11px] text-muted-foreground">
        Illustrative product preview using sample agreement entries.
      </p>
    </div>
  );
}
