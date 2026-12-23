import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { SectionHeading } from './SectionHeading';

const FAQS = [
  {
    q: 'What does Agree2Met do?',
    a: 'Agree2Met brings structured agreement drafting, multi-party review, consent-first electronic signing, private document storage, reminders, and SHA-256 tamper-evident audit trails into a single workspace.',
  },
  {
    q: 'How does the signing workflow verify what was agreed?',
    a: 'Every agreement version hashes its canonical snapshot and chains lifecycle, consent, and signature records using sequential SHA-256 hashes. Users can also verify local file checksums directly in the browser.',
  },
  {
    q: 'Can we export agreements and audit trails?',
    a: 'Yes. Workspaces support generated draft PDFs, executed PDFs with signing evidence, CSV analytics exports, and private document attachments stored behind short-lived signed URLs.',
  },
  {
    q: 'Is the AI assistant enabled by default?',
    a: 'No. The AI assistant is optional and only active when configured by the server operator and explicitly enabled by an organization owner or administrator. Contact details are redacted prior to processing.',
  },
  {
    q: 'How do team roles and collaboration work?',
    a: 'Workspaces support Owner, Admin, Member, and Viewer roles with email invitations. Agreements can route participants sequentially or in parallel, including dedicated reviewers who approve or request changes.',
  },
  {
    q: 'Does Agree2Met guarantee legal validity in every jurisdiction?',
    a: 'No. Agree2Met provides basic electronic signature workflows. Legal validity depends on jurisdiction and document type; consult qualified counsel for formal legal advice.',
  },
  {
    q: 'How do I get started?',
    a: 'Create an account (when registration is open or with an invitation link), verify your email address, and launch your first agreement draft from the guided builder.',
  },
] as const;

export function FAQSection() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="border-t border-border bg-subtle/30 py-20 sm:py-24"
    >
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-10">
        <SectionHeading
          id="faq-heading"
          eyebrow="FAQ"
          title="Frequently asked questions"
          description="Straight answers about how Agree2Met works today."
          align="center"
        />

        <Accordion type="single" collapsible className="rounded-xl border border-border bg-surface px-6 shadow-[var(--shadow-xs)]">
          {FAQS.map((item, idx) => (
            <AccordionItem key={item.q} value={`faq-${idx}`} className="border-border last:border-b-0">
              <AccordionTrigger className="text-left text-[14px] font-medium text-foreground hover:no-underline hover:text-[var(--primary)] py-4">
                {item.q}
              </AccordionTrigger>
              <AccordionContent className="text-[13px] leading-relaxed text-muted-foreground pb-4">
                {item.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
