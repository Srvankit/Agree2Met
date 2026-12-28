import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button } from '@/components/ui/button';
import {
  applyThemeToDocument,
  persistThemePreference,
  readStoredThemePreference,
  type ThemePreference,
} from '@/lib/theme';
import {
  betaFetch,
  BetaApiError,
  type BetaUser,
  type LinkedIdentities,
  type RegistrationConfig,
  type SessionItem,
  type VaultDocument,
  type VaultUsage,
} from './betaApi';
import { getInitialView, type BetaView } from './utils';
import { BetaAuthShell } from './components/BetaAuthShell';
import { BetaAuthViews, BetaStatusBanner } from './components/BetaAuthViews';
import { BetaWorkspaceShell } from './components/BetaWorkspaceShell';
import { BetaDashboardView } from './components/BetaDashboardView';
import { BetaVaultView } from './components/BetaVaultView';
import { BetaSettingsView } from './components/BetaSettingsView';

export function BetaApp() {
  const [view, setView] = useState<BetaView>(getInitialView);
  const [theme, setTheme] = useState<ThemePreference>(() => readStoredThemePreference());
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [regConfig, setRegConfig] = useState<RegistrationConfig | null>(null);
  const [user, setUser] = useState<BetaUser | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Forms
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Vault state (strictly real backend responses — empty by default)
  const [vaultLoading, setVaultLoading] = useState(false);
  const [usage, setUsage] = useState<VaultUsage | null>(null);
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [identities, setIdentities] = useState<LinkedIdentities | null>(null);

  // Apply theme preference to document root + listen to OS changes in system mode
  useEffect(() => {
    applyThemeToDocument(theme);
    persistThemePreference(theme);
    if (theme !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeToDocument('system');
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [theme]);

  const navigate = useCallback((next: BetaView, path: string) => {
    window.history.pushState({}, '', path);
    setView(next);
    setErrorMsg(null);
    setNotice(null);
  }, []);

  useEffect(() => {
    const onPopState = () => setView(getInitialView());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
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
        const p = window.location.pathname;
        if (p === '/' || p === '/login' || p === '/register') {
          window.history.replaceState({}, '', '/app');
          setView('app');
        }
      } catch (err) {
        if (err instanceof BetaApiError && err.status === 401) {
          setUser(null);
          if (window.location.pathname.startsWith('/app')) {
            window.history.replaceState({}, '', '/login');
            setView('login');
          }
        } else {
          throw err;
        }
      }
    } catch {
      setBackendError(
        'Unable to reach the Agree2Met server right now. No fallback or mock data is used.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadVault = useCallback(async () => {
    if (!user || !user.isEmailVerified) return;
    setVaultLoading(true);
    try {
      const [u, d] = await Promise.all([
        betaFetch<VaultUsage>('/api/v1/vault/usage'),
        betaFetch<{ documents: VaultDocument[] }>('/api/v1/vault/documents'),
      ]);
      setUsage(u);
      setDocuments(d.documents);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load workspace documents.');
    } finally {
      setVaultLoading(false);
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
      setNotice(
        'An account already exists with this email. Sign in with your password first, then link Google from Settings.',
      );
    } else if (reason === 'oauth_failed') {
      setErrorMsg('Google sign-in could not be completed. Please try again.');
    } else if (reason === 'enrollment_closed') {
      setNotice('Beta enrollment is currently paused or full.');
    } else if (google === 'linked') {
      setNotice('Google account linked successfully.');
    }
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (!user) return;
    if (view === 'app' || view === 'vault') {
      void loadVault();
    } else if (view === 'settings') {
      void loadSettingsData();
    }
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
      setPassword('');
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
    const targetEmail = (email || user?.email || '').trim();
    if (!targetEmail) {
      setErrorMsg('Enter your email address first to resend verification.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await betaFetch<{ message: string }>('/api/v1/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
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
    setSessions([]);
    setIdentities(null);
    navigate('login', '/login');
  }

  async function handleUploadFile(file: File) {
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append('file', file);
      await betaFetch('/api/v1/vault/documents', { method: 'POST', body: form });
      setNotice(
        'Uploaded to quarantine. The file remains blocked from download until ClamAV scanning clears it.',
      );
      await loadVault();
      if (view === 'app') {
        // Stay on dashboard so user immediately sees updated real counts
      }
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
      setNotice('Document removed from your vault.');
      await loadVault();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkGoogle() {
    setErrorMsg(null);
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
    setErrorMsg(null);
    try {
      await betaFetch('/api/v1/auth/oauth/google/link', { method: 'DELETE' });
      setNotice('Google account unlinked.');
      await loadSettingsData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not unlink Google account.');
    }
  }

  async function handleSetPassword(currentPw: string, nextPw: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      await betaFetch('/api/v1/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword: currentPw || undefined, newPassword: nextPw }),
      });
      setNotice('Password saved.');
      await loadSettingsData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeSession(sessionId: string) {
    setErrorMsg(null);
    try {
      await betaFetch(`/api/v1/auth/sessions/${sessionId}`, { method: 'DELETE' });
      setNotice('Session revoked.');
      await loadSettingsData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revoke session.');
    }
  }

  async function handleDeleteAccount(confirmPassword: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      await betaFetch('/api/v1/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: confirmPassword || undefined }),
      });
      setUser(null);
      setDocuments([]);
      setUsage(null);
      setSessions([]);
      setIdentities(null);
      window.history.pushState({}, '', '/');
      setView('landing');
      setNotice('Your account and uploaded documents have been permanently deleted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-foreground">
        <BrandLogo variant="horizontal" size="md" alt="Agree2Met" />
        <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" aria-hidden="true" />
          Connecting to Agree2Met…
        </div>
      </div>
    );
  }

  if (backendError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-12">
        <div className="w-full max-w-md space-y-5 rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-sm)]">
          <div className="flex justify-center">
            <BrandLogo variant="horizontal" size="md" alt="Agree2Met" />
          </div>
          <div className="space-y-2">
            <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">
              Service temporarily unavailable
            </h1>
            <p className="text-[13px] leading-relaxed text-muted-foreground">{backendError}</p>
          </div>
          <Button type="button" className="w-full" onClick={() => void loadBootstrap()}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry connection
          </Button>
        </div>
      </div>
    );
  }

  const isWorkspaceView = Boolean(user) && (view === 'app' || view === 'vault' || view === 'settings');

  if (!isWorkspaceView) {
    return (
      <BetaAuthShell
        theme={theme}
        onSelectTheme={setTheme}
        onHomeClick={() => navigate(user ? 'app' : 'landing', user ? '/app' : '/')}
      >
        <BetaAuthViews
          view={view}
          regConfig={regConfig}
          busy={busy}
          notice={notice}
          errorMsg={errorMsg}
          email={email}
          setEmail={setEmail}
          password={password}
          setPassword={setPassword}
          firstName={firstName}
          setFirstName={setFirstName}
          lastName={lastName}
          setLastName={setLastName}
          newPassword={newPassword}
          setNewPassword={setNewPassword}
          onNavigate={navigate}
          onLogin={(e) => void handleLogin(e)}
          onRegister={(e) => void handleRegister(e)}
          onResend={() => void handleResend()}
          onForgot={(e) => void handleForgot(e)}
          onReset={(e) => void handleReset(e)}
        />
      </BetaAuthShell>
    );
  }

  return (
    <BetaWorkspaceShell
      view={view}
      user={user!}
      documentCount={usage?.documentCount ?? (user?.isEmailVerified ? 0 : null)}
      theme={theme}
      onSelectTheme={setTheme}
      onNavigate={navigate}
      onLogout={() => void handleLogout()}
      onQuickUpload={(file) => void handleUploadFile(file)}
      uploadBusy={busy}
    >
      <div className="space-y-5">
        <BetaStatusBanner notice={notice} errorMsg={errorMsg} />

        {view === 'app' && (
          <BetaDashboardView
            user={user!}
            usage={usage}
            documents={documents}
            loading={vaultLoading}
            busy={busy}
            onRefresh={() => void loadVault()}
            onResendVerification={() => void handleResend()}
            onUpload={(file) => void handleUploadFile(file)}
            onDownload={(docId) => void handleDownload(docId)}
            onNavigate={navigate}
          />
        )}

        {view === 'vault' && (
          <BetaVaultView
            user={user!}
            usage={usage}
            documents={documents}
            loading={vaultLoading}
            busy={busy}
            onRefresh={() => void loadVault()}
            onUpload={(file) => void handleUploadFile(file)}
            onDownload={(docId) => void handleDownload(docId)}
            onDelete={handleDelete}
          />
        )}

        {view === 'settings' && (
          <BetaSettingsView
            user={user!}
            regConfig={regConfig}
            identities={identities}
            sessions={sessions}
            theme={theme}
            busy={busy}
            onSelectTheme={setTheme}
            onLinkGoogle={() => void handleLinkGoogle()}
            onUnlinkGoogle={() => void handleUnlinkGoogle()}
            onSetPassword={handleSetPassword}
            onRevokeSession={(id) => void handleRevokeSession(id)}
            onDeleteAccount={handleDeleteAccount}
          />
        )}
      </div>
    </BetaWorkspaceShell>
  );
}
