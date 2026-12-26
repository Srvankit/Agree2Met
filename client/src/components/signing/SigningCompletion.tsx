import { Link } from '@tanstack/react-router';
import { CheckCircle2, Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface SigningCompletionProps {
  signerName: string;
  agreementStatus?: string;
  finalizingDocument?: boolean;
  role?: string;
  downloading?: boolean;
  checkingStatus?: boolean;
  onDownload: () => void;
  onCheckStatus: () => void;
}

/**
 * Post-signature / post-review confirmation view.
 * Strictly gates "Download Executed PDF" to COMPLETED agreements where the
 * executed PDF is finalized (!finalizingDocument). Never exposes premature downloads.
 */
export function SigningCompletion({
  signerName,
  agreementStatus,
  finalizingDocument = false,
  role,
  downloading = false,
  checkingStatus = false,
  onDownload,
  onCheckStatus,
}: SigningCompletionProps) {
  const isReviewer = String(role || '').toUpperCase() === 'REVIEWER';
  const isAgreementCompleted = agreementStatus === 'COMPLETED';
  const isFinalizingPdf = isAgreementCompleted && Boolean(finalizingDocument);
  const canDownloadExecuted = isAgreementCompleted && !isFinalizingPdf;

  return (
    <section className="mx-auto max-w-xl rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-sm)] sm:p-10">
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[color-mix(in_oklch,var(--success),transparent_72%)] bg-[var(--success-bg)] text-[var(--success)]">
        <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
      </div>

      <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
        {isReviewer ? 'Review Recorded' : 'Signature Recorded'}
      </h1>

      <p className="mx-auto mt-3 max-w-md text-[14px] leading-relaxed text-muted-foreground">
        Thank you, <strong className="font-medium text-foreground">{signerName}</strong>.{' '}
        {isReviewer ? (
          'Your review decision has been recorded and the agreement sender has been notified.'
        ) : (
          <>
            Your electronic signature record and audit timestamp have been saved.{' '}
            {canDownloadExecuted
              ? 'All required participants have signed and your executed PDF is ready to download.'
              : isFinalizingPdf
                ? 'The executed PDF is currently being finalized—you can check status shortly to download it.'
                : 'A copy of the executed PDF will be available once all required participants have signed.'}
          </>
        )}
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        {canDownloadExecuted && !isReviewer && (
          <Button type="button" disabled={downloading} onClick={onDownload}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {downloading ? 'Preparing PDF…' : 'Download Executed PDF'}
          </Button>
        )}
        {isFinalizingPdf && !isReviewer && (
          <Button type="button" variant="outline" disabled={checkingStatus} onClick={onCheckStatus}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Check PDF status
          </Button>
        )}
        <Button variant="ghost" asChild>
          <Link to="/">Back to Agree2Met →</Link>
        </Button>
      </div>
    </section>
  );
}
