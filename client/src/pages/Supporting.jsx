import { useState, useEffect } from 'react';
import { FileText, Download, Search, Eye, HardDrive } from 'lucide-react';
import { useWorkspace } from '../context/Workspace';
import { Button, Input, Select, EmptyState, Badge, Skeleton } from '../components/demo/ui';
import { AgreementLink } from '../components/demo/Shell';
import { AttachmentPreviewModal } from '../components/demo/AttachmentPreviewModal';
import { attachmentsService } from '../services/attachmentsService';
import { documentsService } from '../services/documentsService';
import { download, documentText } from '../services/mock';
import { Deadlines } from './Deadlines';
import { Notifications } from './Notifications';
import { Team } from './Team';
import { Templates } from './Templates';
import { Analytics } from './Analytics';
import s from './pages.module.css';

/**
 * Legacy compatibility dispatcher.
 * All workspace pages now live in dedicated modules:
 * Deadlines.tsx, Notifications.tsx, Team.tsx, Templates.tsx, Analytics.tsx, Documents.tsx.
 * The `documents` branch is preserved strictly for existing test compatibility
 * (`phase10-documents-integrity.test.tsx`).
 */
export function Supporting({ page }) {
  if (page === 'deadlines') return <Deadlines />;
  if (page === 'notifications') return <Notifications />;
  if (page === 'team') return <Team />;
  if (page === 'templates') return <Templates />;
  if (page === 'analytics') return <Analytics />;
  return <LegacyDocumentsCompat />;
}

