import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import '../styles/document-fonts.css';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Share2,
  Download,
  Printer,
  Plus,
  Trash2,
  ShieldCheck,
  Send,
  Copy,
  FileText,
  Clock3,
  PenLine,
  X,
  History,
  Diff,
  LockKeyhole,
  Sparkles,
  Upload,
  Eye,
  RotateCcw,
} from 'lucide-react';
import { useWorkspace } from '../context/Workspace';
import {
  Button,
  Badge,
  Tabs,
  Modal,
  Input,
  Select,
  EmptyState,
  Avatar,
  Textarea,
  IconButton,
  Skeleton,
} from '../components/demo/ui';
import { AgreementActions } from '../components/demo/AgreementTable';
import { Document } from '../components/demo/Document';
import { AttachmentPreviewModal } from '../components/demo/AttachmentPreviewModal';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { AgreementDetailHeader } from '../components/workflow/AgreementDetailHeader';
import { AgreementOverviewStrip } from '../components/workflow/AgreementOverviewStrip';
import { DetailTabs } from '../components/workflow/DetailTabs';
import { DetailErrorState } from '../components/workflow/DetailErrorState';
import { AppLink } from '../components/demo/Shell';
import { validActions, canEdit, canWrite } from '../domain/lifecycle';
import { money, dateLabel, download as mockDownload, documentText, verifyAudit } from '../services/mock';
import { isServiceReal } from '../services/serviceMode';
import { isAuthRequiredError, sanitizeAuthErrorMessage } from '../lib/redirect';
import { SessionRequiredState } from '../components/demo/RequireAuth';
import { agreementsService } from '../services/agreementsService';
import { documentsService } from '../services/documentsService';
import { attachmentsService } from '../services/attachmentsService';
import { integrityService } from '../services/integrityService';
import { remindersService } from '../services/remindersService';
import s from './pages.module.css';

