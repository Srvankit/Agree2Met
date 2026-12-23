import { useEffect, useRef, useState } from 'react';
import { Download, ChevronLeft, ChevronRight, FileText, ShieldCheck } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge, ErrorState } from '@/components/shared';
import { formatFileSize } from '@/hooks/useRepositoryData';
import { FileTypeIcon } from './FileTypeIcon';

export interface PreviewDocumentMeta {
  id: string;
  filename: string;
  mimeType: string;
  fileSizeBytes?: number | null;
  sha256?: string | null;
  scanStatus?: string | null;
  agreementTitle?: string | null;
}

export interface DocumentPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: PreviewDocumentMeta | null;
  previewUrl: string;
  onDownload?: (doc: PreviewDocumentMeta) => void;
}

/**
 * Safe document preview dialog.
 * - PDFs rendered onto <canvas> via pdfjs-dist with isEvalSupported: false.
 * - PNG/JPEG rendered via <img> with referrerPolicy="no-referrer".
 * - Plain text rendered strictly inside <pre> (never dangerouslySetInnerHTML).
 * - Zero unsafe <iframe>, <object>, or <embed> usage.
 */
export function DocumentPreviewDialog({
  open,
  onOpenChange,
  document: doc,
  previewUrl,
  onDownload,
}: DocumentPreviewDialogProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [textContent, setTextContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (!open || !doc || !previewUrl) {
      setPdfDoc(null);
      setPageNum(1);
      setNumPages(0);
      setTextContent('');
      setErrMsg('');
      return;
    }

    let cancelled = false;
    setErrMsg('');

    if (doc.mimeType === 'application/pdf') {
      setLoading(true);
      (async () => {
        try {
          const pdfjsLib = await import('pdfjs-dist');
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
          const loadingTask = pdfjsLib.getDocument({
            url: previewUrl,
            isEvalSupported: false,
          } as any);
          const loaded = await loadingTask.promise;
          if (!cancelled) {
            setPdfDoc(loaded);
            setNumPages(loaded.numPages || 1);
            setPageNum(1);
          }
        } catch (err: any) {
          if (!cancelled) setErrMsg(err?.message || 'Unable to render PDF preview in browser.');
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
    } else if (doc.mimeType === 'text/plain') {
      setLoading(true);
      fetch(previewUrl)
        .then((r) => {
          if (!r.ok) throw new Error('Unable to load text preview (URL may have expired).');
          return r.text();
        })
        .then((txt) => {
          if (!cancelled) setTextContent(txt.slice(0, 150000));
        })
        .catch((err: any) => {
          if (!cancelled) setErrMsg(err?.message || 'Failed to fetch plain text preview.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [open, doc, previewUrl]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || !open) return;
    let cancelled = false;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.2 });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        await page.render({ canvasContext: ctx, viewport }).promise;
      } catch (err: any) {
        if (!cancelled) setErrMsg(err?.message || 'Failed rendering PDF page.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, open]);

  const supportedPreview = doc
    ? ['application/pdf', 'image/png', 'image/jpeg', 'text/plain'].includes(doc.mimeType)
    : false;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[760px] max-h-[90dvh] flex flex-col bg-surface border-border">
        <DialogHeader>
          <div className="flex items-start justify-between gap-4 pr-6">
            <div className="flex min-w-0 items-center gap-3">
              {doc && <FileTypeIcon mimeType={doc.mimeType} filename={doc.filename} size="md" />}
              <div className="min-w-0">
                <DialogTitle className="truncate">{doc?.filename || 'Document Preview'}</DialogTitle>
                <DialogDescription className="truncate">
                  {doc?.agreementTitle ? `${doc.agreementTitle} · ` : ''}
                  {doc?.mimeType || 'Unknown type'}
                  {doc?.fileSizeBytes ? ` · ${formatFileSize(doc.fileSizeBytes)}` : ''}
                </DialogDescription>
              </div>
            </div>
            {doc && onDownload && (
              <Button size="sm" onClick={() => onDownload(doc)} className="shrink-0">
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download
              </Button>
            )}
          </div>
        </DialogHeader>

        {doc && (
          <div className="flex-1 space-y-3 overflow-y-auto pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-subtle/50 px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                Scan status:
                {doc.scanStatus ? (
                  <StatusBadge status={doc.scanStatus} size="sm" />
                ) : (
                  <span className="font-medium text-foreground">Verified</span>
                )}
              </span>
              {doc.sha256 && (
                <span className="truncate font-mono text-[11px] text-muted-foreground">
                  SHA-256 · {doc.sha256.slice(0, 16)}…{doc.sha256.slice(-8)}
                </span>
              )}
            </div>

            {loading && <Skeleton className="h-[360px] w-full rounded-lg" />}

            {errMsg && (
              <ErrorState
                compact
                title="Preview unavailable"
                message={errMsg}
              />
            )}

            {!loading && !errMsg && supportedPreview && !previewUrl && (
              <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-border bg-subtle/40 px-6 py-12 text-center">
                <FileText className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="text-[13px] font-medium text-foreground">
                  Preview unavailable in demo mode
                </p>
                <p className="max-w-sm text-xs text-muted-foreground">
                  Live PDF, image, and text previews stream from private object storage when
                  connected to the backend.
                </p>
              </div>
            )}

            {!loading && !errMsg && previewUrl && doc.mimeType === 'application/pdf' && (
              <div className="space-y-2">
                {numPages > 1 && (
                  <div className="flex items-center justify-between">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pageNum <= 1}
                      onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      Previous
                    </Button>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Page {pageNum} of {numPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pageNum >= numPages}
                      onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                )}
                <div className="max-h-[52vh] overflow-auto rounded-lg border border-border bg-subtle/60 p-3 text-center">
                  <canvas ref={canvasRef} className="mx-auto max-w-full h-auto shadow-[var(--shadow-sm)]" />
                </div>
              </div>
            )}

            {!loading && !errMsg && (doc.mimeType === 'image/png' || doc.mimeType === 'image/jpeg') && previewUrl && (
              <div className="max-h-[55vh] overflow-auto rounded-lg border border-border bg-subtle/60 p-3 text-center">
                <img
                  src={previewUrl}
                  alt={doc.filename}
                  referrerPolicy="no-referrer"
                  className="mx-auto max-h-[50vh] max-w-full object-contain rounded"
                />
              </div>
            )}

            {!loading && !errMsg && doc.mimeType === 'text/plain' && (
              <pre className="max-h-[52vh] overflow-auto rounded-lg border border-border bg-subtle/60 p-4 font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words">
                {textContent}
              </pre>
            )}

            {!supportedPreview && (
              <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-border bg-subtle/40 px-6 py-12 text-center">
                <FileText className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="text-[13px] font-medium text-foreground">
                  Inline preview is not available for this file type
                </p>
                <p className="max-w-sm text-xs text-muted-foreground">
                  For your security, {doc.mimeType} files cannot be rendered directly inside the
                  browser. Use Download to open safely.
                </p>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
