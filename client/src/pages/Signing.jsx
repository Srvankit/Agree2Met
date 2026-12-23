import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import {
  CheckCircle2,
  PenLine,
  Trash2,
  LockKeyhole,
  Download,
  ShieldCheck,
  XCircle,
  Clock,
  WifiOff,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { Button, Input, Tabs, Textarea, EmptyState } from '../components/demo/ui';
import { Logo } from '../components/demo/Logo';
import { Document } from '../components/demo/Document';
import { signingService } from '../services/signingService';
import s from './pages.module.css';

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
  // Token extraction: check prop or URL hash fragment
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

  // Session & portal state
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [portalState, setPortalState] = useState('loading'); // loading | ready | access_code | waiting | expired | declined | invalid | rate_limited | network_error
  const [portalDetails, setPortalDetails] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Access code prompt state
  const [accessCode, setAccessCode] = useState('');
  const [accessCodeError, setAccessCodeError] = useState('');

  // Step flow: 0 = Electronic consent, 1 = Review, 2 = Sign, 3 = Completed
  const [step, setStep] = useState(0);
  const [consent, setConsent] = useState(false);

  // Signature modes: Draw, Type, Upload
  const [mode, setMode] = useState('Draw');
  const [typed, setTyped] = useState('');
  const [signature, setSignature] = useState('');
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef(null);

  // Decline & Review states
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);

  // Download state
  const [downloading, setDownloading] = useState(false);

  // Load session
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
    [token]
  );

  useEffect(() => {
    loadSession('');
  }, [loadSession]);

  // Canvas drawing helpers
  const getCanvasPoint = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: ((e.clientX - rect.left) * 700) / rect.width,
      y: ((e.clientY - rect.top) * 180) / rect.height,
    };
  };

  const handlePointerDown = (e) => {
    drawingRef.current = true;
    lastPointRef.current = getCanvasPoint(e);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current) return;
    const current = getCanvasPoint(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (!current || !lastPointRef.current || !ctx) return;

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(current.x, current.y);
    ctx.stroke();

    lastPointRef.current = current;
    setSignature(canvasRef.current.toDataURL('image/png'));
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 700, 180);
    }
    setSignature('');
  };

  const handleUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 300 * 1024) {
      setError('Choose a PNG or JPEG image smaller than 300 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setSignature(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleConsent = async () => {
    if (!consent) {
      setError('You must check the electronic consent box to proceed.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signingService.giveConsent(token);
      setStep(1);
    } catch (err) {
      setError(err.message || 'Failed to record electronic consent');
    } finally {
      setBusy(false);
    }
  };

  const handleSign = async () => {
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
          : null
      );
      setStep(3);
    } catch (err) {
      if (err?.code === 'ALREADY_SIGNED') {
        setStep(3);
      } else {
        setError(err.message || 'Failed to submit electronic signature');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async (e) => {
    e.preventDefault();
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
      setError(err.message || 'Failed to decline agreement');
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (decision) => {
    setBusy(true);
    setError('');
    try {
      await signingService.submitReview(token, decision, reviewComment || undefined);
      setReviewOpen(false);
      setSession((prev) =>
        prev ? { ...prev, status: decision === 'APPROVED' ? 'SIGNED' : 'DECLINED', hasSigned: true } : null
      );
      setStep(3);
    } catch (err) {
      setError(err.message || 'Failed to submit review');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async () => {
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
      setError(err.message || 'Executed document is still being finalized. Please try again shortly.');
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
          m.amount || (doc.paymentTerms?.totalAmount ? (doc.paymentTerms.totalAmount * m.percentage) / 100 : 0),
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
      <main className={s.signPage}>
        <header className={s.signHeader}>
          <Link to="/" className={s.flex}>
            <Logo />
            <b>Agree2Met</b>
          </Link>
          <span className={s.muted}>
            <LockKeyhole size={12} /> Encrypted Signing Session
          </span>
        </header>
        <div style={{ textAlign: 'center', padding: '60px 0', minHeight: '360px' }}>
          <p className={s.muted}>Loading signing portal…</p>
        </div>
      </main>
    );
  }

  if (portalState === 'access_code') {
    return (
      <main className={s.auth}>
        <div className={s.authBox}>
          <div className={s.authLogo}>
            <Logo />
            <span>Agree2Met</span>
          </div>
          <h1>Security Access Code</h1>
          <p className={s.muted}>
            This invitation requires an access code provided by the agreement sender.
          </p>
          {accessCodeError && (
            <div className={s.error} role="alert">
              {accessCodeError}
            </div>
          )}
          <form
            className={s.stack}
            onSubmit={(e) => {
              e.preventDefault();
              loadSession(accessCode);
            }}
          >
            <Input
              label="Access Code"
              type="text"
              required
              autoFocus
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              placeholder="Enter access code"
            />
            <Button type="submit" variant="primary" disabled={!accessCode.trim() || loading}>
              Verify &amp; Open Document
            </Button>
          </form>
        </div>
      </main>
    );
  }

  if (portalState === 'waiting') {
    return (
      <main className={s.signPage}>
        <header className={s.signHeader}>
          <Link to="/" className={s.flex}>
            <Logo />
            <b>Agree2Met</b>
          </Link>
          <span className={s.muted}>
            <LockKeyhole size={12} /> Sequential Signing
          </span>
        </header>
        <div className={s.aiWelcome}>
          <Clock size={48} style={{ color: 'var(--primary)' }} />
          <h1>Waiting for previous signer</h1>
          <p>
            {portalDetails?.agreementTitle ? (
              <>
                <b>{portalDetails.agreementTitle}</b> uses sequential signing.
              </>
            ) : (
              'This agreement uses sequential signing.'
            )}{' '}
            Your turn begins automatically once previous participants complete signing. You will receive a new email link when it is your turn.
          </p>
        </div>
      </main>
    );
  }

  if (portalState === 'expired') {
    return (
      <main className={s.auth}>
        <EmptyState
          title="Signing link expired"
          text="This signing invitation has expired. Ask the agreement sender to resend a fresh invitation."
        />
      </main>
    );
  }

  if (portalState === 'rate_limited') {
    return (
      <main className={s.auth}>
        <div className={s.authBox} style={{ textAlign: 'center' }}>
          <AlertTriangle size={40} style={{ margin: '0 auto', color: 'var(--danger)' }} />
          <h1>Too many attempts</h1>
          <p className={s.muted}>{error}</p>
        </div>
      </main>
    );
  }

  if (portalState === 'network_error') {
    return (
      <main className={s.auth}>
        <div className={s.authBox} style={{ textAlign: 'center' }}>
          <WifiOff size={40} style={{ margin: '0 auto', color: 'var(--muted)' }} />
          <h1>Connection error</h1>
          <p className={s.muted}>{error}</p>
          <Button icon={RefreshCw} variant="primary" onClick={() => loadSession()}>
            Retry
          </Button>
        </div>
      </main>
    );
  }

  if (portalState === 'declined' || session?.status === 'DECLINED') {
    return (
      <main className={s.signPage}>
        <header className={s.signHeader}>
          <Link to="/" className={s.flex}>
            <Logo />
            <b>Agree2Met</b>
          </Link>
          <span className={s.muted}>
            <LockKeyhole size={12} /> Signing Portal
          </span>
        </header>
        <div className={s.aiWelcome}>
          <XCircle size={48} style={{ color: 'var(--danger)' }} />
          <h1>Agreement Declined</h1>
          <p>
            This agreement{session?.document?.title ? ` (${session.document.title})` : ''} has been declined. The
            agreement sender has been notified.
          </p>
        </div>
      </main>
    );
  }

  if (portalState === 'invalid' || !token || !session) {
    return (
      <main className={s.signPage}>
        <header className={s.signHeader}>
          <Link to="/" className={s.flex}>
            <Logo />
            <b>Agree2Met</b>
          </Link>
          <span className={s.muted}>
            <LockKeyhole size={12} /> Encrypted Signing Session
          </span>
        </header>
        <div style={{ padding: '40px 0' }}>
          <EmptyState title="Link unavailable" text={GENERIC_INVALID_LINK_MSG} />
        </div>
      </main>
    );
  }

  return (
    <main className={s.signPage}>
      <header className={s.signHeader}>
        <Link to="/" className={s.flex}>
          <Logo />
          <b>Agree2Met</b>
        </Link>
        <span className={s.muted}>
          <ShieldCheck size={14} style={{ color: 'var(--primary)', verticalAlign: 'middle', marginRight: 4 }} />
          Signing Session
        </span>
      </header>

      {error && (
        <div className={s.error} role="alert" style={{ marginBottom: 20 }}>
          {error}
        </div>
      )}

      {/* STEP 0: Electronic consent */}
      {step === 0 && (
        <div className={s.stack}>
          <h1>Electronic consent</h1>
          <h2>{session.document?.title}</h2>
          <p className={s.muted}>
            Invited: <b>{session.name}</b> ({session.email}) · Role: <b>{session.role}</b> · Document Ref:{' '}
            <span className={s.reference}>{session.document?.referenceNumber}</span>
          </p>

          <div className={s.panel} style={{ padding: 20, marginTop: 16 }}>
            <h3 style={{ marginBottom: 10 }}>Electronic consent</h3>
            <label className={s.checkRow} style={{ marginTop: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              <span style={{ fontWeight: 600 }}>{session.consentText || DEFAULT_CONSENT_TEXT}</span>
            </label>
            <div className={s.muted} style={{ fontSize: 12, lineHeight: 1.7, marginTop: 16 }}>
              <p>{session.identityNotice || DEFAULT_IDENTITY_NOTICE}</p>
              <p style={{ marginTop: 8 }}>{session.signatureRecordNotice || DEFAULT_RECORD_NOTICE}</p>
            </div>
          </div>

          <div className={s.signActions}>
            <Button variant="danger" onClick={() => setDeclineOpen(true)}>
              Decline to sign
            </Button>
            <Button variant="primary" disabled={!consent || busy} onClick={handleConsent}>
              {busy ? 'Recording consent…' : 'Review document →'}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 1: Document Review */}
      {step === 1 && (
        <>
          <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2>Document Review</h2>
              <p className={s.muted}>Please review all clauses and payment terms before signing.</p>
            </div>
            <span className={s.reference}>Seq #{session.signingSequence}</span>
          </div>

          {displayAgreement && <Document agreement={displayAgreement} />}

          {session.attachments?.length > 0 && (
            <div className={s.panel} style={{ padding: 16, marginTop: 16 }}>
              <h3 style={{ marginBottom: 8 }}>Supporting Attachments ({session.attachments.length})</h3>
              <div className={s.stack}>
                {session.attachments.map((att) => (
                  <div className={s.between} key={att.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
                    <div>
                      <b>{att.sanitizedFilename}</b>
                      <p className={s.muted} style={{ fontSize: 11 }}>
                        {att.mimeType} · {Math.max(1, Math.round(Number(att.fileSizeBytes || 0) / 1024))} KB · SHA-256 {String(att.sha256 || '').slice(0, 12)}…
                      </p>
                    </div>
                    <Button
                      icon={Download}
                      onClick={async () => {
                        try {
                          const dl = await signingService.downloadAttachment(token, att.id, 'attachment');
                          window.open(dl.downloadUrl, '_blank', 'noopener,noreferrer');
                        } catch (err) {
                          setError(err?.message || 'Failed to download attachment.');
                        }
                      }}
                    >
                      Download
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className={s.signActions}>
            <Button variant="danger" onClick={() => setDeclineOpen(true)}>
              Decline to sign
            </Button>
            {['APPROVER', 'REVIEWER'].includes(session.role) && session.role === 'REVIEWER' ? (
              <Button variant="primary" onClick={() => setReviewOpen(true)}>
                Submit Review Decision
              </Button>
            ) : (
              <Button variant="primary" icon={PenLine} onClick={() => setStep(2)}>
                Continue to signature →
              </Button>
            )}
          </div>
        </>
      )}

      {/* STEP 2: Signature Capture */}
      {step === 2 && (
        <div className={s.stack}>
          <h1>Apply Your Electronic Signature</h1>
          <p className={s.muted}>
            Signing as: <b>{session.name}</b> · Document: <b>{session.document?.title}</b>
          </p>

          <Tabs
            items={['Draw', 'Type', 'Upload']}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setSignature('');
              setError('');
            }}
          />

          {mode === 'Draw' && (
            <div className={s.stack} role="tabpanel" aria-label="Draw signature">
              <canvas
                ref={canvasRef}
                width="700"
                height="180"
                className={s.signatureCanvas}
                aria-label="Draw your signature"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              />
              <div className={s.between} style={{ flexWrap: 'wrap' }}>
                <p className={s.muted} style={{ fontSize: 12 }}>
                  Using keyboard or screen reader?{' '}
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setMode('Type');
                      setSignature('');
                      setError('');
                    }}
                  >
                    Switch to typed signature
                  </Button>
                </p>
                <Button icon={Trash2} onClick={clearCanvas}>
                  Clear canvas
                </Button>
              </div>
            </div>
          )}

          {mode === 'Type' && (
            <div className={s.stack} role="tabpanel" aria-label="Type signature">
              <Input
                label="Type your full name"
                value={typed}
                placeholder={session.name}
                onChange={(e) => setTyped(e.target.value)}
              />
              <div className={s.typedSignature}>{typed || session.name}</div>
            </div>
          )}

          {mode === 'Upload' && (
            <div className={s.stack} role="tabpanel" aria-label="Upload signature image">
              <Input
                label="Upload signature image (PNG/JPEG, max 300 KB)"
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleUpload}
              />
              {signature && (
                <div style={{ textAlign: 'center', padding: 10, background: 'var(--subtle)', borderRadius: 6 }}>
                  <img src={signature} alt="Uploaded signature" className={s.signatureImage} />
                </div>
              )}
            </div>
          )}

          <div className={s.notice} style={{ fontSize: 12, lineHeight: 1.7 }}>
            <p>{session.identityNotice || DEFAULT_IDENTITY_NOTICE}</p>
            <p style={{ marginTop: 6 }}>{session.signatureRecordNotice || DEFAULT_RECORD_NOTICE}</p>
          </div>

          <div className={s.signActions}>
            <Button onClick={() => setStep(1)} disabled={busy}>
              ← Back to document
            </Button>
            <Button
              variant="primary"
              disabled={busy || (mode === 'Type' ? !typed.trim() : !signature)}
              onClick={handleSign}
            >
              {busy ? 'Signing…' : 'Confirm & sign'}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: Signed & Confirmed */}
      {step === 3 && (() => {
        const isAgreementCompleted = session.agreementStatus === 'COMPLETED';
        const isFinalizingPdf = isAgreementCompleted && Boolean(session.finalizingDocument);
        const canDownloadExecuted = isAgreementCompleted && !isFinalizingPdf;

        return (
          <div className={s.aiWelcome}>
            <CheckCircle2 size={56} style={{ color: 'var(--success)' }} />
            <h1 style={{ marginTop: 16 }}>Signature Recorded</h1>
            <p style={{ maxWidth: 540, margin: '14px auto', lineHeight: 1.8 }}>
              Thank you, <b>{session.name}</b>. Your electronic signature record and audit timestamp have been saved.
              {canDownloadExecuted
                ? ' All required participants have signed and your executed PDF is ready to download.'
                : isFinalizingPdf
                  ? ' The executed PDF is currently being finalized—you can check status shortly to download it.'
                  : ' A copy of the executed PDF will be available once all required participants have signed.'}
            </p>

            <div className={s.centerActions} style={{ marginTop: 24 }}>
              {canDownloadExecuted && (
                <Button variant="primary" icon={Download} disabled={downloading} onClick={handleDownload}>
                  {downloading ? 'Preparing PDF…' : 'Download Executed PDF'}
                </Button>
              )}
              {isFinalizingPdf && (
                <Button variant="secondary" icon={RefreshCw} disabled={loading} onClick={() => loadSession('')}>
                  Check PDF status
                </Button>
              )}
              <Link to="/" className={s.textLink} style={{ alignSelf: 'center', marginLeft: 12 }}>
                Back to Agree2Met →
              </Link>
            </div>
          </div>
        );
      })()}

      {/* Decline Modal */}
      {declineOpen && (
        <form className={`${s.panel} ${s.stack}`} style={{ padding: 24, marginTop: 20 }} onSubmit={handleDecline}>
          <h2>Decline this agreement</h2>
          <p className={s.muted}>
            Please provide a specific reason for declining to sign. This will be recorded in the agreement audit trail.
          </p>
          <Textarea
            label="Reason for declining (minimum 5 characters)"
            value={declineReason}
            required
            minLength={5}
            onChange={(e) => setDeclineReason(e.target.value)}
            placeholder="e.g. Disagree with payment terms in clause 3.2"
          />
          <div className={s.signActions}>
            <Button onClick={() => setDeclineOpen(false)} disabled={busy}>
              Keep reviewing
            </Button>
            <Button type="submit" variant="danger" disabled={busy || declineReason.trim().length < 5}>
              {busy ? 'Declining…' : 'Confirm decline'}
            </Button>
          </div>
        </form>
      )}

      {/* Review Decision Modal (for Reviewer) */}
      {reviewOpen && (
        <div className={`${s.panel} ${s.stack}`} style={{ padding: 24, marginTop: 20 }}>
          <h2>Submit Review Decision</h2>
          <Textarea
            label="Comments or requested revisions"
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder="e.g. Terms look good; approved."
          />
          <div className={s.signActions}>
            <Button onClick={() => setReviewOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => handleReview('CHANGES_REQUESTED')}>
              Request Changes
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => handleReview('APPROVED')}>
              Approve Document
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}