function LegacyDocumentsCompat() {
  const { data, toast } = useWorkspace();
  const isDocumentsReal = documentsService.isReal();
  const rows = data.agreements.filter((a) => a.org === data.org && !a.archived);

  const [search, setSearch] = useState('');
  const [realDocuments, setRealDocuments] = useState([]);
  const [loadingDocuments, setLoadingDocuments] = useState(false);
  const [docPage, setDocPage] = useState(1);
  const [docTotalPages, setDocTotalPages] = useState(1);
  const [docKind, setDocKind] = useState('ALL');
  const [storageUsage, setStorageUsage] = useState(null);
  const [libPreviewOpen, setLibPreviewOpen] = useState(false);
  const [libPreviewAtt, setLibPreviewAtt] = useState(null);
  const [libPreviewUrl, setLibPreviewUrl] = useState('');

  useEffect(() => {
    if (!isDocumentsReal) return;
    let active = true;
    (async () => {
      setLoadingDocuments(true);
      try {
        if (attachmentsService.isLibraryReal()) {
          const [libRes, usageRes] = await Promise.all([
            attachmentsService.listUnifiedLibrary(
              { page: docPage, limit: 12, kind: docKind, search: search.trim() || undefined },
              data.org,
            ),
            attachmentsService.getStorageUsage(data.org).catch(() => null),
          ]);
          if (!active) return;
          setRealDocuments(libRes.items || []);
          setDocTotalPages(libRes.pagination?.totalPages || 1);
          if (usageRes) setStorageUsage(usageRes);
        } else {
          const res = await documentsService.listOrganizationDocuments(
            { page: docPage, limit: 12, search: search.trim() || undefined },
            data.org,
          );
          if (!active) return;
          setRealDocuments(res.documents || []);
          setDocTotalPages(res.pagination?.totalPages || 1);
        }
      } catch (e) {
        console.warn('Failed to load org documents:', e);
      } finally {
        if (active) setLoadingDocuments(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isDocumentsReal, docPage, docKind, search, data.org]);

  return (
    <main className={s.page}>
      <div className={s.heading}>
        <div>
          <h1>Documents</h1>
          <p>Your agreement documents, all in one place.</p>
        </div>
      </div>

      <div className={s.toolbar}>
        <div className={s.search}>
          <Search />
          <Input
            placeholder="Search documents…"
            aria-label="Search documents"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setDocPage(1);
            }}
          />
        </div>
        {isDocumentsReal && attachmentsService.isLibraryReal() && (
          <Select
            label="Type"
            aria-label="Filter document type"
            value={docKind}
            onChange={(e) => {
              setDocKind(e.target.value);
              setDocPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All files' },
              { value: 'PDF', label: 'Generated PDFs' },
              { value: 'ATTACHMENT', label: 'Attachments' },
            ]}
          />
        )}
      </div>

      {isDocumentsReal && storageUsage && (
        <div className={s.panel} style={{ marginBottom: 16 }}>
          <div className={s.between}>
            <strong>
              <HardDrive size={15} /> Storage Usage
            </strong>
            <span className={s.muted}>
              {Math.round((storageUsage.usedBytes / (1024 * 1024)) * 10) / 10} MB of{' '}
              {Math.round(storageUsage.quotaBytes / (1024 * 1024))} MB ({storageUsage.percentUsed}%) ·{' '}
              {storageUsage.documentCount} PDFs · {storageUsage.attachmentCount} attachments
            </span>
          </div>
          <div
            style={{
              marginTop: 8,
              height: 8,
              borderRadius: 999,
              background: 'var(--bg-subtle, #e2e8f0)',
              overflow: 'hidden',
            }}
            role="progressbar"
            aria-label="Organization storage quota usage"
            aria-valuenow={storageUsage.percentUsed}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              style={{
                width: `${Math.min(100, storageUsage.percentUsed)}%`,
                height: '100%',
                background:
                  storageUsage.percentUsed > 85 ? 'var(--danger, #dc2626)' : 'var(--accent, #2563eb)',
              }}
            />
          </div>
        </div>
      )}

      {isDocumentsReal ? (
        loadingDocuments ? (
          <Skeleton />
        ) : realDocuments.length ? (
          <>
            <div className={s.listCards}>
              {realDocuments.map((doc) => {
                const isAttachment = doc.kind === 'ATTACHMENT';
                const title = doc.agreementTitle || doc.agreement?.title || 'Agreement Document';
                const agId = doc.agreementId || doc.agreement?.id;
                const refNum = doc.referenceNumber || doc.agreement?.referenceNumber || agId;
                const filename = doc.filename || `${title}.pdf`;
                const sizeKb = doc.fileSizeBytes
                  ? Math.max(1, Math.round(Number(doc.fileSizeBytes) / 1024))
                  : null;

                const handleOpenPreview = async () => {
                  try {
                    if (isAttachment) {
                      const dl = await attachmentsService.getDownloadUrl(agId, doc.id, 'inline', data.org);
                      setLibPreviewAtt({
                        id: doc.id,
                        originalFilename: dl.filename || filename,
                        mimeType: dl.mimeType || doc.mimeType,
                        fileSizeBytes: dl.fileSizeBytes ?? doc.fileSizeBytes,
                        sha256: dl.sha256 || doc.sha256,
                      });
                      setLibPreviewUrl(dl.downloadUrl);
                    } else {
                      const dl = await documentsService.downloadDocument(doc.id, data.org);
                      setLibPreviewAtt({
                        id: doc.id,
                        originalFilename: dl.filename || filename,
                        mimeType: 'application/pdf',
                        fileSizeBytes: doc.fileSizeBytes,
                        sha256: doc.sha256,
                      });
                      setLibPreviewUrl(dl.downloadUrl);
                    }
                    setLibPreviewOpen(true);
                  } catch (err) {
                    toast(err.message || 'Preview failed');
                  }
                };

                const handleDownload = async () => {
                  try {
                    const dl = isAttachment
                      ? await attachmentsService.getDownloadUrl(agId, doc.id, 'attachment', data.org)
                      : await documentsService.downloadDocument(doc.id, data.org);
                    await documentsService.triggerBrowserDownload(dl.downloadUrl, dl.filename || filename);
                  } catch (err) {
                    toast(err.message || 'Download failed');
                  }
                };

                return (
                  <article className={s.agreementCard} key={`${doc.kind || 'PDF'}-${doc.id}`}>
                    <FileText className={s.muted} />
                    {agId ? (
                      <AgreementLink id={agId}>
                        <h3>{filename}</h3>
                      </AgreementLink>
                    ) : (
                      <h3>{filename}</h3>
                    )}
                    <p>
                      {title} · {refNum}
                      {doc.versionNumber ? ` · v${doc.versionNumber}` : ''}
                      {isAttachment ? ' · Attachment' : ' · Generated PDF'}
                    </p>
                    <div className={s.between}>
                      <Badge
                        status={
                          doc.status === 'READY' || doc.status === 'CLEAN' || doc.status === 'SKIPPED'
                            ? 'Completed'
                            : doc.status === 'FAILED' || doc.status === 'INFECTED'
                              ? 'Rejected'
                              : 'Pending Review'
                        }
                      />
                      <span className={s.muted}>
                        {doc.pageCount ? `${doc.pageCount} p. · ` : ''}
                        {sizeKb ? `${sizeKb} KB` : ''}
                      </span>
                    </div>
                    {doc.status === 'READY' || isAttachment ? (
                      <div className={s.rowActions}>
                        <Button icon={Eye} onClick={handleOpenPreview}>
                          Preview
                        </Button>
                        <Button icon={Download} onClick={handleDownload}>
                          Download
                        </Button>
                      </div>
                    ) : doc.status === 'FAILED' ? (
                      <span className={s.error}>{doc.errorMessage || 'Generation failed'}</span>
                    ) : (
                      <Button disabled icon={Download}>
                        Rendering…
                      </Button>
                    )}
                  </article>
                );
              })}
            </div>
            {docTotalPages > 1 && (
              <div className={s.between} style={{ marginTop: 12 }}>
                <Button disabled={docPage <= 1} onClick={() => setDocPage((p) => Math.max(1, p - 1))}>
                  Previous
                </Button>
                <span className={s.muted}>
                  Page {docPage} of {docTotalPages}
                </span>
                <Button
                  disabled={docPage >= docTotalPages}
                  onClick={() => setDocPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            title="No documents found"
            text="Generate a PDF or upload supporting attachments inside any agreement to populate your documents library."
          />
        )
      ) : (
        <div className={s.listCards}>
          {rows
            .filter((a) => a.title.toLowerCase().includes(search.toLowerCase()))
            .map((a) => (
              <article className={s.agreementCard} key={a.id}>
                <FileText className={s.muted} />
                <AgreementLink id={a.id}>
                  <h3>{a.title}</h3>
                </AgreementLink>
                <p>
                  {a.id} · {a.category}
                </p>
                <Badge status={a.status} />
                <Button icon={Download} onClick={() => download(`${a.id}.txt`, documentText(a))}>
                  Download document
                </Button>
              </article>
            ))}
        </div>
      )}

      <AttachmentPreviewModal
        open={libPreviewOpen}
        onClose={() => {
          setLibPreviewOpen(false);
          setLibPreviewUrl('');
        }}
        attachment={libPreviewAtt}
        previewUrl={libPreviewUrl}
        onDownload={async () => {
          if (!libPreviewAtt) return;
          try {
            if (libPreviewAtt.mimeType === 'application/pdf' && docKind === 'PDF') {
              const dl = await documentsService.downloadDocument(libPreviewAtt.id, data.org);
              await documentsService.triggerBrowserDownload(dl.downloadUrl, dl.filename);
            } else {
              await documentsService.triggerBrowserDownload(
                libPreviewUrl,
                libPreviewAtt.originalFilename,
              );
            }
          } catch (err) {
            toast(err.message || 'Download failed');
          }
        }}
      />
    </main>
  );
}
