import { useState } from 'react';
import { Sparkles, ShieldAlert, FilePlus2, BookOpen, AlignLeft, MessageSquare } from 'lucide-react';
import { SectionHeading } from './SectionHeading';
import { aiDisclaimer } from '@/domain/lifecycle';
import { cn } from '@/lib/utils';

const AI_MODES = [
  {
    id: 'draft',
    label: 'Draft clause',
    icon: FilePlus2,
    prompt: 'Draft a mutual confidentiality clause with a 3-year survival period.',
    response:
      'Each party shall protect non-public information disclosed by the other party using reasonable safeguards and use it solely to fulfill this agreement. Obligations survive termination for three (3) years.',
    note: 'Insert directly into an unsaved agreement draft for manual review.',
  },
  {
    id: 'explain',
    label: 'Explain clause',
    icon: BookOpen,
    prompt: 'Explain the payment milestone and late-invoice clause in plain language.',
    response:
      'Invoices are issued upon completion of each agreed milestone and are payable within 30 days. Work may pause if an undisputed balance remains past due after written notice.',
    note: 'Summarizes strictly the text supplied in your request.',
  },
  {
    id: 'summarize',
    label: 'Summarize',
    icon: AlignLeft,
    prompt: 'Summarize scope, term, and termination conditions for this agreement.',
    response:
      'Covers project deliverables across three milestones, mutual confidentiality, standard IP ownership on full payment, and termination with 14 days written notice.',
    note: 'Designed for faster stakeholder review before signing.',
  },
  {
    id: 'risks',
    label: 'Review risks',
    icon: ShieldAlert,
    prompt: 'Check this draft against standard category checklist items.',
    response:
      'Checklist review: Confidentiality, Payment Terms, and Scope sections present. Consider reviewing Termination Notice and Dispute Resolution provisions with counsel.',
    note: 'Flags missing sections against the agreement category checklist.',
  },
  {
    id: 'chat',
    label: 'Chat',
    icon: MessageSquare,
    prompt: 'Which sections should we clarify before sending this SOW?',
    response:
      'Clarify acceptance criteria for Milestone 2, specify who covers third-party software costs, and confirm the final delivery date in the payment schedule.',
    note: 'Conversation history stays scoped to your organization.',
  },
] as const;

export function AiWorkspaceSection() {
  const [selected, setSelected] = useState<(typeof AI_MODES)[number]['id']>('draft');
  const current = AI_MODES.find((m) => m.id === selected) ?? AI_MODES[0];

  return (
    <section
      id="ai-workspace"
      aria-labelledby="ai-heading"
      className="border-t border-border py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 grid gap-10 lg:grid-cols-[1fr_1.15fr] items-center">
        <div className="space-y-6">
          <SectionHeading
            id="ai-heading"
            eyebrow="AI Assistant · Optional"
            title="A thoughtful second look, strictly under admin control."
            description="When configured by your operator and explicitly enabled by an organization admin, Agree2Met AI helps draft clauses, explain language, summarize terms, and highlight checklist gaps."
          />

          <ul className="space-y-3 text-[13px] text-muted-foreground list-none m-0 p-0">
            {[
              'Disabled by default until explicitly enabled with privacy acknowledgment.',
              'Contact details (emails, phone numbers, and IDs) are redacted before processing.',
              'Rate-limited per user and organization; drafting actions respect Viewer restrictions.',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p className="rounded-lg border border-border bg-subtle/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            {aiDisclaimer}
          </p>
        </div>

        {/* Interactive AI demo card */}
        <div className="min-w-0 rounded-xl border border-border bg-surface shadow-[var(--shadow-sm)] overflow-hidden">
          <div
            className="flex flex-nowrap gap-1 overflow-x-auto border-b border-border bg-subtle/50 p-2"
            role="tablist"
            aria-label="AI assistant modes"
          >
            {AI_MODES.map(({ id, label, icon: Icon }) => {
              const active = selected === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelected(id)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                    active
                      ? 'bg-surface text-[var(--primary)] shadow-[var(--shadow-xs)] border border-border'
                      : 'border border-transparent text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <div className="rounded-lg bg-[var(--accent)]/60 px-4 py-3 text-[13px] text-foreground">
              <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--primary)] mb-1">
                Example request
              </p>
              <p>{current.prompt}</p>
            </div>

            <div className="rounded-lg border border-border bg-background/60 px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                  Agree2Met AI · {current.label}
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">Illustrative</span>
              </div>
              <p
                style={{ fontFamily: current.id === 'draft' ? 'var(--font-document)' : undefined }}
                className="text-[13px] leading-[1.7] text-foreground"
              >
                {current.response}
              </p>
              <p className="border-t border-border pt-2 text-[11px] text-muted-foreground">
                {current.note}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
