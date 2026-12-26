import {
  FileText,
  PenLine,
  Users,
  Bell,
  BarChart3,
  FolderLock,
  Sparkles,
  Layers3,
  Check,
  ShieldCheck,
  CalendarDays,
} from 'lucide-react';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { SectionHeading } from './SectionHeading';

export function FeatureShowcase() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="border-t border-border py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-12">
        <SectionHeading
          id="features-heading"
          eyebrow="Platform capabilities"
          title="Everything required to manage agreements end to end."
          description="One structured workspace connecting drafting, collaboration, consent-first signing, document integrity, reminders, and analytics."
        />

        {/* Editorial Bento Grid */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          {/* Card 1: Agreements (Wide) */}
          <article className="min-w-0 md:col-span-4 flex flex-col justify-between rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)]">
            <div className="space-y-2 max-w-lg">
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                Agreements
              </h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Draft contracts step by step with structured clauses, payment milestones, live
                document preview, optimistic concurrency protection, and clear lifecycle states.
              </p>
            </div>
            <div className="mt-6 rounded-lg border border-border bg-background/70 p-4">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                {['1. Details', '2. Parties', '3. Clauses', '4. Payment', '5. Review', '6. Send'].map(
                  (step, idx) => (
                    <span
                      key={step}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                        idx === 2
                          ? 'bg-[var(--accent)] text-[var(--primary)] border border-[color-mix(in_oklch,var(--primary),transparent_80%)]'
                          : idx < 2
                            ? 'bg-surface text-foreground border border-border'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {step}
                    </span>
                  ),
                )}
              </div>
              <div className="rounded border border-border bg-surface px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-foreground">
                    3.0 Confidentiality &amp; Data Protection
                  </p>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    Autosaved · Version snapshot v2
                  </p>
                </div>
                <StatusBadge status="PENDING_REVIEW" size="sm" />
              </div>
            </div>
          </article>

          {/* Card 2: Signing */}
          <article className="min-w-0 md:col-span-2 flex flex-col justify-between rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)]">
            <div className="space-y-2">
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                <PenLine className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                Signing
              </h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Consent-first signing portal supporting drawn, typed, or uploaded signatures,
                access codes, resend, decline, and expiry controls.
              </p>
            </div>
            <div className="mt-6 rounded-lg border border-border bg-background/70 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs text-foreground">
                <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]">
                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
                Electronic consent accepted
              </div>
              <div className="rounded border border-dashed border-border-strong bg-surface py-3 text-center">
                <span
                  style={{ fontFamily: 'var(--font-document)' }}
                  className="text-lg italic text-foreground"
                >
                  Jordan Lee
                </span>
              </div>
            </div>
          </article>

          {/* Card 3: Document management */}
          <article className="min-w-0 md:col-span-3 flex flex-col justify-between rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)]">
            <div className="space-y-2">
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                <FolderLock className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                Document management
              </h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Generate executed PDFs, store private attachments with scan status tracking,
                compare word-level version diffs, and verify SHA-256 checksums.
              </p>
            </div>
            <div className="mt-6 space-y-2">
              {[
                ['Executed_MSA_v2.pdf', 'READY', 'SHA-256 · a91f…3c04'],
                ['Exhibit_A_Scope.pdf', 'CLEAN', 'SHA-256 · 4d82…9b1e'],
              ].map(([name, status, hash]) => (
                <div
                  key={name}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/70 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-foreground">{name}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">{hash}</p>
                  </div>
                  <StatusBadge status={status ?? 'DRAFT'} size="sm" />
                </div>
              ))}
            </div>
          </article>

          {/* Card 4: Parties & collaboration */}
          <article className="min-w-0 md:col-span-3 flex flex-col justify-between rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)]">
            <div className="space-y-2">
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                <Users className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                Parties &amp; collaboration
              </h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Assign signers and reviewers in parallel or sequential tiers, manage organization
                invitations, and enforce Owner, Admin, Member, and Viewer permissions.
              </p>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-2">
              {[
                ['Owner', 'Full workspace control'],
                ['Admin', 'Team & org settings'],
                ['Member', 'Create & manage drafts'],
                ['Viewer', 'Read-only access'],
              ].map(([role, desc]) => (
                <div key={role} className="rounded-md border border-border bg-background/70 px-3 py-2">
                  <p className="text-xs font-semibold text-foreground">{role}</p>
                  <p className="text-[11px] text-muted-foreground">{desc}</p>
                </div>
              ))}
            </div>
          </article>

          {/* Card 5: Reminders & notifications */}
          <article className="min-w-0 md:col-span-2 flex flex-col justify-between rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)]">
            <div className="space-y-2">
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                <Bell className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                Reminders &amp; notifications
              </h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Schedule signing nudges and expiration alerts with quiet hours, daily digest
                preferences, and in-app updates.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-2 rounded-md border border-border bg-background/70 px-3 py-2 text-xs text-muted-foreground">
              <CalendarDays className="h-3.5 w-3.5 text-[var(--warning)] shrink-0" aria-hidden="true" />
              <span>Signing reminder scheduled · 2d offset</span>
            </div>
          </article>

          {/* Card 6: Analytics */}
          <article className="min-w-0 md:col-span-2 flex flex-col justify-between rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)]">
            <div className="space-y-2">
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                Analytics
              </h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Track completion rates, turnaround trends, status breakdowns, and category volume
                with clean CSV exports.
              </p>
            </div>
            <div className="mt-5 flex items-end gap-1.5 h-10 px-1" aria-hidden="true">
              {[38, 62, 48, 76, 58, 88, 72].map((h, i) => (
                <span
                  key={i}
                  style={{ height: `${h}%` }}
                  className="flex-1 rounded-sm bg-[color-mix(in_oklch,var(--primary),transparent_65%)]"
                />
              ))}
            </div>
          </article>

          {/* Card 7: AI assistant (Optional) */}
          <article className="min-w-0 md:col-span-2 flex flex-col justify-between rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)]">
            <div className="space-y-2">
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                AI assistant (Optional)
              </h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Opt-in clause drafting, plain-language explanation, summaries, and risk checklists.
                Disabled unless enabled by an org admin.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-2 rounded-md border border-border bg-background/70 px-3 py-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)] shrink-0" aria-hidden="true" />
              <span>Contact details redacted first</span>
            </div>
          </article>
        </div>

        {/* Categories strip */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-border bg-surface px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
              <Layers3 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Agreement categories &amp; starter clauses
              </h3>
              <p className="text-xs text-muted-foreground">
                Organize agreements by category and prefill reusable clause sections when starting new drafts.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
            {['MSA', 'NDA', 'SOW', 'Consulting', 'Lease'].map((tag) => (
              <span
                key={tag}
                className="rounded border border-border bg-subtle px-2 py-0.5 font-mono"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