export function Detail({ id }) {
  const { data, update, editAgreement, toast, user, openAiDrawer } = useWorkspace();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isReal = isServiceReal('agreements') || isServiceReal('agreements-read');

  const [tab, setTab] = useState('Overview');
  const [share, setShare] = useState(false);
  const [invite, setInvite] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [ver1, setVer1] = useState('1');
  const [ver2, setVer2] = useState('1');
  const [reminder, setReminder] = useState('');
  const [verify, setVerify] = useState('');
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState('');

  // Real backend detail state
  const [realAgreement, setRealAgreement] = useState(null);
  const [realVersions, setRealVersions] = useState([]);
  const [v1Detail, setV1Detail] = useState(null);
  const [v2Detail, setV2Detail] = useState(null);
  const [loading, setLoading] = useState(isReal);
  const [error, setError] = useState(null);

  // Phase 7 Collaboration & Signing state
  const [signingStatus, setSigningStatus] = useState(null);
  const [sendModalOpen, setSendModalOpen] = useState(false);
  const [sendExpiryDays, setSendExpiryDays] = useState(30);
  const [sendMessage, setSendMessage] = useState('');
  const [sendAccessCodes, setSendAccessCodes] = useState({});
  const [sendingInProgress, setSendingInProgress] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelingInProgress, setCancelingInProgress] = useState(false);
  const [resendingPartyId, setResendingPartyId] = useState(null);
  const [revokingPartyId, setRevokingPartyId] = useState(null);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Phase 8 Reminders state
  const [realReminders, setRealReminders] = useState([]);
  const [remRecipientType, setRemRecipientType] = useState('SIGNER');
  const [remPartyId, setRemPartyId] = useState('');
  const [remMessage, setRemMessage] = useState('');
  const [remBusy, setRemBusy] = useState(false);

  // Phase 10 Attachments, Version Diff/Restore & Integrity state
  const [realAttachments, setRealAttachments] = useState([]);
  const [attachmentsLoading, setAttachmentsLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const uploadAbortRef = useRef(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewAtt, setPreviewAtt] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [serverDiff, setServerDiff] = useState(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [restoringVersion, setRestoringVersion] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(null);
  const [integrityChecks, setIntegrityChecks] = useState([]);
  const [integrityBusy, setIntegrityBusy] = useState(false);
  const [localVerifyResult, setLocalVerifyResult] = useState(null);

  const loadSigningStatus = useCallback(async () => {
    if (!isReal || !id) return;
    try {
      const res = await agreementsService.getSigningStatus(id, data.org);
      setSigningStatus(res);
    } catch (err) {
      console.warn('Failed to load signing status:', err);
    }
  }, [isReal, id, data.org]);

  const loadAgreementReminders = useCallback(async () => {
    if (!isReal || !remindersService.isReal() || !id) return;
    try {
      const items = await remindersService.listAgreementReminders(id, data.org);
      setRealReminders(items || []);
    } catch (err) {
      console.warn('Failed to load agreement reminders:', err);
    }
  }, [isReal, id, data.org]);

  const loadAttachments = useCallback(async () => {
    if (!isReal || !attachmentsService.isReal() || !id) return;
    setAttachmentsLoading(true);
    try {
      const list = await attachmentsService.listAttachments(id, data.org);
      setRealAttachments(list || []);
    } catch (err) {
      console.warn('Failed to load attachments:', err);
    } finally {
      setAttachmentsLoading(false);
    }
  }, [isReal, id, data.org]);

  const loadIntegrityChecks = useCallback(async () => {
    if (!isReal || !integrityService.isReal() || !id) return;
    try {
      const list = await integrityService.listChecks(id, data.org);
      setIntegrityChecks(list || []);
    } catch (err) {
      console.warn('Failed to load integrity checks:', err);
    }
  }, [isReal, id, data.org]);

  const loadRealDetail = useCallback(async () => {
    if (!isReal || !id) return;
    setLoading(true);
    setError(null);
    setRealReminders([]);
    setRealAttachments([]);
    setIntegrityChecks([]);
    try {
      const [res, versionsList] = await Promise.all([
        agreementsService.getAgreementById(id, data.org),
        agreementsService.getVersions(id, data.org).catch(() => []),
      ]);
      setRealAgreement(res);
      setRealVersions(versionsList || []);
      if (versionsList && versionsList.length > 0) {
        const latestNum = versionsList[0].versionNumber;
        const prevNum = versionsList.length > 1 ? versionsList[1].versionNumber : latestNum;
        setVer1(String(prevNum));
        setVer2(String(latestNum));
      }
      // Tab-specific resources (signingStatus, reminders, attachments, integrityChecks)
      // are fetched lazily by the active-tab useEffect below to avoid redundant initial calls.
    } catch (err) {
      console.warn('Failed to load agreement detail:', err);
      const statusCode = Number(err?.statusCode ?? err?.status ?? 0);
      setError({
        isAuth: isAuthRequiredError(err),
        statusCode,
        code: err?.code || undefined,
        message: sanitizeAuthErrorMessage(
          statusCode >= 500
            ? 'We could not load this agreement right now due to a temporary server issue. Please try again.'
            : statusCode === 0
              ? 'Unable to reach Agree2Met. Check your internet connection and retry.'
              : err?.message || 'Agreement not found or access denied.',
          statusCode,
        ),
      });
    } finally {
      setLoading(false);
    }
  }, [isReal, id, data.org]);

  useEffect(() => {
    if (tab === 'Parties') {
      loadSigningStatus();
    } else if (tab === 'Reminders' && realAgreement) {
      loadAgreementReminders();
    } else if (tab === 'Files' && realAgreement) {
      loadAttachments();
    } else if (tab === 'Activity & Audit' && realAgreement) {
      loadIntegrityChecks();
    }
  }, [tab, realAgreement, loadSigningStatus, loadAgreementReminders, loadAttachments, loadIntegrityChecks]);

  useEffect(() => {
    setOrigin(window.location.origin);
    loadRealDetail();
  }, [loadRealDetail]);

  // Load version details & server structured diff lazily when the Versions tab is active.
  // Deduplicates identical versions and skips self-diff (from === to).
  useEffect(() => {
    if (tab !== 'Versions' || !isReal || !id || !realVersions.length) return;
    const v1Num = Number(ver1);
    const v2Num = Number(ver2);
    if (!Number.isFinite(v1Num) || !Number.isFinite(v2Num)) return;
    let active = true;

    async function loadVersionDetails() {
      setDiffLoading(true);
      try {
        if (v1Num === v2Num) {
          const single = await agreementsService.getVersion(id, v1Num, data.org).catch(() => null);
          if (active) {
            setV1Detail(single);
            setV2Detail(single);
            setServerDiff(null);
          }
          return;
        }
        const [d1, d2, diffRes] = await Promise.all([
          agreementsService.getVersion(id, v1Num, data.org).catch(() => null),
          agreementsService.getVersion(id, v2Num, data.org).catch(() => null),
          agreementsService.compareVersions(id, v1Num, v2Num, data.org).catch(() => null),
        ]);
        if (active) {
          setV1Detail(d1);
          setV2Detail(d2);
          setServerDiff(diffRes);
        }
      } catch (err) {
        console.warn('Failed to load version snapshots:', err);
      } finally {
        if (active) setDiffLoading(false);
      }
    }

    loadVersionDetails();
    return () => {
      active = false;
    };
  }, [tab, isReal, id, ver1, ver2, realVersions, data.org]);

  // Compute section diff between v1 and v2 for Versions tab (before any early returns per Rules of Hooks)
  const sectionDiff = useMemo(() => {
    if (!v1Detail?.content?.clauses && !v2Detail?.content?.clauses) return [];
    const c1 = v1Detail?.content?.clauses || [];
    const c2 = v2Detail?.content?.clauses || [];

    const map1 = new Map(c1.map((c) => [c.title, c]));
    const map2 = new Map(c2.map((c) => [c.title, c]));

    const diffList = [];

    // Check clauses in V2
    for (const clause2 of c2) {
      const clause1 = map1.get(clause2.title);
      if (!clause1) {
        diffList.push({
          type: 'ADDED',
          title: clause2.title,
          sectionNumber: clause2.sectionNumber,
          v1Text: null,
          v2Text: clause2.content,
        });
      } else if (clause1.content !== clause2.content) {
        diffList.push({
          type: 'MODIFIED',
          title: clause2.title,
          sectionNumber: clause2.sectionNumber,
          v1Text: clause1.content,
          v2Text: clause2.content,
        });
      } else {
        diffList.push({
          type: 'UNCHANGED',
          title: clause2.title,
          sectionNumber: clause2.sectionNumber,
          v1Text: clause1.content,
          v2Text: clause2.content,
        });
      }
    }

    // Check deleted clauses (in V1 but not in V2)
    for (const clause1 of c1) {
      if (!map2.has(clause1.title)) {
        diffList.push({
          type: 'DELETED',
          title: clause1.title,
          sectionNumber: clause1.sectionNumber,
          v1Text: clause1.content,
          v2Text: null,
        });
      }
    }

    return diffList;
  }, [v1Detail, v2Detail]);

  const mockAgreement = data.agreements?.find((x) => x.id === id && x.org === data.org);

  if (loading) {
    return (
      <main className={s.page}>
        <Skeleton />
      </main>
    );
  }

  // Format real agreement into presentation shape
  let a = mockAgreement;
  if (isReal && realAgreement) {
    a = {
      id: realAgreement.id,
      title: realAgreement.title,
      referenceNumber: realAgreement.referenceNumber,
      client: realAgreement.parties?.[0]?.companyName || realAgreement.parties?.[0]?.name || 'Counterparty',
      category: realAgreement.category?.name || 'General Agreement',
      status:
        realAgreement.status === 'COMPLETED'
          ? 'Completed'
          : realAgreement.status === 'DRAFT'
            ? 'Draft'
            : realAgreement.status === 'PENDING_REVIEW'
              ? 'Pending Review'
              : realAgreement.status === 'AWAITING_SIGNATURES'
                ? 'Awaiting Signatures'
                : realAgreement.status === 'PARTIALLY_SIGNED'
                  ? 'Partially Signed'
                  : realAgreement.status === 'EXPIRED'
                    ? 'Expired'
                    : realAgreement.status === 'CANCELLED'
                      ? 'Cancelled'
                      : 'Sent',
      rawStatus: realAgreement.status,
      signingOrder: realAgreement.signingOrder || 'PARALLEL',
      finalizingDocument: Boolean(realAgreement.finalizingDocument || signingStatus?.finalizingDocument),
      documents: realAgreement.documents || [],
      reviewResponses: realAgreement.reviewResponses || [],
      rowVersion: realAgreement.rowVersion,
      value: realAgreement.paymentTerms?.totalAmount ? Number(realAgreement.paymentTerms.totalAmount) : 0,
      deadline: realAgreement.expirationDate ? String(realAgreement.expirationDate).split('T')[0] : '2026-12-31',
      created: String(realAgreement.createdAt).split('T')[0],
      description: realAgreement.description,
      parties: (realAgreement.parties || []).map((p) => ({
        id: p.id,
        name: p.name,
        companyName: p.companyName,
        email: p.email,
        signed: p.status === 'SIGNED',
        role: p.role,
        signingSequence: p.signingSequence,
        status: p.status,
      })),
      clauses: (realAgreement.clauses || []).map((c) => ({
        title: `${c.sectionNumber} ${c.title}`,
        text: c.content,
      })),
      audit: (realAgreement.auditTrail?.events || []).map((ev) => ({
        seq: ev.seq,
        action: ev.eventType.replace(/_/g, ' '),
        actorType: ev.actorType,
        actor: ev.actorName || ev.actorEmail || 'System',
        ipAddress: ev.ipAddress,
        userAgent: ev.userAgent,
        date: ev.createdAt,
        hash: ev.eventHash,
        previousHash: ev.previousEventHash,
      })),
      auditVerification: realAgreement.auditTrail?.verification,
      files: [],
      reminders: [],
      versions: realVersions.map((v) => ({
        name: `v${v.versionNumber}.0 (${v.changeSummary || 'Snapshot'})`,
        text: `Version ${v.versionNumber} committed on ${new Date(v.createdAt).toLocaleDateString()}`,
        versionNumber: v.versionNumber,
        createdAt: v.createdAt,
        author: v.creator?.profile?.displayName || v.creator?.email || 'User',
      })),
      token: 'real-signing-token',
    };
  }

  if (!a) {
    if (error && typeof error === 'object' && error.isAuth) {
      return <SessionRequiredState redirectTo={`/app/agreements/${id}`} />;
    }
    return <DetailErrorState error={error} isReal={isReal} onRetry={loadRealDetail} />;
  }

  const currentUserRole = (user?.role || data.demoRole || 'Member').toUpperCase();
  const writable = !isReal && canWrite(data.demoRole);
  const canManageReminders = isReal
    ? canWrite(user?.role || data.demoRole) && !['COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(a.rawStatus || '')
    : writable;
  const actions = isReal ? [] : validActions(a.status);

  // Status transitions
  const handleRealTransition = async (nextStatus, label) => {
    setBusy(true);
    try {
      await agreementsService.changeStatus(a.id, nextStatus, label, data.org);
      await queryClient.invalidateQueries({ queryKey: ['agreements'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['analytics'] });
      toast(label);
      await loadRealDetail();
    } catch (err) {
      toast(err.message || 'Failed to update agreement status');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async () => {
    setBusy(true);
    try {
      if (isReal) {
        const copy = await agreementsService.duplicateAgreement(a.id, data.org);
        await queryClient.invalidateQueries({ queryKey: ['agreements'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        await queryClient.invalidateQueries({ queryKey: ['analytics'] });
        toast('Agreement duplicated');
        navigate({ to: '/app/agreements/$id', params: { id: copy.id } });
      } else {
        const copy = {
          ...a,
          id: `AG-2026-${Date.now()}`,
          title: `${a.title} (copy)`,
          status: 'Draft',
          token: `demo-${Date.now()}`,
          audit: [],
          archived: false,
          parties: a.parties.map((p) => ({ ...p, signed: false })),
        };
        update((d) => ({ ...d, agreements: [copy, ...d.agreements] }));
        toast('Agreement duplicated');
      }
    } catch (err) {
      toast('Failed to duplicate agreement');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Delete “${a.title}”? This cannot be undone.`)) return;
    setBusy(true);
    try {
      if (isReal) {
        await agreementsService.deleteAgreement(a.id, data.org);
        await queryClient.invalidateQueries({ queryKey: ['agreements'] });
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        await queryClient.invalidateQueries({ queryKey: ['analytics'] });
        toast('Agreement deleted');
        navigate({ to: '/app/agreements' });
      } else {
        update((d) => ({ ...d, agreements: d.agreements.filter((x) => x.id !== a.id) }));
        toast('Agreement deleted');
        navigate({ to: '/app/agreements' });
      }
    } catch (err) {
      toast(err.message || 'Failed to delete agreement');
    } finally {
      setBusy(false);
    }
  };

  const change = async (next) => {
    if (isReal) return;
    setBusy(true);
    await editAgreement(a.id, { status: next }, `Status changed to ${next}`);
    setBusy(false);
  };

  async function upload(e) {
    if (isReal) {
      toast('Available in an upcoming release');
      return;
    }
    const files = Array.from(e.target.files ?? []);
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        toast('Demo files must be smaller than 5 MB');
        continue;
      }
      const content = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
      });
      await editAgreement(
        id,
        { files: [...(a.files || []), { id: Date.now(), name: file.name, size: file.size, content }] },
        'File uploaded'
      );
    }
    e.target.value = '';
  }

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip px-4 py-6 sm:px-6 lg:px-8">
      <AgreementDetailHeader
        title={a.title}
        referenceNumber={a.referenceNumber || a.id}
        category={a.category}
        status={a.status}
        createdLabel={dateLabel(a.created)}
        actions={
          <>
            <Button icon={Share2} onClick={() => setShare(true)}>
              Share
            </Button>
            <Button icon={Download} onClick={() => mockDownload(`${a.id}.txt`, documentText(a))}>
              Download
            </Button>
            <AgreementActions agreement={a} />
          </>
        }
      />

      {['AWAITING_SIGNATURES', 'PARTIALLY_SIGNED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(
        a.rawStatus
      ) && (
        <div
          className={s.notice}
          style={{
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            backgroundColor:
              a.rawStatus === 'COMPLETED'
                ? 'var(--success-bg, #ecfdf5)'
                : ['CANCELLED', 'REJECTED', 'EXPIRED'].includes(a.rawStatus)
                  ? 'var(--danger-bg, #fef2f2)'
                  : 'var(--accent, #f1f5f9)',
            color:
              a.rawStatus === 'COMPLETED'
                ? 'var(--success, #16a34a)'
                : ['CANCELLED', 'REJECTED', 'EXPIRED'].includes(a.rawStatus)
                  ? 'var(--danger, #dc2626)'
                  : 'var(--primary, #2563eb)',
          }}
        >
          <LockKeyhole size={16} />
          <span>
            {a.rawStatus === 'COMPLETED'
              ? a.finalizingDocument
                ? 'Agreement is completed and finalizing document (executed PDF is compiling)… Content cannot be edited.'
                : 'Agreement is completed and locked. Content cannot be edited.'
              : ['CANCELLED', 'REJECTED', 'EXPIRED'].includes(a.rawStatus)
                ? `Agreement is ${a.status.toLowerCase()} and closed. Content cannot be edited.`
                : 'Document content is locked for signing — edits to clauses, parties, and terms are disabled while active.'}
          </span>
        </div>
      )}

      <DetailTabs
        items={['Overview', 'Document', 'Documents', 'Parties', 'Activity & Audit', 'Versions', 'Files', 'Reminders']}
        value={tab}
        onChange={setTab}
      />

      <div className={s.detailContent}>
        {tab === 'Overview' && (
          <>
            <AgreementOverviewStrip
              valueLabel={a.value ? money(a.value) : '—'}
              deadlineLabel={a.deadline ? dateLabel(a.deadline) : '—'}
              signedCount={(a.parties || []).filter((p) => p.signed).length}
              totalParties={(a.parties || []).length}
              className="mb-5"
            />

            <div className={s.chartGrid}>
              <section className={s.panel}>
                <div className={`${s.panelHead} ${s.between}`} style={{ flexWrap: 'wrap', gap: 8 }}>
                  <h2>Agreement details</h2>
                  <div className={s.flex}>
                    <Button
                      variant="ghost"
                      icon={Sparkles}
                      onClick={() =>
                        openAiDrawer?.({
                          mode: 'Review for risks',
                          agreementId: a.id,
                          prompt: `Review risks and checklist gaps for ${a.title}`,
                        })
                      }
                    >
                      Review risks
                    </Button>
                    <Button
                      variant="ghost"
                      icon={Sparkles}
                      onClick={() =>
                        openAiDrawer?.({
                          mode: 'Summarize',
                          agreementId: a.id,
                          prompt: `Summarize ${a.title}`,
                        })
                      }
                    >
                      Summarize
                    </Button>
                  </div>
                </div>
                <div className={`${s.panelBody} ${s.stack}`}>
                  <p>
                    {a.description ||
                      `Professional ${a.category.toLowerCase()} between ${(a.parties || []).map((p) => p.name).join(' and ')}.`}
                  </p>
                  {(a.clauses || []).map((c, i) => (
                    <div key={i}>
                      <div className={s.between}>
                        <h3>{c.title}</h3>
                        <Button
                          variant="ghost"
                          icon={Sparkles}
                          onClick={() =>
                            openAiDrawer?.({
                              mode: 'Explain clause',
                              clauseTitle: c.title,
                              clauseText: c.text,
                              agreementId: a.id,
                            })
                          }
                        >
                          Explain
                        </Button>
                      </div>
                      <p className={s.muted} style={{ marginTop: 8, lineHeight: 1.8 }}>
                        {c.text}
                      </p>
                    </div>
                  ))}
                  {a.reviewResponses?.length > 0 && (
                    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 8 }}>
                      <h3>Reviewer feedback</h3>
                      <div className={s.stack} style={{ marginTop: 8 }}>
                        {a.reviewResponses.map((r) => (
                          <div key={r.id} className={s.panel} style={{ padding: 12 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <strong>{r.party?.name || 'Reviewer'}</strong>
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  padding: '2px 6px',
                                  borderRadius: 4,
                                  backgroundColor:
                                    r.decision === 'APPROVED' ? 'var(--success-bg, #ecfdf5)' : 'var(--danger-bg, #fef2f2)',
                                  color: r.decision === 'APPROVED' ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)',
                                }}
                              >
                                {r.decision}
                              </span>
                            </div>
                            {r.comment && (
                              <p className={s.muted} style={{ marginTop: 6, fontSize: 12 }}>
                                {r.comment}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section className={s.panel}>
                <div className={s.panelHead}>
                  <h2>Next steps</h2>
                </div>
                <div className={`${s.panelBody} ${s.stack}`}>
                  {isReal ? (
                    <>
                      {/* DRAFT STATE ACTIONS */}
                      {a.rawStatus === 'DRAFT' && (
                        <>
                          <Button
                            icon={PenLine}
                            onClick={() => navigate({ to: '/app/new', search: { edit: a.id } })}
                          >
                            Edit agreement
                          </Button>
                          <Button
                            variant="primary"
                            icon={Clock3}
                            disabled={busy}
                            onClick={() =>
                              handleRealTransition('PENDING_REVIEW', 'Agreement marked ready for review')
                            }
                          >
                            Mark ready for review
                          </Button>
                          <Button
                            variant="default"
                            icon={X}
                            disabled={busy}
                            onClick={() => handleRealTransition('CANCELLED', 'Agreement cancelled')}
                          >
                            Cancel agreement
                          </Button>
                          <Button variant="default" icon={Copy} disabled={busy} onClick={handleDuplicate}>
                            Duplicate agreement
                          </Button>
                          <Button variant="danger" icon={Trash2} disabled={busy} onClick={handleDelete}>
                            Delete draft
                          </Button>
                          <Button
                            variant="primary"
                            icon={Send}
                            disabled={busy}
                            onClick={() => setSendModalOpen(true)}
                          >
                            Send for signature
                          </Button>
                        </>
                      )}

                      {/* PENDING_REVIEW STATE ACTIONS */}
                      {a.rawStatus === 'PENDING_REVIEW' && (
                        <>
                          <Button
                            icon={PenLine}
                            onClick={() => navigate({ to: '/app/new', search: { edit: a.id } })}
                          >
                            Edit agreement
                          </Button>
                          <Button
                            variant="default"
                            disabled={busy}
                            onClick={() => handleRealTransition('DRAFT', 'Agreement reopened as draft')}
                          >
                            Reopen as draft
                          </Button>
                          <Button
                            variant="default"
                            icon={X}
                            disabled={busy}
                            onClick={() => handleRealTransition('CANCELLED', 'Agreement cancelled')}
                          >
                            Cancel agreement
                          </Button>
                          <Button variant="default" icon={Copy} disabled={busy} onClick={handleDuplicate}>
                            Duplicate agreement
                          </Button>
                          <Button
                            variant="primary"
                            icon={Send}
                            disabled={busy}
                            onClick={() => setSendModalOpen(true)}
                          >
                            Send for signature
                          </Button>
                        </>
                      )}

                      {/* CANCELLED STATE ACTIONS */}
                      {a.rawStatus === 'CANCELLED' && (
                        <>
                          <p className={s.muted}>This agreement is cancelled.</p>
                          <Button variant="default" icon={Copy} disabled={busy} onClick={handleDuplicate}>
                            Duplicate agreement
                          </Button>
                        </>
                      )}

                      {/* ACTIVE SIGNING STATES */}
                      {['AWAITING_SIGNATURES', 'PARTIALLY_SIGNED'].includes(a.rawStatus) && (
                        <>
                          <p className={s.muted}>
                            This agreement is actively collecting electronic signatures.
                          </p>
                          <Button
                            variant="default"
                            icon={X}
                            disabled={busy}
                            onClick={() => setCancelModalOpen(true)}
                          >
                            Cancel agreement
                          </Button>
                          <Button variant="default" icon={Copy} disabled={busy} onClick={handleDuplicate}>
                            Duplicate agreement
                          </Button>
                        </>
                      )}

                      {/* COMPLETED / FINALIZED STATES */}
                      {['COMPLETED', 'EXPIRED', 'REJECTED'].includes(a.rawStatus) && (
                        <>
                          <p className={s.muted}>
                            This agreement is {a.status.toLowerCase()} and sealed.
                          </p>
                          <Button variant="default" icon={Copy} disabled={busy} onClick={handleDuplicate}>
                            Duplicate agreement
                          </Button>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      {writable && canEdit(a.status) && (
                        <Button onClick={() => navigate({ to: '/app/new', search: { edit: a.id } })}>
                          Edit agreement
                        </Button>
                      )}
                      {writable &&
                        actions.map((next) => (
                          <Button
                            key={next}
                            disabled={busy}
                            variant={['Sent', 'Completed'].includes(next) ? 'primary' : 'default'}
                            onClick={() => change(next)}
                          >
                            {next === 'Sent'
                              ? 'Send agreement'
                              : next === 'Draft'
                                ? 'Reopen as draft'
                                : `Mark ${next.toLowerCase()}`}
                          </Button>
                        ))}
                      {['Sent', 'Awaiting Signatures', 'Partially Signed'].includes(a.status) && (
                        <Link to="/sign/$token" params={{ token: a.token }} className={s.textLink}>
                          Open demo signing portal →
                        </Link>
                      )}
                      {!actions.length && <p className={s.muted}>This agreement is finalized.</p>}
                    </>
                  )}
                </div>
              </section>
            </div>
          </>
        )}

        {tab === 'Document' && (
          <>
            <div className={s.toolbar}>
              <Button icon={Printer} onClick={() => window.print()}>
                Print / Save PDF
              </Button>
            </div>
            <Document agreement={a} />
          </>
        )}

        {tab === 'Documents' && (
          <section className={s.panel}>
            <div className={s.panelHead} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2>Generated &amp; Executed PDFs</h2>
              {isReal && (
                <Button
                  icon={FileText}
                  disabled={pdfBusy}
                  onClick={async () => {
                    setPdfBusy(true);
                    try {
                      const doc = await documentsService.requestPdf(a.id, {}, data.org);
                      toast('PDF generation started…');
                      await documentsService.pollPdfUntilReady(doc.id, 20, 1500, data.org);
                      toast('PDF ready');
                      await loadRealDetail();
                    } catch (err) {
                      toast(err.message || 'Failed to generate PDF');
                    } finally {
                      setPdfBusy(false);
                    }
                  }}
                >
                  {pdfBusy ? 'Compiling PDF…' : 'Generate PDF'}
                </Button>
              )}
            </div>
            <div className={s.panelBody}>
              {a.finalizingDocument && (
                <div className={s.notice} role="status" aria-live="polite" style={{ marginBottom: 14 }}>
                  Finalizing document — executed PDF with Certificate of Completion is currently being compiled.
                </div>
              )}
              {a.documents?.length ? (
                a.documents.map((doc) => (
                  <div key={doc.id} className={s.notification}>
                    <FileText />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <h3 style={{ margin: 0 }}>
                          {doc.documentType === 'EXECUTED_PDF' ? 'Executed PDF (with Certificate)' : 'Draft / Preview PDF'}
                        </h3>
                        <span
                          style={{
                            fontSize: 10,
                            padding: '2px 6px',
                            borderRadius: 4,
                            fontWeight: 600,
                            backgroundColor:
                              doc.status === 'READY'
                                ? 'var(--success-bg, #ecfdf5)'
                                : doc.status === 'FAILED'
                                  ? 'var(--danger-bg, #fef2f2)'
                                  : 'var(--accent, #f1f5f9)',
                            color:
                              doc.status === 'READY'
                                ? 'var(--success, #16a34a)'
                                : doc.status === 'FAILED'
                                  ? 'var(--danger, #dc2626)'
                                  : 'var(--primary, #2563eb)',
                          }}
                        >
                          {doc.status}
                        </span>
                      </div>
                      <p style={{ marginTop: 4 }}>
                        {doc.pageCount ? `${doc.pageCount} pages` : 'Pending pages'}
                        {doc.fileSizeBytes ? ` · ${Math.round(doc.fileSizeBytes / 1024)} KB` : ''}
                        {doc.generatedAt ? ` · Generated ${new Date(doc.generatedAt).toLocaleString()}` : ''}
                      </p>
                      {doc.sha256 && <div className={s.hash}>SHA-256 {doc.sha256}</div>}
                    </div>
                    {doc.status === 'READY' && (
                      <Button
                        icon={Download}
                        onClick={async () => {
                          try {
                            const dl = await documentsService.downloadDocument(doc.id, data.org);
                            window.open(dl.downloadUrl, '_blank', 'noopener,noreferrer');
                          } catch (err) {
                            toast(err.message || 'Download unavailable');
                          }
                        }}
                      >
                        Download PDF
                      </Button>
                    )}
                  </div>
                ))
              ) : (
                <EmptyState
                  title="No compiled PDFs yet"
                  text="Generate a PDF preview or complete signing to produce the executed PDF."
                />
              )}
            </div>
          </section>
        )}

        {tab === 'Parties' && (
          <section className={s.panel}>
            {((signingStatus?.participants?.length ? signingStatus.participants : a.parties) || []).map((p, i) => {
              const partyId = p.partyId || p.id;
              const isSigned = p.status === 'SIGNED' || p.signed;
              const isDeclined = p.status === 'DECLINED';
              const cooldown = p.cooldownRemainingSeconds ?? 0;
              const partyStatusLabel = isSigned
                ? 'Signed'
                : isDeclined
                  ? `Declined${p.declineReason ? `: "${p.declineReason}"` : ''}`
                  : p.status === 'CONSENTED'
                    ? 'Consent Given'
                    : p.status === 'VIEWED'
                      ? 'Viewed'
                      : p.status === 'SENT'
                        ? 'Invitation Sent'
                        : p.revoked
                          ? 'Invitation Revoked'
                          : 'Pending';

              return (
                <div key={p.id || i} className={s.notification}>
                  <Avatar name={p.name} />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <h3 style={{ margin: 0 }}>{p.name}</h3>
                      <span
                        style={{
                          fontSize: 10,
                          padding: '2px 6px',
                          borderRadius: 4,
                          fontWeight: 600,
                          backgroundColor: isSigned
                            ? 'var(--success-bg, #ecfdf5)'
                            : isDeclined
                              ? 'var(--danger-bg, #fef2f2)'
                              : 'var(--accent, #f1f5f9)',
                          color: isSigned
                            ? 'var(--success, #16a34a)'
                            : isDeclined
                              ? 'var(--danger, #dc2626)'
                              : 'var(--primary, #2563eb)',
                        }}
                      >
                        {partyStatusLabel}
                      </span>
                    </div>
                    <p style={{ marginTop: 4 }}>
                      {p.email} · Role: {p.role || 'Signer'}{p.signingSequence ? ` · Order: #${p.signingSequence}` : ''}
                      {p.signedAt && ` · Signed ${new Date(p.signedAt).toLocaleDateString()}`}
                      {p.sentAt && ` · Sent ${new Date(p.sentAt).toLocaleDateString()}`}
                    </p>
                    {p.reviewResponse && (
                      <p className={s.muted} style={{ marginTop: 4, fontSize: 11 }}>
                        Review: <b>{p.reviewResponse.decision}</b>
                        {p.reviewResponse.comment ? ` — "${p.reviewResponse.comment}"` : ''}
                      </p>
                    )}
                  </div>
                  {isReal ? (
                    ['AWAITING_SIGNATURES', 'PARTIALLY_SIGNED'].includes(a.rawStatus) && !isSigned && !isDeclined && partyId && (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <Button
                          icon={Send}
                          disabled={busy || resendingPartyId === partyId || cooldown > 0}
                          onClick={async () => {
                            setResendingPartyId(partyId);
                            try {
                              await agreementsService.resendInvitation(id, partyId, data.org);
                              toast(`Invitation resent to ${p.name}`);
                              await loadSigningStatus();
                            } catch (err) {
                              toast(err.message || 'Failed to resend invitation');
                            } finally {
                              setResendingPartyId(null);
                            }
                          }}
                        >
                          {cooldown > 0 ? `Resend (${cooldown}s)` : resendingPartyId === partyId ? 'Resending…' : 'Resend'}
                        </Button>
                        <Button
                          variant="danger"
                          disabled={busy || revokingPartyId === partyId}
                          onClick={() => setRevokeTarget({ partyId, name: p.name })}
                        >
                          {revokingPartyId === partyId ? 'Revoking…' : 'Revoke'}
                        </Button>
                      </div>
                    )
                  ) : (
                    writable && !p.signed && (
                      <>
                        <Button
                          icon={Send}
                          disabled={p.revoked}
                          onClick={() => editAgreement(id, {}, `Demo invitation resent to ${p.name}`)}
                        >
                          Resend
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() =>
                            editAgreement(
                              id,
                              {
                                parties: a.parties.map((x, j) =>
                                  j === i ? { ...x, revoked: !x.revoked } : x
                                ),
                              },
                              p.revoked ? 'Invitation restored' : 'Invitation revoked'
                            )
                          }
                        >
                          {p.revoked ? 'Restore' : 'Revoke'}
                        </Button>
                      </>
                    )
                  )}
                </div>
              );
            })}
            {writable && a.status === 'Draft' && (
              <div className={s.panelBody}>
                <Button icon={Plus} onClick={() => setInvite(true)}>
                  Invite party
                </Button>
              </div>
            )}
          </section>
        )}

        {tab === 'Activity & Audit' && (
          <>
            <div className={s.toolbar}>
              <Button
                icon={ShieldCheck}
                onClick={async () => {
                  if (isReal && a.auditVerification) {
                    setVerify(
                      a.auditVerification.isValid
                        ? `Cryptographic SHA-256 chain verified — ${a.auditVerification.eventCount} immutable events, sequence continuity confirmed.`
                        : `Chain verification failed: ${a.auditVerification.reason}`
                    );
                    return;
                  }
                  setVerify('Verifying SHA-256 chain…');
                  try {
                    setVerify(
                      (await verifyAudit(a.audit))
                        ? `Chain verified — ${a.audit.length} events, no tampering detected.`
                        : 'Chain verification failed: an event was modified.'
                    );
                  } catch {
                    setVerify('Verification needs a secure browser connection.');
                  }
                }}
              >
                Verify chain
              </Button>
              {verify && <span role="status">{verify}</span>}
            </div>

            {a.audit?.length ? (
              a.audit.map((event, i) => (
                <div className={s.auditRow} key={i}>
                  <h3>
                    {event.seq ? `#${event.seq} ` : ''}
                    {event.action}
                  </h3>
                  <p>
                    {event.actor}
                    {event.actorType ? ` (${event.actorType})` : ''} · {new Date(event.date).toLocaleString()}
                    {event.ipAddress ? ` · IP: ${event.ipAddress}` : ''}
                    {event.userAgent ? ` · Agent: ${event.userAgent.slice(0, 60)}` : ''}
                  </p>
                  <div className={s.hash}>SHA-256 {event.hash}</div>
                </div>
              ))
            ) : (
              <EmptyState
                title="No audit events yet"
                text="Updates and signing actions create hash-chained events."
              />
            )}

            {isReal && integrityService.isReal() && (
              <section className={s.panel} style={{ marginTop: 24 }}>
                <div className={s.panelHead} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h2>Cryptographic Document Integrity Verification</h2>
                    <p className={s.muted}>Verify version snapshot hashes, audit chain sequence, and stored S3 PDF/attachment digests.</p>
                  </div>
                  <Button
                    variant="primary"
                    icon={ShieldCheck}
                    disabled={integrityBusy || currentUserRole === 'VIEWER'}
                    title={currentUserRole === 'VIEWER' ? 'Viewers cannot initiate new integrity checks' : 'Run verification'}
                    onClick={async () => {
                      setIntegrityBusy(true);
                      try {
                        const pending = await integrityService.triggerCheck(id, data.org);
                        toast('Integrity verification queued…');
                        const done = await integrityService.pollUntilComplete(id, pending.id, 20, 800, data.org);
                        await loadIntegrityChecks();
                        toast(done.overallResult === 'OK' ? 'Integrity verified: OK' : `Integrity status: ${done.overallResult}`);
                      } catch (err) {
                        toast(err?.message || 'Failed to verify agreement integrity');
                      } finally {
                        setIntegrityBusy(false);
                      }
                    }}
                  >
                    {integrityBusy ? 'Verifying…' : 'Run integrity check'}
                  </Button>
                </div>
                <div className={`${s.panelBody} ${s.stack}`}>
                  {integrityChecks.length > 0 ? (
                    <>
                      <div className={s.between} style={{ flexWrap: 'wrap', gap: 8 }}>
                        <div className={s.flex} style={{ gap: 8 }}>
                          <b>Latest Status:</b>
                          <Badge
                            status={
                              integrityChecks[0].overallResult === 'OK'
                                ? 'Completed'
                                : integrityChecks[0].overallResult === 'MISMATCH' || integrityChecks[0].overallResult === 'MISSING'
                                  ? 'Rejected'
                                  : 'Pending Review'
                            }
                          />
                          <small className={s.muted}>
                            {integrityChecks[0].overallResult || integrityChecks[0].status} · Checked{' '}
                            {new Date(integrityChecks[0].completedAt || integrityChecks[0].createdAt).toLocaleString()}
                          </small>
                        </div>
                      </div>
                      {(integrityChecks[0].results || []).map((item, idx) => (
                        <div key={idx} className={s.auditRow} style={{ padding: '8px 0' }}>
                          <div className={s.between}>
                            <b>{item.label}</b>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: item.status === 'OK' ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)',
                              }}
                            >
                              {item.status}
                            </span>
                          </div>
                          <small className={s.muted}>{item.detail}</small>
                          {item.expectedSha256 && <div className={s.hash}>Expected: {item.expectedSha256}</div>}
                        </div>
                      ))}
                    </>
                  ) : (
                    <p className={s.muted}>No integrity check records yet. Click “Run integrity check” to verify hashes.</p>
                  )}

                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 8 }}>
                    <h3>Verify a local file (browser Web Crypto SHA-256)</h3>
                    <p className={s.muted} style={{ marginBottom: 8 }}>
                      Select a file from your computer to hash locally in your browser without uploading and match against sealed digests.
                    </p>
                    <input
                      type="file"
                      aria-label="Verify local file checksum"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const sha256 = await integrityService.computeFileSha256Browser(f);
                          const matchedDoc = (realAgreement?.documents || []).find((d) => d.sha256 === sha256);
                          const matchedAtt = realAttachments.find((att) => att.sha256 === sha256);
                          setLocalVerifyResult({
                            filename: f.name,
                            sha256,
                            matchLabel: matchedAtt
                              ? `Matches attachment: ${matchedAtt.sanitizedFilename}`
                              : matchedDoc
                                ? `Matches generated PDF: ${matchedDoc.documentType}`
                                : null,
                          });
                        } catch (err) {
                          toast(err?.message || 'Unable to compute local SHA-256');
                        }
                        e.target.value = '';
                      }}
                    />
                    {localVerifyResult && (
                      <div
                        className={s.notice}
                        style={{
                          marginTop: 10,
                          borderColor: localVerifyResult.matchLabel ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)',
                        }}
                      >
                        <strong>
                          {localVerifyResult.matchLabel
                            ? `MATCH: ${localVerifyResult.matchLabel}`
                            : 'NO MATCH: File checksum does not match any artifact on this agreement.'}
                        </strong>
                        <div className={s.hash}>Local SHA-256: {localVerifyResult.sha256}</div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
          </>
        )}

        {tab === 'Versions' && (
          <>
            {isReal ? (
              <>
                <div className={s.toolbar}>
                  <Select
                    label="Base version"
                    value={ver1}
                    onChange={(e) => setVer1(e.target.value)}
                    options={realVersions.map((v) => ({
                      label: `v${v.versionNumber}.0 — ${v.changeSummary || 'Snapshot'} (${new Date(v.createdAt).toLocaleDateString()})`,
                      value: String(v.versionNumber),
                    }))}
                  />
                  <Select
                    label="Compare with version"
                    value={ver2}
                    onChange={(e) => setVer2(e.target.value)}
                    options={realVersions.map((v) => ({
                      label: `v${v.versionNumber}.0 — ${v.changeSummary || 'Snapshot'} (${new Date(v.createdAt).toLocaleDateString()})`,
                      value: String(v.versionNumber),
                    }))}
                  />
                  {currentUserRole !== 'VIEWER' && (
                    <Button
                      icon={RotateCcw}
                      disabled={restoringVersion}
                      onClick={async () => {
                        setRestoringVersion(true);
                        try {
                          const newDraft = await agreementsService.restoreVersion(
                            id,
                            Number(ver1),
                            {},
                            crypto.randomUUID(),
                            data.org,
                          );
                          setRestoredDraft(newDraft);
                          await queryClient.invalidateQueries({ queryKey: ['agreements'] });
                          toast(`Restored v${ver1} as new draft ${newDraft.referenceNumber}`);
                        } catch (err) {
                          toast(err?.message || 'Failed to restore version');
                        } finally {
                          setRestoringVersion(false);
                        }
                      }}
                    >
                      {restoringVersion ? 'Restoring…' : `Restore v${ver1} as new draft`}
                    </Button>
                  )}
                </div>

                {restoredDraft && (
                  <div className={s.notice} style={{ marginBottom: 14 }}>
                    <div className={s.between}>
                      <span>
                        Created new draft <b>{restoredDraft.referenceNumber}</b> ({restoredDraft.title}) from v{ver1} without mutating the original agreement.
                      </span>
                      <Link to="/app/agreements/$id" params={{ id: restoredDraft.id }} className={s.textLink}>
                        Open restored draft →
                      </Link>
                    </div>
                  </div>
                )}

                <div className={s.summaryGrid} style={{ padding: '10px 0' }}>
                  <div>
                    <h3>Version {ver1} snapshot</h3>
                    <p style={{ fontSize: 13 }}>
                      {v1Detail ? (
                        <>
                          Created by {v1Detail.creator?.profile?.displayName || v1Detail.creator?.email} on{' '}
                          {new Date(v1Detail.createdAt).toLocaleDateString()}
                          <br />
                          <small className={s.hash}>Hash: {v1Detail.contentHash?.slice(0, 16)}…</small>
                          <Button
                            variant="ghost"
                            icon={Copy}
                            onClick={() => {
                              navigator.clipboard?.writeText(v1Detail.contentHash || '').catch(() => {});
                              toast('Version hash copied');
                            }}
                          >
                            Copy hash
                          </Button>
                        </>
                      ) : (
                        'Select a version'
                      )}
                    </p>
                  </div>
                  <div>
                    <h3>Version {ver2} snapshot</h3>
                    <p style={{ fontSize: 13 }}>
                      {v2Detail ? (
                        <>
                          Created by {v2Detail.creator?.profile?.displayName || v2Detail.creator?.email} on{' '}
                          {new Date(v2Detail.createdAt).toLocaleDateString()}
                          <br />
                          <small className={s.hash}>Hash: {v2Detail.contentHash?.slice(0, 16)}…</small>
                          <Button
                            variant="ghost"
                            icon={Copy}
                            onClick={() => {
                              navigator.clipboard?.writeText(v2Detail.contentHash || '').catch(() => {});
                              toast('Version hash copied');
                            }}
                          >
                            Copy hash
                          </Button>
                        </>
                      ) : (
                        'Select a version'
                      )}
                    </p>
                  </div>
                  <div>
                    <h3>Diff status</h3>
                    <p style={{ fontSize: 13 }}>
                      {diffLoading
                        ? 'Computing diff…'
                        : ver1 === ver2
                          ? 'Identical versions selected'
                          : serverDiff?.summary
                            ? `${serverDiff.summary.clausesModified} modified, ${serverDiff.summary.clausesAdded} added, ${serverDiff.summary.clausesRemoved} removed`
                            : `${sectionDiff.length} clauses analyzed`}
                    </p>
                  </div>
                </div>

                {serverDiff?.metadataChanges?.length > 0 && (
                  <div className={s.panel} style={{ padding: 14, marginBottom: 14 }}>
                    <strong>Metadata Changes</strong>
                    <ul>
                      {serverDiff.metadataChanges.map((mc, idx) => (
                        <li key={idx}>
                          <b>{mc.field}:</b> <del>{String(mc.from ?? '—')}</del> → <ins>{String(mc.to ?? '—')}</ins>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className={s.stack} style={{ marginTop: 20 }}>
                  <h2>Side-by-Side &amp; Word-Level Clause Comparison</h2>
                  {serverDiff?.clausesDiff?.length > 0 ? (
                    serverDiff.clausesDiff.map((d, i) => (
                      <div key={i} className={s.panel} style={{ marginBottom: 12 }}>
                        <div className={s.panelHead}>
                          <h3>
                            {d.sectionNumber} {d.title}
                          </h3>
                          <span
                            className={
                              d.status === 'ADDED'
                                ? s.success
                                : d.status === 'REMOVED'
                                  ? s.error
                                  : d.status === 'MODIFIED'
                                    ? s.notice
                                    : s.muted
                            }
                            style={{ padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600 }}
                          >
                            {d.status}
                          </span>
                        </div>
                        <div style={{ padding: 16 }}>
                          <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.7 }}>
                            {(d.wordDiff || []).map((seg, si) =>
                              seg.type === 'added' ? (
                                <ins key={si} style={{ backgroundColor: '#dcfce7', textDecoration: 'none', padding: '1px 2px' }}>
                                  {seg.value}
                                </ins>
                              ) : seg.type === 'removed' ? (
                                <del key={si} style={{ backgroundColor: '#fee2e2', padding: '1px 2px' }}>
                                  {seg.value}
                                </del>
                              ) : (
                                <span key={si}>{seg.value}</span>
                              ),
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  ) : sectionDiff.length > 0 ? (
                    sectionDiff.map((d, i) => (
                      <div key={i} className={s.panel} style={{ marginBottom: 12 }}>
                        <div className={s.panelHead}>
                          <h3>
                            {d.sectionNumber} {d.title}
                          </h3>
                          <span
                            className={
                              d.type === 'ADDED'
                                ? s.success
                                : d.type === 'DELETED'
                                  ? s.error
                                  : d.type === 'MODIFIED'
                                    ? s.notice
                                    : s.muted
                            }
                            style={{ padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600 }}
                          >
                            {d.type}
                          </span>
                        </div>
                        <div className={s.formGrid} style={{ padding: 16 }}>
                          <div>
                            <small className={s.muted}>Version {ver1}</small>
                            <p style={{ marginTop: 4, whiteSpace: 'pre-wrap', fontSize: 12 }}>
                              {d.v1Text || <i className={s.muted}>Clause did not exist in v{ver1}</i>}
                            </p>
                          </div>
                          <div>
                            <small className={s.muted}>Version {ver2}</small>
                            <p style={{ marginTop: 4, whiteSpace: 'pre-wrap', fontSize: 12 }}>
                              {d.v2Text || <i className={s.muted}>Clause was removed in v{ver2}</i>}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <EmptyState
                      title="No versions to compare"
                      text="Edit and save this agreement to create multiple version snapshots."
                    />
                  )}
                </div>
              </>
            ) : (
              <>
                <div className={s.toolbar}>
                  <Select
                    label="First version"
                    value={ver1}
                    onChange={(e) => setVer1(e.target.value)}
                    options={(a.versions || []).map((v, i) => ({ label: v.name, value: String(i) }))}
                  />
                  <Select
                    label="Compare with"
                    value={ver2}
                    onChange={(e) => setVer2(e.target.value)}
                    options={(a.versions || []).map((v, i) => ({ label: v.name, value: String(i) }))}
                  />
                </div>
                <div className={s.formGrid}>
                  {[ver1, ver2].map((index, i) => (
                    <div key={i} className={s.document}>
                      <h2>{a.versions?.[Number(index)]?.name ?? 'No second version'}</h2>
                      <p>
                        {a.versions?.[Number(index)]?.text ??
                          'Edit and save this agreement to create another version.'}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {tab === 'Files' && (
          <section className={s.panel}>
            <div className={s.panelBody}>
              {isReal && attachmentsService.isReal() ? (
                <div className={s.stack}>
                  {['DRAFT', 'PENDING_REVIEW'].includes(a.rawStatus) && currentUserRole !== 'VIEWER' ? (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={async (e) => {
                        e.preventDefault();
                        setDragOver(false);
                        const droppedFile = e.dataTransfer?.files?.[0];
                        if (!droppedFile) return;
                        setUploadError('');
                        setUploading(true);
                        setUploadProgress(0);
                        const ac = new AbortController();
                        uploadAbortRef.current = ac;
                        try {
                          await attachmentsService.uploadAttachment(id, droppedFile, {
                            orgId: data.org,
                            onProgress: setUploadProgress,
                            signal: ac.signal,
                          });
                          toast('Attachment uploaded cleanly');
                          await loadAttachments();
                        } catch (err) {
                          if (err?.name !== 'AbortError') {
                            setUploadError(err?.message || 'Upload rejected');
                          }
                        } finally {
                          uploadAbortRef.current = null;
                          setUploading(false);
                        }
                      }}
                      style={{
                        border: `2px dashed ${dragOver ? 'var(--primary)' : 'var(--border)'}`,
                        borderRadius: 8,
                        padding: 20,
                        background: dragOver ? 'var(--accent)' : 'var(--subtle)',
                      }}
                    >
                      <div className={s.between} style={{ flexWrap: 'wrap', gap: 12 }}>
                        <div>
                          <b>Drag &amp; drop attachment here or select a file</b>
                          <p className={s.muted} style={{ marginTop: 4 }}>
                            Allowed: PDF, DOCX, XLSX, PNG, JPEG, TXT. Maximum 20 attachments per agreement.
                          </p>
                        </div>
                        <input
                          type="file"
                          aria-label="Upload attachment file"
                          accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg,.txt"
                          disabled={uploading}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            setUploadError('');
                            setUploading(true);
                            setUploadProgress(0);
                            const ac = new AbortController();
                            uploadAbortRef.current = ac;
                            try {
                              await attachmentsService.uploadAttachment(id, f, {
                                orgId: data.org,
                                onProgress: setUploadProgress,
                                signal: ac.signal,
                              });
                              toast('Attachment uploaded cleanly');
                              await loadAttachments();
                            } catch (err) {
                              if (err?.name !== 'AbortError') {
                                setUploadError(err?.message || 'Upload rejected');
                              }
                            } finally {
                              uploadAbortRef.current = null;
                              setUploading(false);
                            }
                          }}
                        />
                      </div>
                      {uploading && (
                        <div className={s.between} style={{ marginTop: 12, gap: 12 }}>
                          <div style={{ flex: 1 }}>
                            <small>Uploading… {uploadProgress}%</small>
                            <div className={s.strength} style={{ marginTop: 4 }}>
                              <div style={{ width: `${uploadProgress}%` }} />
                            </div>
                          </div>
                          <Button variant="ghost" onClick={() => uploadAbortRef.current?.abort()}>
                            Cancel upload
                          </Button>
                        </div>
                      )}
                      {uploadError && (
                        <div className={s.error} role="alert" style={{ marginTop: 10 }}>
                          {uploadError}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className={s.notice} role="note">
                      <LockKeyhole size={16} />
                      <span>
                        {currentUserRole === 'VIEWER'
                          ? 'Viewer role cannot upload or delete attachments.'
                          : 'Attachments are frozen because this agreement has already been sent or closed.'}
                      </span>
                    </div>
                  )}

                  {attachmentsLoading ? (
                    <Skeleton />
                  ) : realAttachments.length > 0 ? (
                    realAttachments.map((att) => (
                      <div className={s.notification} key={att.id}>
                        <FileText />
                        <div style={{ flex: 1 }}>
                          <div className={s.flex} style={{ gap: 8 }}>
                            <h3 style={{ margin: 0 }}>{att.sanitizedFilename}</h3>
                            <span className={s.muted} style={{ fontSize: 11 }}>
                              Scan: <b>{att.scanStatus}</b>
                            </span>
                          </div>
                          <p>
                            {att.mimeType} · {Math.max(1, Math.round(Number(att.fileSizeBytes || 0) / 1024))} KB ·{' '}
                            {new Date(att.createdAt).toLocaleString()}
                          </p>
                          <div className={s.hash}>SHA-256 {att.sha256}</div>
                        </div>
                        <div className={s.flex} style={{ gap: 6 }}>
                          <Button
                            icon={Eye}
                            onClick={async () => {
                              try {
                                const dl = await attachmentsService.getDownloadUrl(id, att.id, 'inline', data.org);
                                setPreviewAtt(att);
                                setPreviewUrl(dl.downloadUrl);
                                setPreviewOpen(true);
                              } catch (err) {
                                toast(err?.message || 'Preview unavailable');
                              }
                            }}
                          >
                            Preview
                          </Button>
                          <Button
                            icon={Download}
                            onClick={async () => {
                              try {
                                const dl = await attachmentsService.getDownloadUrl(id, att.id, 'attachment', data.org);
                                window.open(dl.downloadUrl, '_blank', 'noopener,noreferrer');
                              } catch (err) {
                                toast(err?.message || 'Download unavailable');
                              }
                            }}
                          >
                            Download
                          </Button>
                          {['DRAFT', 'PENDING_REVIEW'].includes(a.rawStatus) && currentUserRole !== 'VIEWER' && (
                            <IconButton
                              icon={Trash2}
                              label={`Delete ${att.sanitizedFilename}`}
                              onClick={async () => {
                                try {
                                  await attachmentsService.deleteAttachment(id, att.id, data.org);
                                  toast('Attachment deleted');
                                  await loadAttachments();
                                } catch (err) {
                                  toast(err?.message || 'Delete failed');
                                }
                              }}
                            />
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <EmptyState
                      title="No supporting attachments"
                      text="Upload PDF exhibits, schedules, DOCX specs, or reference images to include in this agreement."
                    />
                  )}
                </div>
              ) : (
                <>
                  {writable && (
                    import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
                      <div
                        role="status"
                        data-testid="demo-detail-upload-disabled"
                        className="rounded-lg border border-dashed border-border-strong bg-subtle/40 px-4 py-3 text-xs text-muted-foreground"
                      >
                        File uploads are disabled in the public demonstration. Do not select real
                        or sensitive documents.
                      </div>
                    ) : (
                      <Input label="Upload files (demo, up to 5 MB)" type="file" onChange={upload} />
                    )
                  )}
                  <div className={s.stack}>
                    {a.files?.length ? (
                      a.files.map((f) => (
                        <div className={s.notification} key={f.id}>
                          <FileText />
                          <div style={{ flex: 1 }}>
                            <h3>{f.name}</h3>
                            <p>{Math.round(f.size / 1024)} KB</p>
                          </div>
                          <Button
                            icon={Download}
                            onClick={() => {
                              const link = document.createElement('a');
                              link.href = f.content;
                              link.download = f.name;
                              link.click();
                            }}
                          >
                            Download
                          </Button>
                          {writable && (
                            <IconButton
                              icon={Trash2}
                              label="Delete file"
                              onClick={() =>
                                editAgreement(
                                  id,
                                  { files: a.files.filter((x) => x.id !== f.id) },
                                  'File deleted'
                                )
                              }
                            />
                          )}
                        </div>
                      ))
                    ) : (
                      <EmptyState
                        title="No files attached"
                        text="Supporting files stay in this browser in demo mode."
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {tab === 'Reminders' && (
          <section className={s.panel}>
            <div className={`${s.panelBody} ${s.stack}`}>
              {isReal && remindersService.isReal() && realAgreement ? (
                <>
                  {canManageReminders && (
                    <form
                      className={s.stack}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!reminder) return;
                        setRemBusy(true);
                        try {
                          const targetPartyId =
                            remRecipientType === 'SIGNER'
                              ? remPartyId || a.parties?.[0]?.id
                              : undefined;
                          const created = await remindersService.createAgreementReminder(
                            id,
                            {
                              recipientType: remRecipientType,
                              agreementPartyId: targetPartyId,
                              scheduledFor: new Date(reminder).toISOString(),
                              message: remMessage.trim() || undefined,
                            },
                            data.org
                          );
                          setRealReminders((prev) => [created, ...prev]);
                          setReminder('');
                          setRemMessage('');
                          toast('Reminder scheduled');
                        } catch (err) {
                          toast(err?.message || 'Failed to schedule reminder');
                        } finally {
                          setRemBusy(false);
                        }
                      }}
                    >
                      <div className={s.split}>
                        <Select
                          label="Recipient type"
                          options={[
                            { value: 'SIGNER', label: 'Counterparty / Signer' },
                            { value: 'CREATOR', label: 'Agreement Creator (Me)' },
                          ]}
                          value={remRecipientType}
                          onChange={(e) => setRemRecipientType(e.target.value)}
                        />
                        {remRecipientType === 'SIGNER' && (
                          <Select
                            label="Participant"
                            options={(a.parties || []).map((p) => ({
                              value: p.id,
                              label: `${p.name} (${p.email})`,
                            }))}
                            value={remPartyId || a.parties?.[0]?.id || ''}
                            onChange={(e) => setRemPartyId(e.target.value)}
                          />
                        )}
                      </div>
                      <div className={s.split}>
                        <Input
                          type="datetime-local"
                          label="Send reminder at"
                          value={reminder}
                          required
                          onChange={(e) => setReminder(e.target.value)}
                        />
                        <Input
                          label="Optional note"
                          placeholder="Friendly follow-up note…"
                          value={remMessage}
                          onChange={(e) => setRemMessage(e.target.value)}
                        />
                      </div>
                      <Button type="submit" icon={Plus} disabled={remBusy}>
                        {remBusy ? 'Scheduling…' : 'Schedule reminder'}
                      </Button>
                    </form>
                  )}
                  {realReminders.length === 0 ? (
                    <EmptyState
                      title="No reminders scheduled"
                      text="Automatic reminders are scheduled when agreements are dispatched, or add a manual reminder above."
                    />
                  ) : (
                    realReminders.map((r) => (
                      <div className={s.notification} key={r.id}>
                        <div style={{ flex: 1 }}>
                          <div className={s.flex}>
                            <strong>{r.recipientName}</strong>
                            <small className={s.muted}>{r.recipientEmail}</small>
                            <Badge status={r.status} />
                            <small className={s.muted}>{r.isAuto ? 'Auto' : 'Manual'}</small>
                          </div>
                          <p className={s.muted}>
                            <Clock3 size={13} /> Scheduled: {new Date(r.scheduledFor).toLocaleString()}
                            {r.sentAt ? ` · Sent: ${new Date(r.sentAt).toLocaleString()}` : ''}
                          </p>
                          {r.lastError && <p className={s.error}>{r.lastError}</p>}
                        </div>
                        {canManageReminders && r.status === 'PENDING' && (
                          <IconButton
                            icon={Trash2}
                            label="Cancel reminder"
                            onClick={async () => {
                              try {
                                const updated = await remindersService.cancelReminder(r.id, data.org);
                                setRealReminders((prev) =>
                                  prev.map((x) => (x.id === r.id ? updated : x))
                                );
                                toast('Reminder cancelled');
                              } catch (err) {
                                toast(err?.message || 'Failed to cancel reminder');
                              }
                            }}
                          />
                        )}
                      </div>
                    ))
                  )}
                </>
              ) : (
                <>
                  {writable && (
                    <form
                      className={s.flex}
                      onSubmit={(e) => {
                        e.preventDefault();
                        editAgreement(
                          id,
                          { reminders: [...(a.reminders || []), { date: reminder, id: Date.now() }] },
                          'Demo reminder added'
                        );
                        setReminder('');
                      }}
                    >
                      <Input
                        type="datetime-local"
                        label="Reminder date"
                        value={reminder}
                        required
                        onChange={(e) => setReminder(e.target.value)}
                      />
                      <Button type="submit" icon={Plus}>
                        Add reminder
                      </Button>
                    </form>
                  )}
                  <p className={s.muted}>Demo reminders appear here; no email will be sent.</p>
                  {(a.reminders || []).map((r) => (
                    <div className={s.between} key={r.id}>
                      <span>
                        <Clock3 size={14} /> {new Date(r.date).toLocaleString()}
                      </span>
                      {writable && (
                        <IconButton
                          icon={Trash2}
                          label="Remove reminder"
                          onClick={() =>
                            editAgreement(
                              id,
                              { reminders: a.reminders.filter((x) => x.id !== r.id) },
                              'Reminder removed'
                            )
                          }
                        />
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          </section>
        )}
      </div>

      <Modal open={share} onClose={() => setShare(false)} title="Share agreement">
        <p className={s.muted}>
          {isReal
            ? 'Direct document view link for authorized workspace members.'
            : 'This demo link works in this browser, where the agreement is stored.'}
        </p>
        <Input
          readOnly
          aria-label="Signing link"
          value={isReal ? `${origin}/app/agreements/${a.id}` : `${origin}/sign/${a.token}`}
        />
        <Button
          variant="primary"
          icon={Copy}
          onClick={() =>
            navigator.clipboard
              .writeText(
                isReal
                  ? `${window.location.origin}/app/agreements/${a.id}`
                  : `${window.location.origin}/sign/${a.token}`
              )
              .then(() => toast('Link copied to clipboard'))
              .catch(() => toast('Clipboard unavailable; select and copy the link.'))
          }
        >
          Copy link
        </Button>
      </Modal>

      <Modal open={invite} onClose={() => setInvite(false)} title="Invite a party">
        <form
          className={s.stack}
          onSubmit={async (e) => {
            e.preventDefault();
            if (isReal && realAgreement) {
              setBusy(true);
              try {
                const updatedParties = [
                  ...(realAgreement.parties || []).map((p, idx) => ({
                    name: p.name,
                    companyName: p.companyName || null,
                    email: p.email,
                    phone: p.phone || null,
                    role: p.role || 'SIGNER',
                    partyType: p.partyType || 'COUNTERPARTY',
                    signingSequence: p.signingSequence || idx + 1,
                  })),
                  {
                    name: name.trim(),
                    email: email.trim().toLowerCase(),
                    role: 'SIGNER',
                    partyType: 'COUNTERPARTY',
                    signingSequence: (realAgreement.parties?.length || 0) + 1,
                  },
                ];
                await agreementsService.updateAgreement(
                  id,
                  {
                    title: realAgreement.title,
                    description: realAgreement.description || null,
                    categoryId: realAgreement.category?.id || realAgreement.categoryId,
                    signingOrder: realAgreement.signingOrder || 'PARALLEL',
                    parties: updatedParties,
                    expectedRowVersion: realAgreement.rowVersion || 1,
                  },
                  data.org
                );
                toast('Party added to draft agreement');
                setInvite(false);
                setName('');
                setEmail('');
                await loadRealDetail();
              } catch (err) {
                toast(err?.message || 'Failed to add party');
              } finally {
                setBusy(false);
              }
              return;
            }
            editAgreement(
              id,
              { parties: [...(a.parties || []), { name, email, signed: false }] },
              'Party invited (demo)'
            );
            setInvite(false);
            setName('');
            setEmail('');
          }}
        >
          <Input label="Name" required value={name} onChange={(e) => setName(e.target.value)} />
          <Input
            label="Email"
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p className={s.muted}>
            {isReal
              ? 'Adds this participant to the draft so they receive an invitation when you send for signature.'
              : 'Demo invitation only; no email is sent.'}
          </p>
          <Button type="submit" variant="primary" icon={Send} disabled={busy}>
            Invite
          </Button>
        </form>
      </Modal>

      {/* Send Agreement for Signature Modal */}
      <Modal open={sendModalOpen} onClose={() => setSendModalOpen(false)} title="Send agreement for signature">
        <form
          className={s.stack}
          onSubmit={async (e) => {
            e.preventDefault();
            setSendingInProgress(true);
            try {
              const cleanCodes = Object.fromEntries(
                Object.entries(sendAccessCodes).filter(([, v]) => String(v || '').trim().length > 0)
              );
              await agreementsService.sendAgreementForSignature(
                id,
                {
                  expiresInDays: Number(sendExpiryDays),
                  customMessage: sendMessage || undefined,
                  accessCodes: cleanCodes,
                },
                data.org
              );
              toast('Agreement sent for signature!');
              setSendModalOpen(false);
              setSendAccessCodes({});
              await loadRealDetail();
              await loadSigningStatus();
              await queryClient.invalidateQueries({ queryKey: ['agreements'] });
              await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            } catch (err) {
              toast(err.message || 'Failed to send agreement');
            } finally {
              setSendingInProgress(false);
            }
          }}
        >
          <p className={s.muted}>
            Sending freezes document content and dispatches private signing links (signing order:{' '}
            <b>{a.signingOrder || 'PARALLEL'}</b>).
          </p>

          <div className={s.panel} style={{ padding: 12 }}>
            <h3 style={{ marginBottom: 8, fontSize: 13 }}>Recipients ({(a.parties || []).length})</h3>
            <div className={s.stack} style={{ gap: 10 }}>
              {(a.parties || []).map((p, idx) => (
                <div
                  key={p.id || idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 140px',
                    gap: 8,
                    alignItems: 'center',
                    borderBottom: idx < a.parties.length - 1 ? '1px solid var(--border)' : 'none',
                    paddingBottom: idx < a.parties.length - 1 ? 8 : 0,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 12 }}>{p.name}</div>
                    <div className={s.muted} style={{ fontSize: 11 }}>
                      {p.email} · {p.role || 'SIGNER'}
                      {a.signingOrder === 'SEQUENTIAL' ? ` · Step #${p.signingSequence || idx + 1}` : ''}
                    </div>
                  </div>
                  {p.id && (
                    <Input
                      aria-label={`Optional access code for ${p.name}`}
                      placeholder="Access code (optional)"
                      value={sendAccessCodes[p.id] || ''}
                      onChange={(e) =>
                        setSendAccessCodes((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <Input
            label="Invitation Expiration (Days)"
            type="number"
            min="1"
            max="90"
            value={sendExpiryDays}
            onChange={(e) => setSendExpiryDays(e.target.value)}
            required
          />
          <Textarea
            label="Optional Message to Recipients"
            value={sendMessage}
            onChange={(e) => setSendMessage(e.target.value)}
            placeholder="e.g. Please review and sign the agreement before closing."
          />

          <div className={s.panel} style={{ padding: 12, backgroundColor: 'var(--subtle)' }}>
            <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Invitation Preview</div>
            <div style={{ fontSize: 12 }}>
              <strong>Subject:</strong> Signature requested: {a.title}
            </div>
            <p className={s.muted} style={{ fontSize: 11, marginTop: 4 }}>
              Hello {(a.parties || [])[0]?.name || 'Recipient'}, you have been invited to review and sign{' '}
              <strong>{a.title}</strong>. Expires in {sendExpiryDays} days.
              {sendMessage ? ` Message: "${sendMessage}"` : ''} Link: {origin}/sign#&lt;token&gt;
            </p>
          </div>

          <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 12 }}>
            <Button variant="default" onClick={() => setSendModalOpen(false)} disabled={sendingInProgress}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" icon={Send} disabled={sendingInProgress}>
              {sendingInProgress ? 'Sending…' : 'Send invitations'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Agreement Modal */}
      <Modal open={cancelModalOpen} onClose={() => setCancelModalOpen(false)} title="Cancel agreement">
        <form
          className={s.stack}
          onSubmit={async (e) => {
            e.preventDefault();
            setCancelingInProgress(true);
            try {
              await agreementsService.cancelAgreement(id, cancelReason || undefined, data.org);
              toast('Agreement cancelled');
              setCancelModalOpen(false);
              await loadRealDetail();
              await loadSigningStatus();
              await queryClient.invalidateQueries({ queryKey: ['agreements'] });
              await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            } catch (err) {
              toast(err.message || 'Failed to cancel agreement');
            } finally {
              setCancelingInProgress(false);
            }
          }}
        >
          <p className={s.muted}>
            Cancelling will immediately revoke all outstanding signing links and mark the agreement as Cancelled.
          </p>
          <Textarea
            label="Reason for cancellation (optional)"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g. Terms renegotiated with counterparty."
          />
          <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 12 }}>
            <Button variant="default" onClick={() => setCancelModalOpen(false)} disabled={cancelingInProgress}>
              Keep agreement
            </Button>
            <Button type="submit" variant="danger" icon={X} disabled={cancelingInProgress}>
              {cancelingInProgress ? 'Cancelling…' : 'Confirm cancellation'}
            </Button>
          </div>
        </form>
      </Modal>

      <AttachmentPreviewModal
        open={previewOpen}
        onClose={() => {
          setPreviewOpen(false);
          setPreviewUrl('');
        }}
        attachment={previewAtt}
        previewUrl={previewUrl}
        onDownload={async (att) => {
          try {
            const dl = await attachmentsService.getDownloadUrl(id, att.id, 'attachment', data.org);
            window.open(dl.downloadUrl, '_blank', 'noopener,noreferrer');
          } catch (err) {
            toast(err?.message || 'Download unavailable');
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(isOpen) => {
          if (!isOpen && !revokingPartyId) setRevokeTarget(null);
        }}
        title="Revoke signing invitation?"
        description={
          revokeTarget
            ? `Revoke invitation for ${revokeTarget.name}? They will no longer be able to sign this agreement.`
            : ''
        }
        confirmLabel="Revoke invitation"
        variant="destructive"
        loading={Boolean(revokingPartyId)}
        onConfirm={async () => {
          if (!revokeTarget) return;
          const { partyId, name: targetName } = revokeTarget;
          setRevokingPartyId(partyId);
          try {
            await agreementsService.revokeInvitation(id, partyId, data.org);
            toast(`Invitation revoked for ${targetName}`);
            await loadSigningStatus();
            await loadRealDetail();
            setRevokeTarget(null);
          } catch (err) {
            toast(err.message || 'Failed to revoke invitation');
          } finally {
            setRevokingPartyId(null);
          }
        }}
      />
    </main>
  );
}
