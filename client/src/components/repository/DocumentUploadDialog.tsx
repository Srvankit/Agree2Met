import { useState, useRef, type DragEvent, type ChangeEvent } from 'react';
import { UploadCloud, X, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { attachmentsService } from '@/services/attachmentsService';
import { formatFileSize } from '@/hooks/useRepositoryData';
import { FileTypeIcon } from './FileTypeIcon';
import { cn } from '@/lib/utils';

const ALLOWED_EXTENSIONS = '.pdf,.png,.jpg,.jpeg,.txt,.docx,.xlsx';
const ALLOWED_MIME_LABELS = 'PDF, PNG, JPEG, TXT, DOCX, XLSX';

export interface UploadAgreementOption {
  id: string;
  title: string;
  referenceNumber?: string;
}

export interface DocumentUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agreements: UploadAgreementOption[];
  orgId?: string | undefined;
  maxUploadBytes?: number | undefined;
  onUploaded?: () => void;
}

export function DocumentUploadDialog({
  open,
  onOpenChange,
  agreements,
  orgId,
  maxUploadBytes = 10 * 1024 * 1024,
  onUploaded,
}: DocumentUploadDialogProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [agreementId, setAgreementId] = useState<string>(agreements[0]?.id || '');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const effectiveAgreementId = agreementId || agreements[0]?.id || '';

  const resetState = () => {
    setSelectedFile(null);
    setProgress(0);
    setError('');
    setSuccessMsg('');
    setUploading(false);
    abortRef.current = null;
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen && uploading) {
      abortRef.current?.abort();
    }
    if (!nextOpen) resetState();
    onOpenChange(nextOpen);
  };

  const validateAndSelect = (file: File | null) => {
    setError('');
    setSuccessMsg('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > maxUploadBytes) {
      setError(
        `File exceeds the maximum upload limit of ${formatFileSize(maxUploadBytes)}.`,
      );
      setSelectedFile(null);
      return;
    }
    const ext = `.${file.name.split('.').pop()?.toLowerCase() || ''}`;
    if (!ALLOWED_EXTENSIONS.split(',').includes(ext)) {
      setError(`Unsupported file type (${ext || 'unknown'}). Allowed: ${ALLOWED_MIME_LABELS}.`);
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0] || null;
    validateAndSelect(file);
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    validateAndSelect(e.target.files?.[0] || null);
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setError('Select a file to upload.');
      return;
    }
    if (!effectiveAgreementId) {
      setError('Choose an agreement to attach this file to.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setUploading(true);
    setProgress(0);
    setError('');
    setSuccessMsg('');

    try {
      await attachmentsService.uploadAttachment(effectiveAgreementId, selectedFile, {
        ...(orgId ? { orgId } : {}),
        onProgress: (pct) => setProgress(pct),
        signal: controller.signal,
      });
      setSuccessMsg('Uploaded successfully. Security scanning and checksum verification complete or queued.');
      setSelectedFile(null);
      onUploaded?.();
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setError('Upload cancelled.');
      } else {
        setError(err?.message || 'Upload failed. Please verify the file and try again.');
      }
    } finally {
      setUploading(false);
      abortRef.current = null;
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[500px] bg-surface border-border">
        <DialogHeader>
          <DialogTitle>Upload document</DialogTitle>
          <DialogDescription>
            Attach a supporting file to an agreement. Files are checksum-verified and scanned before
            download.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="upload-agreement-select" className="text-[13px]">
              Associated agreement
            </Label>
            {agreements.length === 0 ? (
              <p className="rounded-lg border border-border bg-subtle/50 px-3 py-2 text-xs text-muted-foreground">
                Create an agreement first to attach supporting documents.
              </p>
            ) : (
              <select
                id="upload-agreement-select"
                value={effectiveAgreementId}
                disabled={uploading}
                onChange={(e) => setAgreementId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-border bg-surface px-3 py-1 text-[13px] text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {agreements.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.title} {ag.referenceNumber ? `(${ag.referenceNumber})` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
            <div
              role="status"
              data-testid="demo-upload-disabled"
              className="rounded-xl border border-dashed border-border-strong bg-subtle/40 px-6 py-8 text-center text-xs text-muted-foreground"
            >
              File uploads are disabled in the public demonstration. Do not select real or
              sensitive documents.
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!uploading) setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => !uploading && inputRef.current?.click()}
              role="button"
              tabIndex={0}
              aria-label="Select file to upload"
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              className={cn(
                'flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                dragActive
                  ? 'border-[var(--primary-solid)] bg-[var(--accent)]/60'
                  : 'border-border-strong bg-subtle/40 hover:bg-subtle/70',
                uploading && 'pointer-events-none opacity-60',
              )}
            >
              <input
                ref={inputRef}
                type="file"
                accept={ALLOWED_EXTENSIONS}
                onChange={handleFileInput}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface text-[var(--primary)] shadow-[var(--shadow-xs)]">
                <UploadCloud className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13px] font-medium text-foreground">
                  Drop a file here, or click to browse
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {ALLOWED_MIME_LABELS} · Max {formatFileSize(maxUploadBytes)}
                </p>
              </div>
            </div>
          )}

          {selectedFile && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/70 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <FileTypeIcon mimeType={selectedFile.type} filename={selectedFile.name} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-foreground">
                    {selectedFile.name}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {formatFileSize(selectedFile.size)}
                  </p>
                </div>
              </div>
              {!uploading && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Remove selected file"
                  onClick={() => setSelectedFile(null)}
                  className="h-7 w-7"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          )}

          {uploading && (
            <div className="space-y-1.5" role="status" aria-live="polite">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Uploading…</span>
                <span className="font-mono tabular-nums">{progress}%</span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-subtle"
                role="progressbar"
                aria-label="Upload progress"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-[var(--primary-solid)] transition-[width] duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_78%)] bg-[var(--danger-bg)] px-3 py-2.5 text-xs text-[var(--danger)]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-[color-mix(in_oklch,var(--success),transparent_78%)] bg-[var(--success-bg)] px-3 py-2.5 text-xs text-[var(--success)]"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
            Private object storage · SHA-256 verified · Malware scan enforced before access
          </p>
        </div>

        <DialogFooter>
          {uploading ? (
            <Button variant="outline" onClick={() => abortRef.current?.abort()}>
              Cancel upload
            </Button>
          ) : (
            <Button variant="outline" onClick={() => handleClose(false)}>
              Close
            </Button>
          )}
          <Button
            onClick={handleUpload}
            loading={uploading}
            disabled={uploading || !selectedFile || !effectiveAgreementId}
          >
            {uploading ? `Uploading ${progress}%` : 'Upload document'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
