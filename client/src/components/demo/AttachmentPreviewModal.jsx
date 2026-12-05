import { useEffect, useRef, useState } from 'react';
import { Download, ChevronLeft, ChevronRight, FileText, ShieldCheck } from 'lucide-react';
import { Button, Modal, Skeleton } from './ui';
import s from '../../pages/pages.module.css';

export function AttachmentPreviewModal({ open, onClose, attachment, previewUrl, onDownload }) {
  const canvasRef = useRef(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [textContent, setTextContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (!open || !attachment || !previewUrl) {
      setPdfDoc(null);
      setPageNum(1);
      setNumPages(0);
      setTextContent('');
      setErrMsg('');
      return;
    }

    let cancelled = false;
    setErrMsg('');

    if (attachment.mimeType === 'application/pdf') {
      setLoading(true);
      (async () => {
        try {
          const pdfjsLib = await import('pdfjs-dist');
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
          const loadingTask = pdfjsLib.getDocument({
            url: previewUrl,
            isEvalSupported: false,
          });
          const doc = await loadingTask.promise;
          if (!cancelled) {
            setPdfDoc(doc);
            setNumPages(doc.numPages || 1);
            setPageNum(1);
          }
        } catch (err) {
          if (!cancelled) setErrMsg(err?.message || 'Unable to render PDF preview in browser.');
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
    } else if (attachment.mimeType === 'text/plain') {
      setLoading(true);
      fetch(previewUrl)
        .then((r) => r.text())
        .then((txt) => {
          if (!cancelled) setTextContent(txt.slice(0, 150000));
        })
        .catch(() => {
          if (!cancelled) setErrMsg('Failed to fetch plain text preview.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [open, attachment, previewUrl]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || !open) return;
    let cancelled = false;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.25 });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        await page.render({ canvasContext: ctx, viewport }).promise;
      } catch (err) {
        if (!cancelled) setErrMsg(err?.message || 'Failed rendering PDF page.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, open]);

  return (
    <Modal open={open} onClose={onClose} title={attachment?.sanitizedFilename || 'Attachment Preview'}>
      {attachment && (
        <div className={s.stack}>
          <div className={s.between} style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className={s.flex} style={{ gap: 8 }}>
              <ShieldCheck size={16} />
              <small className={s.muted}>
                {attachment.mimeType} · {Math.max(1, Math.round(Number(attachment.fileSizeBytes || 0) / 1024))} KB · Scan:{' '}
                <b>{attachment.scanStatus}</b>
              </small>
            </div>
            {onDownload && (
              <Button icon={Download} variant="primary" onClick={() => onDownload(attachment)}>
                Download
              </Button>
            )}
          </div>

          {attachment.sha256 && <div className={s.hash}>SHA-256 {attachment.sha256}</div>}

          {loading && <Skeleton />}
          {errMsg && (
            <div className={s.error} role="alert">
              {errMsg}
            </div>
          )}

          {attachment.mimeType === 'application/pdf' && !loading && !errMsg && (
            <div className={s.stack}>
              {numPages > 1 && (
                <div className={s.between}>
                  <Button
                    icon={ChevronLeft}
                    disabled={pageNum <= 1}
                    onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <small className={s.muted}>
                    Page {pageNum} of {numPages}
                  </small>
                  <Button
                    icon={ChevronRight}
                    disabled={pageNum >= numPages}
                    onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              )}
              <div style={{ maxHeight: 500, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 6, padding: 8, textAlign: 'center', background: 'var(--subtle)' }}>
                <canvas ref={canvasRef} style={{ maxWidth: '100%', height: 'auto' }} />
              </div>
            </div>
          )}

          {(attachment.mimeType === 'image/png' || attachment.mimeType === 'image/jpeg') && previewUrl && (
            <div style={{ maxHeight: 500, overflow: 'auto', textAlign: 'center', border: '1px solid var(--border)', borderRadius: 6, padding: 8 }}>
              <img
                src={previewUrl}
                alt={attachment.sanitizedFilename}
                referrerPolicy="no-referrer"
                style={{ maxWidth: '100%', maxHeight: 460, objectFit: 'contain' }}
              />
            </div>
          )}

          {attachment.mimeType === 'text/plain' && !loading && !errMsg && (
            <pre
              style={{
                maxHeight: 420,
                overflow: 'auto',
                padding: 12,
                background: 'var(--subtle)',
                borderRadius: 6,
                border: '1px solid var(--border)',
                fontSize: 12,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {textContent}
            </pre>
          )}

          {!['application/pdf', 'image/png', 'image/jpeg', 'text/plain'].includes(attachment.mimeType) && (
            <div className={s.panel} style={{ padding: 20, textAlign: 'center' }}>
              <FileText size={32} style={{ margin: '0 auto 8px' }} />
              <p className={s.muted}>
                Inline preview is not available for Office documents ({attachment.mimeType}). Use Download to open safely.
              </p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
