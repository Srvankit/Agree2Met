import React, { useEffect, useState, useCallback } from 'react';
import {
  betaFetch,
  BetaApiError,
  type BetaUser,
  type RegistrationConfig,
  type VaultDocument,
  type VaultUsage,
  type SessionItem,
  type LinkedIdentities,
} from './betaApi';

type View =
  | 'landing'
  | 'login'
  | 'register'
  | 'verify'
  | 'forgot'
  | 'reset'
  | 'app'
  | 'settings';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function getInitialView(): View {
  const p = window.location.pathname;
  if (p.startsWith('/verify-email')) return 'verify';
  if (p.startsWith('/reset-password')) return 'reset';
  if (p.startsWith('/forgot-password')) return 'forgot';
  if (p.startsWith('/login')) return 'login';
  if (p.startsWith('/register')) return 'register';
  if (p.startsWith('/app/settings')) return 'settings';
  if (p.startsWith('/app')) return 'app';
  return 'landing';
}

function scanBadgeClass(status: VaultDocument['scanStatus']): string {
  if (status === 'CLEAN') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (status === 'PENDING_SCAN') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

function scanLabel(status: VaultDocument['scanStatus']): string {
  if (status === 'CLEAN') return 'Clean — Available';
  if (status === 'PENDING_SCAN') return 'Pending Security Scan';
  if (status === 'INFECTED') return 'Blocked — Malware Detected';
  return 'Scan Error — Blocked';
}

export function BetaApp() {
  const [view, setView] = useState<View>(getInitialView);
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [regConfig, setRegConfig] = useState<RegistrationConfig | null>(null);
  const [user, setUser] = useState<BetaUser | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Forms
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [busy, setBusy] = useState(false);

  // Vault state (strictly real backend responses — empty by default)
  const [usage, setUsage] = useState<VaultUsage | null>(null);
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [identities, setIdentities] = useState<LinkedIdentities | null>(null);

  const navigate = useCallback((next: View, path: string) => {
    window.history.pushState({}, '', path);
    setView(next);
    setErrorMsg(null);
    setNotice(null);
  }, []);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setBackendError(null);
    try {
      const cfg = await betaFetch<RegistrationConfig>('/api/v1/auth/registration-config');
      setRegConfig(cfg);
      try {
        const me = await betaFetch<{ user?: BetaUser } & BetaUser>('/api/v1/auth/me');
        const resolved = me.user ?? me;
        setUser(resolved);
        if (window.location.pathname === '/' || window.location.pathname === '/login' || window.location.pathname === '/register') {
          window.history.replaceState({}, '', '/app');
          setView('app');
        }
      } catch (err) {
        if (err instanceof BetaApiError && err.status === 401) {
          setUser(null);
        } else {
          throw err;
        }
      }
    } catch {
      setBackendError('Unable to reach the Agree2Met server right now. No fallback or mock data is used.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadVault = useCallback(async () => {
    if (!user || !user.isEmailVerified) return;
    try {
      const [u, d] = await Promise.all([
        betaFetch<VaultUsage>('/api/v1/vault/usage'),
        betaFetch<{ documents: VaultDocument[] }>('/api/v1/vault/documents'),
      ]);
      setUsage(u);
      setDocuments(d.documents);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load workspace documents.');
    }
  }, [user]);

  const loadSettingsData = useCallback(async () => {
    if (!user) return;
    try {
      const [sess, idents] = await Promise.all([
        betaFetch<{ sessions?: SessionItem[] } | SessionItem[]>('/api/v1/auth/sessions'),
        betaFetch<LinkedIdentities>('/api/v1/auth/identities'),
      ]);
      setSessions(Array.isArray(sess) ? sess : sess.sessions ?? []);
      setIdentities(idents);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load security settings.');
    }
  }, [user]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reason = params.get('reason');
    const google = params.get('google');
    if (reason === 'link_required') {
      setNotice('An account already exists with this email. Sign in with your password first, then link Google from Settings.');
    } else if (reason === 'oauth_failed') {
      setErrorMsg('Google sign-in could not be completed. Please try again.');
    } else if (reason === 'enrollment_closed') {
      setNotice('Beta enrollment is currently full or closed.');
    } else if (google === 'linked') {
      setNotice('Google account linked successfully.');
    }
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (user && view === 'app') void loadVault();
    if (user && view === 'settings') void loadSettingsData();
  }, [user, view, loadVault, loadSettingsData]);

  // Auto-verify email when visiting /verify-email?token=...
  useEffect(() => {
    if (view !== 'verify') return;
    const token = new URLSearchParams(window.location.search).get('token');
    if (!token) {
      setErrorMsg('Missing verification token.');
      return;
    }
    setBusy(true);
    betaFetch<{ message?: string }>('/api/v1/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then((res) => setNotice(res.message || 'Email verified. You can now sign in.'))
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Verification failed.'))
      .finally(() => setBusy(false));
  }, [view]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await betaFetch('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await loadBootstrap();
      navigate('app', '/app');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await betaFetch<{ message: string }>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({ firstName, lastName, email, password }),
      });
      setNotice(res.message);
      setPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await betaFetch<{ message: string }>('/api/v1/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setNotice(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await betaFetch<{ message: string }>('/api/v1/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setNotice(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    const token = new URLSearchParams(window.location.search).get('token') || '';
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await betaFetch<{ message: string }>('/api/v1/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password: newPassword }),
      });
      setNotice(res.message);
      setNewPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await betaFetch('/api/v1/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    setDocuments([]);
    setUsage(null);
    navigate('landing', '/');
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append('file', file);
      await betaFetch('/api/v1/vault/documents', { method: 'POST', body: form });
      setNotice('Uploaded to quarantine. File remains blocked from download until local ClamAV scan clears it.');
      await loadVault();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(docId: string) {
    setErrorMsg(null);
    try {
      const res = await betaFetch<{ downloadUrl: string; filename: string }>(
        `/api/v1/vault/documents/${docId}/download?disposition=attachment`,
      );
      const a = document.createElement('a');
      a.href = res.downloadUrl;
      a.download = res.filename;
      a.rel = 'noopener noreferrer';
      a.click();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download blocked.');
    }
  }

  async function handleDelete(docId: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      await betaFetch(`/api/v1/vault/documents/${docId}`, { method: 'DELETE' });
      await loadVault();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkGoogle() {
    try {
      const res = await betaFetch<{ authUrl: string }>('/api/v1/auth/oauth/google/link/start', {
        method: 'POST',
      });
      window.location.href = res.authUrl;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not initiate Google linking.');
    }
  }

  async function handleUnlinkGoogle() {
    try {
      await betaFetch('/api/v1/auth/oauth/google/link', { method: 'DELETE' });
      setNotice('Google account unlinked.');
      await loadSettingsData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not unlink Google account.');
    }
  }

  async function handleSetPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await betaFetch('/api/v1/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword: password || undefined, newPassword }),
      });
      setNotice('Password saved.');
      setPassword('');
      setNewPassword('');
      await loadSettingsData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeSession(sessionId: string) {
    try {
      await betaFetch(`/api/v1/auth/sessions/${sessionId}`, { method: 'DELETE' });
      await loadSettingsData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revoke session.');
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!window.confirm('Permanently delete your account and all uploaded documents?')) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await betaFetch('/api/v1/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword || undefined }),
      });
      setUser(null);
      setDeletePassword('');
      navigate('landing', '/');
      setNotice('Account deleted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Connecting to Agree2Met Public Beta…</p>
      </div>
    );
  }

  if (backendError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <h1 className="text-lg font-semibold text-slate-900">Service Temporarily Unavailable</h1>
          <p className="text-sm text-slate-600">{backendError}</p>
          <button
            onClick={() => void loadBootstrap()}
            className="w-full rounded-lg bg-slate-900 text-white py-2 text-sm font-medium"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between">
          <button
            onClick={() => navigate(user ? 'app' : 'landing', user ? '/app' : '/')}
            className="font-semibold text-slate-900 flex items-center gap-2"
          >
            <span>Agree2Met</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              Public Beta v1.0
            </span>
          </button>
          <nav className="flex items-center gap-4 text-sm">
            {user ? (
              <>
                <button onClick={() => navigate('app', '/app')} className="text-slate-700 hover:text-slate-900">
                  Vault
                </button>
                <button onClick={() => navigate('settings', '/app/settings')} className="text-slate-700 hover:text-slate-900">
                  Account
                </button>
                <button onClick={() => void handleLogout()} className="text-slate-600 hover:text-slate-900">
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button onClick={() => navigate('login', '/login')} className="text-slate-700 hover:text-slate-900">
                  Sign in
                </button>
                <button
                  onClick={() => navigate('register', '/register')}
                  className="rounded-lg bg-slate-900 text-white px-3 py-1.5 font-medium"
                >
                  Create account
                </button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 px-4 py-3 text-sm">
            {notice}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 text-rose-800 px-4 py-3 text-sm">
            {errorMsg}
          </div>
        )}

        {view === 'landing' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 shadow-sm space-y-6 max-w-2xl mx-auto">
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
              Private Personal Document Workspace
            </h1>
            <p className="text-slate-600 text-sm leading-relaxed">
              Create a real Agree2Met account to store private documents with SHA-256 integrity
              verification and fail-closed malware quarantine. New accounts always start empty —
              zero mock data or demo records.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => navigate('register', '/register')}
                className="rounded-lg bg-slate-900 text-white px-5 py-2.5 text-sm font-medium"
              >
                Create real account
              </button>
              <button
                onClick={() => navigate('login', '/login')}
                className="rounded-lg border border-slate-300 bg-white text-slate-900 px-5 py-2.5 text-sm font-medium"
              >
                Sign in
              </button>
              <a
                href="https://agree-2-met.netlify.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-slate-200 text-slate-600 px-5 py-2.5 text-sm"
              >
                Explore separate synthetic demo
              </a>
            </div>
            <p className="text-xs text-slate-500">
              Note: Agreement execution, signing, reminders, AI assistant, and PDF generation are not part of Public Beta v1.0.
            </p>
          </div>
        )}

        {view === 'login' && (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-xl font-semibold">Sign in</h2>
            <form onSubmit={handleLogin} className="space-y-3">
              <input
                type="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button disabled={busy} className="w-full rounded-lg bg-slate-900 text-white py-2 text-sm font-medium disabled:opacity-50">
                Sign in
              </button>
            </form>
            {regConfig?.googleOAuthEnabled && (
              <a
                href="/api/v1/auth/oauth/google/start"
                className="block w-full text-center rounded-lg border border-slate-300 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Continue with Google
              </a>
            )}
            <div className="flex justify-between text-xs text-slate-600">
              <button onClick={() => navigate('forgot', '/forgot-password')}>Forgot password?</button>
              <button onClick={() => void handleResend()}>Resend verification</button>
            </div>
          </div>
        )}

        {view === 'register' && (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-xl font-semibold">Create account</h2>
            <form onSubmit={handleRegister} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="First name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="Last name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <input
                type="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                minLength={12}
                placeholder="Password (min 12 chars)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button disabled={busy} className="w-full rounded-lg bg-slate-900 text-white py-2 text-sm font-medium disabled:opacity-50">
                Create account
              </button>
            </form>
            {regConfig?.googleOAuthEnabled && (
              <a
                href="/api/v1/auth/oauth/google/start"
                className="block w-full text-center rounded-lg border border-slate-300 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Sign up with Google
              </a>
            )}
          </div>
        )}

        {view === 'verify' && (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-xl font-semibold">Email verification</h2>
            <p className="text-sm text-slate-600">{busy ? 'Verifying token…' : 'Complete verification to access your vault.'}</p>
            <button onClick={() => navigate('login', '/login')} className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm">
              Go to Sign in
            </button>
          </div>
        )}

        {view === 'forgot' && (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-xl font-semibold">Reset password</h2>
            <form onSubmit={handleForgot} className="space-y-3">
              <input
                type="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button disabled={busy} className="w-full rounded-lg bg-slate-900 text-white py-2 text-sm font-medium">
                Send reset link
              </button>
            </form>
          </div>
        )}

        {view === 'reset' && (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-xl font-semibold">Choose a new password</h2>
            <form onSubmit={handleReset} className="space-y-3">
              <input
                type="password"
                required
                minLength={12}
                placeholder="New password (min 12 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button disabled={busy} className="w-full rounded-lg bg-slate-900 text-white py-2 text-sm font-medium">
                Save new password
              </button>
            </form>
          </div>
        )}

        {view === 'app' && user && (
          <div className="space-y-6">
            {!user.isEmailVerified ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-amber-900 space-y-2">
                <h2 className="font-semibold">Verify your email to unlock uploads</h2>
                <p className="text-sm">Check your inbox for the verification link sent to {user.email}.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs text-slate-500">Documents</p>
                    <p className="text-2xl font-semibold">{usage?.documentCount ?? 0}</p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs text-slate-500">Pending scan</p>
                    <p className="text-2xl font-semibold text-amber-700">{usage?.pendingScanCount ?? 0}</p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs text-slate-500">Clean</p>
                    <p className="text-2xl font-semibold text-emerald-700">{usage?.cleanCount ?? 0}</p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs text-slate-500">Storage used</p>
                    <p className="text-lg font-semibold">
                      {formatBytes(usage?.usedBytes ?? 0)} / {formatBytes(usage?.quotaBytes ?? 26214400)}
                    </p>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold">Personal Document Vault</h2>
                      <p className="text-xs text-slate-500">
                        Max {formatBytes(usage?.maxUploadBytes ?? 10485760)} per file. Unscanned files remain quarantined and cannot be downloaded.
                      </p>
                    </div>
                    <label className="cursor-pointer rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium">
                      {busy ? 'Uploading…' : 'Upload document'}
                      <input type="file" className="hidden" disabled={busy} onChange={(e) => void handleUpload(e)} />
                    </label>
                  </div>

                  {documents.length === 0 ? (
                    <div className="border border-dashed border-slate-300 rounded-xl p-10 text-center text-sm text-slate-500">
                      Your personal workspace is empty. Upload your first document above.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                      {documents.map((doc) => (
                        <div key={doc.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <p className="font-medium text-sm text-slate-900 truncate">{doc.sanitizedFilename}</p>
                            <p className="text-xs text-slate-500 font-mono truncate">
                              {formatBytes(doc.fileSizeBytes)} · SHA-256: {doc.sha256.slice(0, 16)}…
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs px-2.5 py-1 rounded-full border ${scanBadgeClass(doc.scanStatus)}`}>
                              {scanLabel(doc.scanStatus)}
                            </span>
                            {doc.scanStatus === 'CLEAN' && (
                              <button
                                onClick={() => void handleDownload(doc.id)}
                                className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium"
                              >
                                Download
                              </button>
                            )}
                            <button
                              onClick={() => void handleDelete(doc.id)}
                              className="rounded-lg border border-rose-200 text-rose-700 px-3 py-1 text-xs"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {view === 'settings' && user && (
          <div className="max-w-2xl space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="text-lg font-semibold">Linked Sign-in Methods</h2>
              <p className="text-sm text-slate-600">Account: {user.email}</p>
              <div className="text-sm space-y-1">
                <p>Local password: {identities?.hasPassword ? 'Configured' : 'Not set'}</p>
                <p>
                  Google:{' '}
                  {identities?.identities.some((i) => i.provider === 'GOOGLE')
                    ? `Linked (${identities.identities.find((i) => i.provider === 'GOOGLE')?.providerEmail})`
                    : 'Not linked'}
                </p>
              </div>
              <div className="flex gap-2">
                {regConfig?.googleOAuthEnabled &&
                  !identities?.identities.some((i) => i.provider === 'GOOGLE') && (
                    <button onClick={() => void handleLinkGoogle()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                      Link Google account
                    </button>
                  )}
                {identities?.identities.some((i) => i.provider === 'GOOGLE') && identities.hasPassword && (
                  <button onClick={() => void handleUnlinkGoogle()} className="rounded-lg border border-rose-200 text-rose-700 px-3 py-1.5 text-sm">
                    Unlink Google
                  </button>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="text-lg font-semibold">{identities?.hasPassword ? 'Change password' : 'Set local password'}</h2>
              <form onSubmit={handleSetPassword} className="space-y-2 max-w-sm">
                {identities?.hasPassword && (
                  <input
                    type="password"
                    required
                    placeholder="Current password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                )}
                <input
                  type="password"
                  required
                  minLength={12}
                  placeholder="New password (min 12 chars)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button disabled={busy} className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm">
                  Save password
                </button>
              </form>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="text-lg font-semibold">Active Sessions</h2>
              {sessions.length === 0 ? (
                <p className="text-sm text-slate-500">No active sessions returned.</p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {sessions.map((s) => (
                    <div key={s.id} className="py-2 flex items-center justify-between text-xs gap-3">
                      <span className="truncate text-slate-600">{s.userAgent || 'Unknown device'} ({s.ipAddress || 'n/a'})</span>
                      <button onClick={() => void handleRevokeSession(s.id)} className="text-rose-700 shrink-0">
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-rose-200 rounded-xl p-6 space-y-3">
              <h2 className="text-lg font-semibold text-rose-800">Delete Account</h2>
              <form onSubmit={handleDeleteAccount} className="space-y-2 max-w-sm">
                {identities?.hasPassword && (
                  <input
                    type="password"
                    required
                    placeholder="Confirm current password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="w-full rounded-lg border border-rose-300 px-3 py-2 text-sm"
                  />
                )}
                <button disabled={busy} className="rounded-lg bg-rose-700 text-white px-4 py-2 text-sm">
                  Permanently delete account
                </button>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
