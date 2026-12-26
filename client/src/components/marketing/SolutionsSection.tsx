import { Briefcase, Rocket, Building2, Users, Repeat } from 'lucide-react';
import { SectionHeading } from './SectionHeading';

const SOLUTIONS = [
  {
    icon: Briefcase,
    title: 'Freelancers & consultants',
    summary: 'Send clear proposals, statements of work, and milestone terms without juggling scattered attachments and email threads.',
  },
  {
    icon: Rocket,
    title: 'Startups & founding teams',
    summary: 'Keep NDAs, contractor engagements, and advisor agreements organized in one versioned workspace with fast signing links.',
  },
  {
    icon: Building2,
    title: 'Small & medium businesses',
    summary: 'Standardize category clauses and assign Owner, Admin, Member, and Viewer permissions across departments.',
  },
  {
    icon: Users,
    title: 'Internal business teams',
    summary: 'Route drafts through internal reviewers before dispatching to external counterparties for signature.',
  },
  {
    icon: Repeat,
    title: 'Recurring agreements',
    summary: 'Duplicate prior drafts, track upcoming expiration dates on the calendar, and schedule automated reminders ahead of deadlines.',
  },
] as const;

export function SolutionsSection() {
  return (
    <section
      id="solutions"
      aria-labelledby="solutions-heading"
      className="border-t border-border py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-12">
        <SectionHeading
          id="solutions-heading"
          eyebrow="Use cases"
          title="Built for teams who want clarity, not contract sprawl."
          description="Practical workflows adapted to everyday commercial agreements — from solo engagements to multi-party team operations."
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SOLUTIONS.map(({ icon: Icon, title, summary }) => (
            <article
              key={title}
              className="rounded-xl border border-border bg-surface p-5 space-y-2.5 transition-colors hover:border-[var(--border-strong)]"
            >
              <Icon className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
              <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">{summary}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
