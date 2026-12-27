import { useState, useEffect, useCallback, useMemo } from 'react';
import '../styles/document-fonts.css';
import { Download, PenLine, ArrowRight, FileCheck2 } from 'lucide-react';
import { Document } from '../components/demo/Document';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  SigningPortalLayout,
  SigningProgress,
  SigningSessionState,
  ConsentConfirmation,
  SignatureCapture,
  SigningCompletion,
} from '@/components/signing';
import { signingService } from '../services/signingService';

const DEFAULT_CONSENT_TEXT =
  'I consent to transact electronically and to apply my electronic signature to this document.';
const DEFAULT_IDENTITY_NOTICE =
  'Signer identity is established by access to the invitation sent to their email address (and an access code where used). Agree2Met does not independently verify identity.';
const DEFAULT_RECORD_NOTICE =
  'This is a basic electronic signature record, not a certificate-based digital signature; legal validity depends on jurisdiction and document type.';
const GENERIC_INVALID_LINK_MSG =
  'This link is no longer valid. Check your latest email from Agree2Met or ask the sender to resend.';

/** @param {{ token?: string | null | undefined }} props */
export function Signing({ token: propToken = null }) {
  // Token extraction: prop or URL hash fragment (immediately stripped from URL bar)
  const [token, setToken] = useState(() => {
    if (propToken) return propToken;
    if (typeof window !== 'undefined' && window.location.hash) {
      return window.location.hash.replace(/^#/, '');
    }
    return '';
  });

  useEffect(() => {
    if (propToken) {
      setToken(propToken);
      return;
    }
    const syncHashToken = () => {
      if (typeof window !== 'undefined' && window.location.hash) {
        const nextTok = window.location.hash.replace(/^#/, '');
        if (nextTok) {
          setToken(nextTok);
          window.history.replaceState(null, '', window.location.pathname);
        }
      }
    };
    syncHashToken();
    window.addEventListener('hashchange', syncHashToken);
    return () => window.removeEventListener('hashchange', syncHashToken);
  }, [propToken]);

  // Session & portal state (never cached in QueryClient or localStorage)
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [portalState, setPortalState] = useState('loading');
  const [portalDetails, setPortalDetails] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Access code error state
  const [accessCodeError, setAccessCodeError] = useState('');

  // Step flow: 0 = Consent, 1 = Review, 2 = Sign, 3 = Complete
  const [step, setStep] = useState(0);
  const [consent, setConsent] = useState(false);

  // Signature capture state (Draw | Type | Upload)
  const [mode, setMode] = useState('Draw');
  const [typed, setTyped] = useState('');
  const [signature, setSignature] = useState('');

  // Decline & Reviewer decision dialogs
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewComment, setReviewComment] = useState('');

  // Download state
  const [downloading, setDownloading] = useState(false);

  const loadSession = useCallback(
    async (codeToTry = '') => {
      if (!token) {
        setLoading(false);
        setPortalState('invalid');
        setError(GENERIC_INVALID_LINK_MSG);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const sess = await signingService.openSigning(token, codeToTry || undefined);
        if (sess.requiresAccessCode) {
          setSession(sess);
          setPortalState('access_code');
          setAccessCodeError('');
          return;
        }
        setSession(sess);
        setPortalState('ready');
        setAccessCodeError('');
        if (sess.hasSigned || sess.status === 'SIGNED') {
          setStep(3);
        } else if (sess.hasConsented || sess.status === 'CONSENTED') {
          setConsent(true);
          setStep(1);
        } else {
          setStep(0);
        }
      } catch (err) {
        const statusCode = err?.statusCode ?? 0;
        const code = err?.code || '';

        if (statusCode === 401) {
          setPortalState('access_code');
          setAccessCodeError(err.message || 'Invalid access code. Please try again.');
        } else if (statusCode === 409 && code === 'WAITING_FOR_PREVIOUS_SIGNER') {
          setPortalState('waiting');
          setPortalDetails(err?.details?.[0] || null);
          setError(err.message || 'Waiting for previous signer(s) to finish before your turn.');
        } else if (statusCode === 410 && code === 'INVITATION_EXPIRED') {
          setPortalState('expired');
          setError(err.message || 'This signing link has expired.');
        } else if (statusCode === 410 && code === 'INVITATION_DECLINED') {
          setPortalState('declined');
          setError('This agreement was declined.');
        } else if (statusCode === 429) {
          setPortalState('rate_limited');
          setError(err.message || 'Too many attempts. Please wait briefly before trying again.');
        } else if (statusCode === 0) {
          setPortalState('network_error');
          setError('Unable to reach Agree2Met right now. Check your internet connection and retry.');
        } else {
          setPortalState('invalid');
          setError(GENERIC_INVALID_LINK_MSG);
        }
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    loadSession('');
  }, [loadSession]);

  const handleConsent = async () => {
    if (!consent || busy) {
      if (!consent) setError('You must check the electronic consent box to proceed.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signingService.giveConsent(token);
      setStep(1);
    } catch (err) {
      setError(err?.message || 'Failed to record electronic consent.');
    } finally {
      setBusy(false);
    }
  };

  const handleSign = async () => {
    if (busy) return;
    setError('');

    if (mode === 'Type' && (!typed.trim() || typed.trim().length < 2)) {
      setError('Please type your full name (at least 2 characters) to sign.');
      return;
    }
    if ((mode === 'Draw' || mode === 'Upload') && !signature) {
      setError('Please provide your signature image.');
      return;
    }

    setBusy(true);
    try {
      const signRes = await signingService.signDocument({
        token,
        signatureType: mode === 'Draw' ? 'DRAWN' : mode === 'Type' ? 'TYPED' : 'UPLOADED',
        typedName: mode === 'Type' ? typed.trim() : undefined,
        signatureData: mode === 'Type' ? undefined : signature,
        documentHash: session?.contentHash,
      });
      setSession((prev) =>
        prev
          ? {
              ...prev,
              hasSigned: true,
              status: 'SIGNED',
              agreementStatus: signRes.status,
              finalizingDocument: signRes.status === 'COMPLETED',
            }
          : null,
      );
      setStep(3);
    } catch (err) {
      if (err?.code === 'ALREADY_SIGNED') {
        setStep(3);
      } else {
        setError(err?.message || 'Failed to submit electronic signature.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (declineReason.trim().length < 5) {
      setError('A reason of at least 5 characters is required to decline.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signingService.declineDocument(token, declineReason.trim());
      setDeclineOpen(false);
      setPortalState('declined');
    } catch (err) {
      setError(err?.message || 'Failed to decline agreement.');
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (decision) => {
    if (busy) return;
    if (decision === 'CHANGES_REQUESTED' && reviewComment.trim().length < 5) {
      setError('Please include a comment of at least 5 characters when requesting changes.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signingService.submitReview(token, decision, reviewComment.trim() || undefined);
      setReviewOpen(false);
      setSession((prev) =>
        prev
          ? { ...prev, status: decision === 'APPROVED' ? 'SIGNED' : 'DECLINED', hasSigned: true }
          : null,
      );
      setStep(3);
    } catch (err) {
      setError(err?.message || 'Failed to submit review.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    setError('');
    try {
      const res = await signingService.downloadDocument(token);
      if (res.downloadUrl && res.downloadUrl !== '#') {
        window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
      } else {
        setError('Document download link will be available once all counterparties have executed.');
      }
    } catch (err) {
      setError(err?.message || 'Executed document is still being finalized. Please try again shortly.');
    } finally {
      setDownloading(false);
    }
  };

  const displayAgreement = useMemo(() => {
    if (!session?.document) return null;
    const doc = session.document;
    return {
      id: doc.referenceNumber || doc.id,
      title: doc.title,
      category: doc.category?.name || 'General Agreement',
      deadline: doc.expirationDate ? String(doc.expirationDate).split('T')[0] : '2026-12-31',
      value: doc.paymentTerms?.totalAmount ? Number(doc.paymentTerms.totalAmount) : 0,
      milestones: (doc.paymentTerms?.milestones || []).map((m) => ({
        title: m.name,
        amount:
          m.amount ||
          (doc.paymentTerms?.totalAmount ? (doc.paymentTerms.totalAmount * m.percentage) / 100 : 0),
      })),
      clauses: (doc.clauses || []).map((c) => ({
        title: `${c.sectionNumber} ${c.title}`,
        text: c.content,
      })),
      parties: (doc.parties || []).map((p) => ({
        name: p.name,
        email: p.email || (p.id === session.participantId ? session.email : ''),
        signed: p.status === 'SIGNED' || (p.id === session.participantId && session.hasSigned),
      })),
    };
  }, [session]);

  if (loading) {
    return (
      <SigningPortalLayout sessionLabel="Signing Session">
        <SigningSessionState state="loading" />
      </SigningPortalLayout>
    );
  }

  if (portalState !== 'ready') {
    const headerLabel =
      portalState === 'waiting'
        ? 'Sequential Signing'
        : portalState === 'access_code'
          ? 'Verification Required'
          : 'Signing Portal';

    return (
      <SigningPortalLayout sessionLabel={headerLabel}>
        <SigningSessionState
          state={portalState}
          error={error}
          accessCodeError={accessCodeError}
          agreementTitle={session?.agreementTitle || session?.document?.title}
          partyName={session?.partyName || session?.name}
          waitingDetails={portalDetails}
          loading={loading}
          onVerifyAccessCode={(code) => loadSession(code)}
          onRetry={() => loadSession('')}
        />
      </SigningPortalLayout>
    );
  }

  if (!token || !session) {
    return (
      <SigningPortalLayout sessionLabel="Signing Portal">
        <SigningSessionState state="invalid" error={error} />
      </SigningPortalLayout>
    );
  }

  if (session.status === 'DECLINED') {
    return (
      <SigningPortalLayout
        sessionLabel="Signing Portal"
        agreementRef={session.document?.referenceNumber}
      >
        <SigningSessionState
          state="declined"
          agreementTitle={session.document?.title}
        />
      </SigningPortalLayout>
    );
  }

  const consentText = session.consentText || DEFAULT_CONSENT_TEXT;
  const identityNotice = session.identityNotice || DEFAULT_IDENTITY_NOTICE;
  const signatureRecordNotice = session.signatureRecordNotice || DEFAULT_RECORD_NOTICE;
  const isReviewer = String(session.role || '').toUpperCase() === 'REVIEWER';

  return (
    <SigningPortalLayout
      sessionLabel={isReviewer ? 'Review Session' : 'Signing Session'}
      agreementRef={session.document?.referenceNumber}
    >
      <SigningProgress currentStep={step} role={session.role} />

      {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' && (
        <div
          role="status"
          data-testid="signing-demo-notice"
          className="mb-5 rounded-lg border border-[color-mix(in_oklch,var(--warning),transparent_65%)] bg-[var(--warning-bg)] px-4 py-2.5 text-xs font-medium text-[var(--warning)]"
        >
          Simulated signing demonstration only — no real document is executed, no cryptographic certificate is issued, and no data leaves your browser.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] px-4 py-3 text-[13px] font-medium text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {step === 0 && (
        <ConsentConfirmation
          title={session.document?.title || 'Agreement Invitation'}
          referenceNumber={session.document?.referenceNumber}
          signerName={session.name}
          signerEmail={session.email}
          role={session.role}
          consentText={consentText}
          identityNotice={identityNotice}
          signatureRecordNotice={signatureRecordNotice}
          consent={consent}
          busy={busy}
          onConsentChange={(checked) => {
            setConsent(checked);
            if (checked) setError('');
          }}
          onContinue={handleConsent}
          onDecline={() => {
            setError('');
            setDeclineOpen(true);
          }}
        />
      )}

      {step === 1 && (
        <div className="space-y-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-2xl">
                Document review
              </h1>
              <p className="text-[13px] text-muted-foreground">
                Please review all clauses, payment terms, and attachments before proceeding.
              </p>
            </div>
            <span className="inline-flex w-fit items-center gap-1.5 rounded-md border border-border bg-subtle px-2.5 py-1 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
              <FileCheck2 className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
              Sequence #{session.signingSequence}
            </span>
          </div>

          {displayAgreement && (
            <div className="min-w-0">
              <Document agreement={displayAgreement} />
            </div>
          )}

          {session.attachments?.length > 0 && (
            <section className="rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)]">
              <h2 className="mb-3 text-[15px] font-semibold text-foreground">
                Supporting attachments ({session.attachments.length})
              </h2>
              <ul className="divide-y divide-border">
                {session.attachments.map((att) => (
                  <li
                    key={att.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-foreground">
                        {att.sanitizedFilename}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {att.mimeType} ·{' '}
                        {Math.max(1, Math.round(Number(att.fileSizeBytes || 0) / 1024))} KB ·
                        SHA-256 {String(att.sha256 || '').slice(0, 12)}…
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          const dl = await signingService.downloadAttachment(
                            token,
                            att.id,
                            'attachment',
                          );
                          window.open(dl.downloadUrl, '_blank', 'noopener,noreferrer');
                        } catch (err) {
                          setError(err?.message || 'Failed to download attachment.');
                        }
                      }}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex flex-col-reverse gap-2.5 rounded-xl border border-border bg-surface px-5 py-4 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setError('');
                setDeclineOpen(true);
              }}
            >
              Decline to sign
            </Button>
            {isReviewer ? (
              <Button
                type="button"
                onClick={() => {
                  setError('');
                  setReviewOpen(true);
                }}
              >
                Submit Review Decision
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button type="button" onClick={() => setStep(2)}>
                <PenLine className="h-4 w-4" aria-hidden="true" />
                Continue to signature →
              </Button>
            )}
          </div>
        </div>
      )}

      {step === 2 && (
        <SignatureCapture
          signerName={session.name}
          documentTitle={session.document?.title || 'Agreement'}
          mode={mode}
          typed={typed}
          signature={signature}
          identityNotice={identityNotice}
          signatureRecordNotice={signatureRecordNotice}
          busy={busy}
          onModeChange={(nextMode) => {
            setMode(nextMode);
            setSignature('');
            setError('');
          }}
          onTypedChange={setTyped}
          onSignatureChange={setSignature}
          onFileError={(msg) => setError(msg)}
          onBack={() => {
            setError('');
            setStep(1);
          }}
          onSubmit={handleSign}
        />
      )}

      {step === 3 && (
        <SigningCompletion
          signerName={session.name}
          agreementStatus={session.agreementStatus}
          finalizingDocument={Boolean(session.finalizingDocument)}
          role={session.role}
          downloading={downloading}
          checkingStatus={loading}
          onDownload={handleDownload}
          onCheckStatus={() => loadSession('')}
        />
      )}

      {/* Accessible Decline Dialog */}
      <Dialog open={declineOpen} onOpenChange={(next) => !busy && setDeclineOpen(next)}>
        <DialogContent className="bg-popover border-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Decline this agreement</DialogTitle>
            <DialogDescription>
              Provide a reason for declining to sign. This will be recorded in the agreement audit
              trail and the sender will be notified.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleDecline} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="decline-reason-input">
                Reason for declining (minimum 5 characters)
              </Label>
              <Textarea
                id="decline-reason-input"
                value={declineReason}
                required
                minLength={5}
                onChange={(e) => setDeclineReason(e.target.value)}
                placeholder="e.g. Disagree with payment terms in clause 3.2"
                className="bg-surface"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setDeclineOpen(false)}
              >
                Keep reviewing
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={busy || declineReason.trim().length < 5}
              >
                {busy ? 'Declining…' : 'Confirm decline'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Accessible Reviewer Decision Dialog */}
      <Dialog open={reviewOpen} onOpenChange={(next) => !busy && setReviewOpen(next)}>
        <DialogContent className="bg-popover border-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Submit review decision</DialogTitle>
            <DialogDescription>
              Approve this agreement or request changes from the sender. A comment is required when
              requesting changes.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="review-comment-input">Comments or requested revisions</Label>
              <Textarea
                id="review-comment-input"
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="e.g. Terms look good; approved."
                className="bg-surface"
              />
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setReviewOpen(false)}
              >
                Cancel
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => handleReview('CHANGES_REQUESTED')}
                >
                  Request Changes
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReview('APPROVED')}
                >
                  Approve Document
                </Button>
              </div>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </SigningPortalLayout>
  );
}
