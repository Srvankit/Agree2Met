import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import {
  CheckCircle2,
  PenLine,
  Trash2,
  LockKeyhole,
  Download,
  AlertCircle,
  ShieldCheck,
  FileText,
  XCircle,
  HelpCircle,
} from 'lucide-react';
import { useWorkspace } from '../context/Workspace';
import { Button, Input, Tabs, Textarea, EmptyState, Select } from '../components/demo/ui';
import { Logo } from '../components/demo/Shell';
import { Document } from '../components/demo/Document';
import { signingService } from '../services/signingService';
import { isServiceReal } from '../services/serviceMode';
import s from './pages.module.css';

const DEFAULT_CONSENT_TEXT =
  'By checking this box, I acknowledge that I am agreeing to conduct this transaction electronically pursuant to the Electronic Signatures in Global and National Commerce Act (ESIGN) and the Uniform Electronic Transactions Act (UETA). I agree that my electronic signature constitutes my legal signature and holds the same validity and effect as a handwritten pen-and-ink signature.';

export function Signing({ token: propToken }) {
  const { data, editAgreement, ready } = useWorkspace();
  const isReal = isServiceReal('signing') || isServiceReal('agreements-signing');

  // Token extraction: check prop or URL hash fragment
  const [token, setToken] = useState(() => {
    if (propToken) return propToken;
    if (typeof window !== 'undefined' && window.location.hash) {
      const hashToken = window.location.hash.replace(/^#/, '');
      // Immediately strip hash fragment to prevent leakage via history or referrer
      window.history.replaceState(null, '', window.location.pathname);
      return hashToken;
    }
    return '';
  });

  // Session state
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Access code prompt state
  const [needsAccessCode, setNeedsAccessCode] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [accessCodeError, setAccessCodeError] = useState('');

  // Step flow: 0 = Consent, 1 = Review, 2 = Sign, 3 = Completed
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
    async (codeToTry = accessCode) => {
      if (!token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const sess = await signingService.openSigning(token, codeToTry || undefined);
        setSession(sess);
        setNeedsAccessCode(false);
        setAccessCodeError('');
        if (sess.hasSigned || sess.status === 'SIGNED') {
          setStep(3);
        } else if (sess.hasConsented || sess.status === 'CONSENTED') {
          setConsent(true);
          setStep(1);
        }
      } catch (err) {
        if (err.statusCode === 401 && (err.code === 'INVALID_ACCESS_CODE' || err.code === 'ACCESS_CODE_REQUIRED')) {
          setNeedsAccessCode(true);
          setAccessCodeError(err.message || 'Access code required');
        } else if (err.statusCode === 429) {
          setError(err.message || 'Too many attempts. This signing session is temporarily locked.');
        } else {
          setError(err.message || 'Failed to open signing session. The link may be expired or invalid.');
        }
      } finally {
        setLoading(false);
      }
    },
    [token, accessCode]
  );

  useEffect(() => {
    loadSession();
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
    if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) {
      setError('Choose a PNG or JPEG image smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setSignature(String(reader.result));
    reader.readAsDataURL(file);
  };

  // Convert typed name to a canvas data URL signature
  const generateTypedSignatureDataUrl = (name) => {
    const offscreen = document.createElement('canvas');
    offscreen.width = 700;
    offscreen.height = 180;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 700, 180);
    ctx.font = 'italic 44px "Brush Script MT", "Segoe Script", cursive, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 350, 90);
    return offscreen.toDataURL('image/png');
  };

  // Consent submission
  const handleConsent = async () => {
    if (!consent) {
      setError('You must accept the electronic signature disclosure to proceed.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (token) {
        await signingService.giveConsent(token);
      }
      setStep(1);
    } catch (err) {
      setError(err.message || 'Failed to record electronic consent');
    } finally {
      setBusy(false);
    }
  };

  // Signing submission
  const handleSign = async () => {
    setError('');
    const sigImage =
      mode === 'Type' ? generateTypedSignatureDataUrl(typed.trim() || session?.name || 'Signer') : signature;

    if (mode === 'Type' && !typed.trim()) {
      setError('Please type your legal name to sign.');
      return;
    }
    if ((mode === 'Draw' || mode === 'Upload') && !signature) {
      setError('A valid signature is required.');
      return;
    }

    setBusy(true);
    try {
      await signingService.signDocument({
        token,
        signatureType: mode === 'Draw' ? 'DRAWN' : mode === 'Type' ? 'TYPED' : 'UPLOADED',
        typedName: mode === 'Type' ? typed.trim() : undefined,
        signatureImageBase64: sigImage,
      });
      setStep(3);
    } catch (err) {
      setError(err.message || 'Failed to submit electronic signature');
    } finally {
      setBusy(false);
    }
  };

  // Decline submission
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
      setSession((prev) => (prev ? { ...prev, status: 'DECLINED' } : null));
    } catch (err) {
      setError(err.message || 'Failed to decline agreement');
    } finally {
      setBusy(false);
    }
  };

  // Review submission (Approvers / Reviewers)
  const handleReview = async (decision) => {
    setBusy(true);
    setError('');
    try {
      await signingService.submitReview(token, decision, reviewComment || undefined);
      setReviewOpen(false);
      setSession((prev) => (prev ? { ...prev, status: decision === 'APPROVED' ? 'APPROVED' : 'REVIEWED' } : null));
    } catch (err) {
      setError(err.message || 'Failed to submit review');
    } finally {
      setBusy(false);
    }
  };

  // Presigned download of executed PDF
  const handleDownload = async () => {
    setDownloading(true);
    try {
      const res = await signingService.downloadDocument(token);
      if (res.downloadUrl && res.downloadUrl !== '#') {
        window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
      } else {
        setError('Document download link will be available once all counterparties have executed.');
      }
    } catch (err) {
      setError(err.message || 'Failed to generate document download link');
    } finally {
      setDownloading(false);
    }
  };

  // Map session document to Document component shape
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
        amount: m.amount || (doc.paymentTerms?.totalAmount ? (doc.paymentTerms.totalAmount * m.percentage) / 100 : 0),
      })),
      clauses: (doc.clauses || []).map((c) => ({
        title: `${c.sectionNumber} ${c.title}`,
        text: c.content,
      })),
      parties: (doc.parties || []).map((p) => ({
        name: p.name,
        email: p.id === session.participantId ? session.email : 'counterparty@agree2met.com',
        signed: p.status === 'SIGNED' || (p.id === session.participantId && session.hasSigned),
      })),
    };
  }, [session]);

  // Loading state
  if (loading) {
    return (
      <main className={s.signPage}>
        <div style={{ textAlign: 'center', padding: '60px 0' }}>
          <p className={s.muted}>Loading secure signing portal…</p>
        </div>
      </main>
    );
  }

  // Access code entry prompt
  if (needsAccessCode) {
    return (
      <main className={s.auth}>
        <div className={s.authBox}>
          <div className={s.authLogo}>
            <Logo />
            <span>Agree2Met</span>
          </div>
          <h1>Security Access Code</h1>
          <p className={s.muted}>
            This agreement is protected by a one-time access code. Enter the code provided by the agreement creator.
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
              label="Access Code (PIN)"
              type="text"
              required
              autoFocus
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              placeholder="e.g. 123456"
            />
            <Button type="submit" variant="primary" disabled={!accessCode.trim() || loading}>
              Verify & View Agreement
            </Button>
          </form>
        </div>
      </main>
    );
  }

  // Error or Missing Token
  if (!token || !session) {
    return (
      <main className={s.auth}>
        <EmptyState
          title="Invalid or Missing Signing Link"
          text={error || 'This signing link is incomplete or not available. Please check the invitation email.'}
        />
        {!token && (
          <div style={{ marginTop: 20, textAlign: 'center' }}>
            <Input
              label="Paste signing token"
              placeholder="e.g. 32-character hexadecimal token"
              onChange={(e) => setToken(e.target.value.trim())}
            />
          </div>
        )}
      </main>
    );
  }

  // Declined state
  if (session.status === 'DECLINED') {
    return (
      <main className={s.signPage}>
        <header className={s.signHeader}>
          <Link to="/" className={s.flex}>
            <Logo />
            <b>Agree2Met</b>
          </Link>
          <span className={s.muted}>
            <LockKeyhole size={12} /> Secure Signing Portal
          </span>
        </header>
        <div className={s.aiWelcome}>
          <XCircle size={48} style={{ color: 'var(--danger)' }} />
          <h1>Agreement Declined</h1>
          <p>You have declined to sign {session.document?.title}. The agreement creator has been notified.</p>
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
          256-bit Encrypted Signing Session
        </span>
      </header>

      {error && (
        <div className={s.error} role="alert" style={{ marginBottom: 20 }}>
          {error}
        </div>
      )}

      {/* STEP 0: Affirmative Electronic Consent */}
      {step === 0 && (
        <div className={s.stack}>
          <h1>Electronic Signature Invitation</h1>
          <h2>{session.document?.title}</h2>
          <p className={s.muted}>
            Invited: <b>{session.name}</b> ({session.email}) · Role: <b>{session.role}</b> · Document Ref:{' '}
            <span className={s.reference}>{session.document?.referenceNumber}</span>
          </p>

          <div className={s.panel} style={{ padding: 20, marginTop: 16 }}>
            <h3 style={{ marginBottom: 10 }}>Electronic Disclosure & Consent Notice</h3>
            <p className={s.muted} style={{ fontSize: 13, lineHeight: 1.8 }}>
              {session.consentDisclosure || DEFAULT_CONSENT_TEXT}
            </p>
            <label className={s.checkRow} style={{ marginTop: 16, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              <span style={{ fontWeight: 600 }}>I agree to conduct this transaction electronically</span>
            </label>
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
              <p className={s.muted}>Please carefully review all clauses and payment terms before signing.</p>
            </div>
            <span className={s.reference}>Seq #{session.signingSequence}</span>
          </div>

          {displayAgreement && <Document agreement={displayAgreement} />}

          <div className={s.signActions}>
            <Button variant="danger" onClick={() => setDeclineOpen(true)}>
              Decline to sign
            </Button>
            {['APPROVER', 'REVIEWER'].includes(session.role) ? (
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
            <div className={s.stack}>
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
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button icon={Trash2} onClick={clearCanvas}>
                  Clear canvas
                </Button>
              </div>
            </div>
          )}

          {mode === 'Type' && (
            <div className={s.stack}>
              <Input
                label="Type your legal name"
                value={typed}
                placeholder={session.name}
                onChange={(e) => setTyped(e.target.value)}
              />
              <div className={s.typedSignature}>{typed || session.name}</div>
            </div>
          )}

          {mode === 'Upload' && (
            <div className={s.stack}>
              <Input label="Upload signature image (PNG/JPEG, max 2 MB)" type="file" accept="image/*" onChange={handleUpload} />
              {signature && (
                <div style={{ textAlign: 'center', padding: 10, background: 'var(--subtle)', borderRadius: 6 }}>
                  <img src={signature} alt="Uploaded signature" className={s.signatureImage} />
                </div>
              )}
            </div>
          )}

          <div className={s.notice} style={{ fontSize: 12 }}>
            By clicking "Confirm & sign", you execute this legal document with an affirmative electronic signature
            stamped with your cryptographic hash, timestamp, and verification audit trail.
          </div>

          <div className={s.signActions}>
            <Button onClick={() => setStep(1)} disabled={busy}>
              ← Back to document
            </Button>
            <Button
              variant="primary"
              disabled={busy || (mode === 'Type' ? !typed.trim() && !session.name : !signature)}
              onClick={handleSign}
            >
              {busy ? 'Signing & securing…' : 'Confirm & sign'}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: Signed & Confirmed */}
      {step === 3 && (
        <div className={s.aiWelcome}>
          <CheckCircle2 size={56} style={{ color: 'var(--success)' }} />
          <h1 style={{ marginTop: 16 }}>Signed. Sealed. Sorted.</h1>
          <p style={{ maxWidth: 540, margin: '14px auto', lineHeight: 1.8 }}>
            Thank you, <b>{session.name}</b>. Your electronic signature has been cryptographically recorded and verified.
            A copy of the fully executed agreement will be delivered once all counterparties have completed signing.
          </p>

          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 24 }}>
            <Button variant="primary" icon={Download} disabled={downloading} onClick={handleDownload}>
              {downloading ? 'Preparing PDF…' : 'Download Executed PDF'}
            </Button>
            <Link to="/" className={s.textLink} style={{ alignSelf: 'center', marginLeft: 12 }}>
              Back to Agree2Met →
            </Link>
          </div>
        </div>
      )}

      {/* Decline Modal */}
      {declineOpen && (
        <form className={`${s.panel} ${s.stack}`} style={{ padding: 24, marginTop: 20 }} onSubmit={handleDecline}>
          <h2>Decline this agreement</h2>
          <p className={s.muted}>
            Please provide a specific reason for declining to sign. This will be recorded on the tamper-evident audit
            trail.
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

      {/* Review Decision Modal (for Approver/Reviewer) */}
      {reviewOpen && (
        <div className={`${s.panel} ${s.stack}`} style={{ padding: 24, marginTop: 20 }}>
          <h2>Submit Review Decision</h2>
          <Textarea
            label="Comments or requested revisions (optional)"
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
