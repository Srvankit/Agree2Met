import { useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  Clock,
  KeyRound,
  Link2Off,
  RefreshCw,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';

export type NonReadyPortalState =
  | 'loading'
  | 'access_code'
  | 'waiting'
  | 'expired'
  | 'declined'
  | 'rate_limited'
  | 'network_error'
  | 'invalid';

export interface SigningSessionStateProps {
  state: NonReadyPortalState;
  error?: string;
  accessCodeError?: string;
  agreementTitle?: string;
  partyName?: string;
  waitingDetails?: {
    agreementTitle?: string;
    currentSignerSequence?: number;
    signingSequence?: number;
  } | null;
  loading?: boolean;
  onVerifyAccessCode?: (code: string) => void;
  onRetry?: () => void;
}

const GENERIC_INVALID_MSG =
  'This link is no longer valid. Check your latest email from Agree2Met or ask the sender to resend.';

/**
 * Accessible state views for every non-ready signing invitation outcome.
 * Never renders raw signing tokens, stack traces, or anti-enumeration details.
 */
export function SigningSessionState({
  state,
  error,
  accessCodeError,
  agreementTitle,
  partyName,
  waitingDetails,
  loading = false,
  onVerifyAccessCode,
  onRetry,
}: SigningSessionStateProps) {
  const [accessCode, setAccessCode] = useState('');

  if (state === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mx-auto max-w-2xl space-y-5 rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)] sm:p-8"
      >
        <div className="space-y-2.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <div className="space-y-3 pt-2">
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-10 w-44" />
        </div>
        <p className="sr-only">Loading signing session…</p>
      </div>
    );
  }

  if (state === 'access_code') {
    const handleSubmit = (e: FormEvent) => {
      e.preventDefault();
      if (!accessCode.trim() || loading) return;
      onVerifyAccessCode?.(accessCode);
    };

    return (
      <section className="mx-auto max-w-md rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-sm)] sm:p-8">
        <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-[var(--accent)] text-[var(--primary)]">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
          Enter access code
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          {agreementTitle ? (
            <>
              <strong className="font-medium text-foreground">{agreementTitle}</strong> requires an
              access code provided by the sender
              {partyName ? ` for ${partyName}` : ''}.
            </>
          ) : (
            'This invitation requires an access code provided by the agreement sender.'
          )}
        </p>

        {accessCodeError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px] text-[var(--danger)]"
          >
            {accessCodeError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="signing-access-code">Access code</Label>
            <Input
              id="signing-access-code"
              type="password"
              autoComplete="one-time-code"
              required
              autoFocus
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              placeholder="Enter access code"
              className="bg-surface"
            />
          </div>
          <Button type="submit" className="w-full" disabled={!accessCode.trim() || loading}>
            {loading ? 'Verifying…' : 'Verify & Open Document'}
          </Button>
        </form>
      </section>
    );
  }

  if (state === 'waiting') {
    const title = waitingDetails?.agreementTitle || agreementTitle;
    return (
      <section className="mx-auto max-w-lg rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-xs)]">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-[var(--warning-bg)] text-[var(--warning)]">
          <Clock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
          Waiting for previous signer
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          {title ? (
            <>
              <strong className="font-medium text-foreground">{title}</strong> uses sequential
              signing.
            </>
          ) : (
            'This agreement uses sequential signing.'
          )}{' '}
          Your turn begins automatically once earlier participants finish signing. You will receive
          a new email invitation when it is your turn.
        </p>
        {waitingDetails?.signingSequence && waitingDetails?.currentSignerSequence && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-md border border-border bg-subtle px-3 py-1.5 font-mono text-xs text-muted-foreground tabular-nums">
            Current step {waitingDetails.currentSignerSequence} · Your step{' '}
            {waitingDetails.signingSequence}
          </p>
        )}
      </section>
    );
  }

  if (state === 'expired') {
    return (
      <section className="mx-auto max-w-lg rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-xs)]">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-[var(--warning-bg)] text-[var(--warning)]">
          <Clock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
          Signing link expired
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          {error ||
            'This signing invitation has expired. Ask the agreement sender to resend a fresh invitation.'}
        </p>
        <div className="mt-6">
          <Button variant="outline" asChild>
            <Link to="/">Return to Agree2Met</Link>
          </Button>
        </div>
      </section>
    );
  }

  if (state === 'declined') {
    return (
      <section className="mx-auto max-w-lg rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-xs)]">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] text-[var(--danger)]">
          <XCircle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
          Agreement declined
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          This agreement{agreementTitle ? ` (${agreementTitle})` : ''} has been declined. The
          agreement sender has been notified.
        </p>
        <div className="mt-6">
          <Button variant="outline" asChild>
            <Link to="/">Return to Agree2Met</Link>
          </Button>
        </div>
      </section>
    );
  }

  if (state === 'rate_limited') {
    return (
      <section
        role="alert"
        className="mx-auto max-w-lg rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-xs)]"
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] text-[var(--danger)]">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
          Too many attempts
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          {error || 'Too many attempts. Please wait briefly before trying again.'}
        </p>
      </section>
    );
  }

  if (state === 'network_error') {
    return (
      <section
        role="alert"
        className="mx-auto max-w-lg rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-xs)]"
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-subtle text-muted-foreground">
          <WifiOff className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
          Connection error
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          {error ||
            'Unable to reach Agree2Met right now. Check your internet connection and retry.'}
        </p>
        {onRetry && (
          <div className="mt-6">
            <Button onClick={onRetry}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </Button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      role="alert"
      className="mx-auto max-w-lg rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-xs)]"
    >
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-subtle text-muted-foreground">
        <Link2Off className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
        Link unavailable
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{GENERIC_INVALID_MSG}</p>
      <div className="mt-6">
        <Button variant="outline" asChild>
          <Link to="/">Return to Agree2Met</Link>
        </Button>
      </div>
    </section>
  );
}
