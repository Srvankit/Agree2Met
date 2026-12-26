import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface ConsentConfirmationProps {
  title: string;
  referenceNumber?: string;
  signerName: string;
  signerEmail: string;
  role: string;
  consentText: string;
  identityNotice: string;
  signatureRecordNotice: string;
  consent: boolean;
  busy: boolean;
  onConsentChange: (checked: boolean) => void;
  onContinue: () => void;
  onDecline: () => void;
}

/**
 * Affirmative electronic consent gate (never pre-checked).
 * Displays backend-provided identity and signature record notices accurately.
 */
export function ConsentConfirmation({
  title,
  referenceNumber,
  signerName,
  signerEmail,
  role,
  consentText,
  identityNotice,
  signatureRecordNotice,
  consent,
  busy,
  onConsentChange,
  onContinue,
  onDecline,
}: ConsentConfirmationProps) {
  return (
    <section className="space-y-6 rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)] sm:p-8">
      <div className="space-y-2 border-b border-border pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-[var(--accent)] px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--primary)]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Electronic consent
          </span>
          {referenceNumber && (
            <span className="font-mono text-xs text-muted-foreground">{referenceNumber}</span>
          )}
        </div>
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground leading-tight">
          {title}
        </h1>
        <p className="text-[13px] text-muted-foreground">
          Invited: <strong className="font-medium text-foreground">{signerName}</strong> (
          {signerEmail}) · Role: <strong className="font-medium text-foreground">{role}</strong>
        </p>
      </div>

      <div className="space-y-4">
        <label
          htmlFor="signing-consent-checkbox"
          className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-subtle/50 p-4 transition-colors hover:border-[var(--primary)]/50"
        >
          <input
            id="signing-consent-checkbox"
            type="checkbox"
            checked={consent}
            onChange={(e) => onConsentChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-[var(--primary-solid)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
          />
          <span className="text-[14px] font-medium leading-relaxed text-foreground">
            {consentText}
          </span>
        </label>

        <div className="space-y-2 rounded-lg border border-border bg-surface px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          <p>{identityNotice}</p>
          <p>{signatureRecordNotice}</p>
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="outline" disabled={busy} onClick={onDecline}>
          Decline to sign
        </Button>
        <Button type="button" disabled={!consent || busy} onClick={onContinue}>
          {busy ? 'Recording consent…' : 'Review document →'}
        </Button>
      </div>
    </section>
  );
}
