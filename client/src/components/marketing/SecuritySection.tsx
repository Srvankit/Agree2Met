import { Lock, FolderLock, Link2, KeyRound, ShieldCheck, FileSearch } from 'lucide-react';
import { SectionHeading } from './SectionHeading';

const SECURITY_CONTROLS = [
  {
    icon: Lock,
    title: 'Encryption in transit',
    text: 'Traffic travels over HTTPS/TLS with Strict-Transport-Security headers and origin-restricted CORS.',
  },
  {
    icon: FolderLock,
    title: 'Private storage',
    text: 'Agreement PDFs and uploaded attachments live in private object storage accessed through short-lived signed URLs.',
  },
  {
    icon: Link2,
    title: 'Tamper-evident audit trail',
    text: 'Lifecycle, consent, and signing events are chained sequentially with SHA-256 hashes for verifiable integrity.',
  },
  {
    icon: KeyRound,
    title: 'Role-based access',
    text: 'Organization-scoped Owner, Admin, Member, and Viewer permissions backed by HttpOnly session cookies and CSRF checks.',
  },
  {
    icon: ShieldCheck,
    title: 'Access-code signing gates',
    text: 'Optional per-signer access codes with attempt lockouts, anti-caching headers, and strict Referrer-Policy on signing routes.',
  },
  {
    icon: FileSearch,
    title: 'Client-side checksum checks',
    text: 'Verify downloaded PDFs or attachments locally using browser Web Crypto SHA-256 without re-uploading sensitive files.',
  },
] as const;

export function SecuritySection() {
  return (
    <section
      id="security"
      aria-labelledby="security-heading"
      className="border-t border-border bg-subtle/30 py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-12">
        <SectionHeading
          id="security-heading"
          eyebrow="Security & integrity"
          title="Practical safeguards built into the workflow."
          description="Security controls implemented directly in the application architecture — without inflated certification claims."
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SECURITY_CONTROLS.map(({ icon: Icon, title, text }) => (
            <article
              key={title}
              className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] space-y-2.5"
            >
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">{text}</p>
            </article>
          ))}
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[color-mix(in_oklch,var(--primary),transparent_80%)] bg-[var(--accent)]/60 p-5 text-[13px] leading-relaxed text-foreground">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
          <p>
            Agree2Met provides basic electronic signature workflows and a beta workspace. Legal
            validity depends on jurisdiction and document type, and users should consult qualified
            counsel before relying on electronic signatures for binding agreements.
          </p>
        </div>
      </div>
    </section>
  );
}
