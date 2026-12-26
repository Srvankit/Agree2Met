import { useState } from 'react';
import { FilePlus2, Users, Eye, PenLine, ShieldCheck } from 'lucide-react';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { SectionHeading } from './SectionHeading';
import { cn } from '@/lib/utils';

const STEPS = [
  {
    key: 'create',
    num: '01',
    title: 'Create',
    status: 'DRAFT',
    icon: FilePlus2,
    summary: 'Build structured drafts with guided details, parties, ordered clauses, and payment milestones.',
    detail:
      'Live document preview updates as you write, with debounced autosave and optimistic concurrency protection to prevent silent overwrites.',
    artifactTitle: 'New draft initialized',
    artifactMeta: '6-step builder · Live serif preview · Autosave',
  },
  {
    key: 'collaborate',
    num: '02',
    title: 'Collaborate',
    status: 'PENDING_REVIEW',
    icon: Users,
    summary: 'Invite organization members and assign signers, reviewers, or view-only participants.',
    detail:
      'Choose parallel or sequential signing order, attach supporting PDF/DOCX exhibits, and control workspace access with role-based permissions.',
    artifactTitle: 'Participants & roles assigned',
    artifactMeta: 'Owner · Admin · Member · Viewer · Parallel/Sequential',
  },
  {
    key: 'review',
    num: '03',
    title: 'Review',
    status: 'PENDING_REVIEW',
    icon: Eye,
    summary: 'Collect reviewer decisions and compare word-level differences across saved version snapshots.',
    detail:
      'Reviewers can approve or request changes with comments before dispatch. Restore any prior snapshot as a new draft without mutating history.',
    artifactTitle: 'Version v2 ready for dispatch',
    artifactMeta: 'Word-level diff · Non-destructive restore',
  },
  {
    key: 'sign',
    num: '04',
    title: 'Sign',
    status: 'AWAITING_SIGNATURES',
    icon: PenLine,
    summary: 'Dispatch private signing links with optional access codes and mandatory electronic consent.',
    detail:
      'Participants review frozen content, confirm consent, and apply drawn, typed, or uploaded signatures. Resend, revoke, or cancel cleanly anytime.',
    artifactTitle: 'Consent-first signing session',
    artifactMeta: 'Access code option · Drawn/Typed/Uploaded',
  },
  {
    key: 'manage',
    num: '05',
    title: 'Manage',
    status: 'COMPLETED',
    icon: ShieldCheck,
    summary: 'Archive executed PDFs, track deadlines, schedule reminders, and verify SHA-256 audit chains.',
    detail:
      'Once all required participants sign, executed PDFs are compiled and linked to an immutable hash-chained audit trail verifiable in your browser.',
    artifactTitle: 'Executed record sealed',
    artifactMeta: 'SHA-256 chain · Browser Web Crypto verification',
  },
] as const;

export function WorkflowSection() {
  const [activeKey, setActiveKey] = useState<(typeof STEPS)[number]['key']>('create');
  const active = STEPS.find((s) => s.key === activeKey) ?? STEPS[0];
  const ActiveIcon = active.icon;

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-heading"
      className="border-t border-border bg-subtle/30 py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
        <SectionHeading
          id="how-heading"
          eyebrow="Agreement lifecycle"
          title="From first draft to verified execution."
          description="Every transition follows explicit state rules so drafts freeze cleanly before signature and history remains tamper-evident."
        />

        {/* Interactive step selector */}
        <div
          role="tablist"
          aria-label="Agreement lifecycle steps"
          className="grid gap-2 sm:grid-cols-5"
        >
          {STEPS.map((step) => {
            const Icon = step.icon;
            const isActive = step.key === activeKey;
            return (
              <button
                key={step.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveKey(step.key)}
                className={cn(
                  'flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isActive
                    ? 'border-[var(--primary)] bg-surface shadow-[var(--shadow-sm)]'
                    : 'border-border bg-surface/60 hover:bg-surface',
                )}
              >
                <div className="flex w-full items-center justify-between mb-2">
                  <span
                    className={cn(
                      'font-mono text-[11px] font-semibold',
                      isActive ? 'text-[var(--primary)]' : 'text-muted-foreground',
                    )}
                  >
                    {step.num}
                  </span>
                  <Icon
                    className={cn(
                      'h-4 w-4',
                      isActive ? 'text-[var(--primary)]' : 'text-muted-foreground',
                    )}
                    aria-hidden="true"
                  />
                </div>
                <span className="text-sm font-semibold text-foreground">{step.title}</span>
              </button>
            );
          })}
        </div>

        {/* Active step panel */}
        <div
          role="tabpanel"
          className="grid gap-6 rounded-xl border border-border bg-surface p-6 sm:p-8 shadow-[var(--shadow-xs)] md:grid-cols-[1.2fr_1fr] items-center"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--primary)]">
                <ActiveIcon className="h-4 w-4" aria-hidden="true" />
              </span>
              <h3 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
                {active.num} · {active.title}
              </h3>
              <StatusBadge status={active.status} size="sm" />
            </div>
            <p className="text-[15px] leading-relaxed text-foreground">{active.summary}</p>
            <p className="text-[13px] leading-relaxed text-muted-foreground">{active.detail}</p>
          </div>

          <div className="rounded-lg border border-border bg-background/70 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-foreground">{active.artifactTitle}</p>
              <StatusBadge status={active.status} size="sm" />
            </div>
            <p className="font-mono text-[11px] text-muted-foreground">{active.artifactMeta}</p>
            <div className="flex items-center gap-1 pt-1" aria-hidden="true">
              {STEPS.map((s) => {
                const idx = STEPS.findIndex((x) => x.key === active.key);
                const sIdx = STEPS.findIndex((x) => x.key === s.key);
                return (
                  <span
                    key={s.key}
                    className={cn(
                      'h-1.5 flex-1 rounded-full transition-colors',
                      sIdx <= idx ? 'bg-[var(--primary-solid)]' : 'bg-border',
                    )}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
