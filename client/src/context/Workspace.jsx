import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { useRouter, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { seed, load, persist, appendAudit, MOCK_STORAGE_KEY } from '../services/mock';
import { authService } from '../services/authService';
import { isRealMode, isServiceReal } from '../services/serviceMode';
import { clearDemoStorage, clearWizardDraftStorage, createEmptyRealWorkspace } from '../services/sessionHygiene';
import { resetSessionExpiredFlag } from '../services/api';
import {
  readStoredThemePreference,
  applyThemeToDocument,
  persistThemePreference,
} from '../lib/theme';
import { X, CheckCircle2 } from 'lucide-react';

function clearWorkspaceCaches() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('agree2met:clear-workspace-caches'));
  }
}

export function isPublicSigningPathname(pathname) {
  return typeof pathname === 'string' && (pathname === '/sign' || pathname.startsWith('/sign/'));
}

const Context = createContext(null);

export function WorkspaceProvider({ children, skipSessionBootstrap = false }) {
  const realAuth = isServiceReal('auth');
  const fullRealMode = isRealMode();
  const [data, setData] = useState(() => {
    if (fullRealMode) {
      clearDemoStorage();
      return createEmptyRealWorkspace();
    }
    const initial = seed();
    return realAuth ? { ...initial, org: '', orgName: '' } : initial;
  });
  const [ready, setReady] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [authStatus, setAuthStatus] = useState('idle');
  const [loggingOut, setLoggingOut] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [theme, setThemeState] = useState('system');
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiLaunchRequest, setAiLaunchRequest] = useState(null);
  const [pendingAiClause, setPendingAiClause] = useState(null);

  const router = useRouter();
  const query = useQueryClient();
  const navigate = useNavigate();
  const currentData = useRef(data);
  const sessionBootstrapPromiseRef = useRef(null);
  const sessionEpochRef = useRef(0);

  const applySessionToWorkspace = useCallback((session) => {
    setProfile({
      display_name: session.display_name || session.name,
      avatar_url: session.avatar_url || '',
    });
    const orgs =
      Array.isArray(session.organizations) && session.organizations.length > 0
        ? session.organizations
        : null;
    const saved = isRealMode() ? null : load();
    let preferredRealOrg = '';
    if (isRealMode() && typeof localStorage !== 'undefined') {
      try {
        preferredRealOrg = localStorage.getItem('agree2met-active-org') || '';
      } catch {}
    }
    const targetOrgId =
      isServiceReal('auth') && (!saved?.org || saved.org === 'studio' || saved.org === 'northstar')
        ? preferredRealOrg || currentData.current.org || ''
        : saved?.org || currentData.current.org;
    const matchedOrg = orgs ? orgs.find((o) => o.id === targetOrgId) || orgs[0] : null;
    const resolvedRole = matchedOrg?.role || session.role || 'Owner';
    setUser({ ...session, role: resolvedRole });
    setData((d) => {
      const orgMap = orgs ? Object.fromEntries(orgs.map((o) => [o.id, o.name])) : d.organization;
      const activeOrg = orgs ? orgs.find((o) => o.id === (targetOrgId || d.org)) || orgs[0] : null;
      return {
        ...d,
        profile: { name: session.name, email: session.email },
        organization: orgMap,
        demoRole: activeOrg?.role || session.role || 'Owner',
        org: activeOrg?.id || d.org,
        orgName: activeOrg?.name || d.orgName,
      };
    });
  }, []);

  useEffect(() => {
    try {
      setThemeState(readStoredThemePreference());
      if (isRealMode()) {
        clearDemoStorage();
        setData(createEmptyRealWorkspace());
      } else {
        const loaded = load();
        if (isServiceReal('auth') && (!loaded.org || loaded.org === 'studio' || loaded.org === 'northstar')) {
          loaded.org = '';
        }
        setData(loaded);
        if (loaded.profile && !isServiceReal('auth')) {
          setUser({
            id: 'usr-demo-01',
            name: loaded.profile.name || 'Alex Morgan',
            email: loaded.profile.email || 'alex@agree2met.com',
            role: loaded.demoRole || 'Owner',
          });
          setProfile({
            display_name: loaded.profile.name || 'Alex Morgan',
            avatar_url: '',
          });
        }
      }
    } catch (e) {
      setError(e.message);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (skipSessionBootstrap || sessionChecked) return undefined;
    let active = true;
    const epoch = sessionEpochRef.current;
    setAuthStatus('checking');
    if (!sessionBootstrapPromiseRef.current) {
      // Resolve session cookie (real mode) or mock session (demo mode); missing/expired cookie => logged out
      sessionBootstrapPromiseRef.current = authService.getSession().catch(() => null);
    }
    sessionBootstrapPromiseRef.current
      .then((session) => {
        if (!active || epoch !== sessionEpochRef.current) return;
        if (session) {
          applySessionToWorkspace(session);
          setAuthStatus('authenticated');
        } else if (isRealMode() || isServiceReal('auth')) {
          setUser(null);
          setProfile(null);
          setAuthStatus('anonymous');
        } else {
          setAuthStatus('anonymous');
        }
      })
      .finally(() => {
        if (active && epoch === sessionEpochRef.current) {
          setSessionChecked(true);
        }
      });

    return () => {
      active = false;
    };
  }, [skipSessionBootstrap, sessionChecked, applySessionToWorkspace]);

  useEffect(() => {
    if (ready && !error && !isRealMode()) {
      try {
        persist(data);
      } catch {
        setError('Your browser storage is full or unavailable. Export your demo data, then reset it.');
      }
    }
  }, [data, ready, error]);

  useEffect(() => {
    if (!ready) return;
    const apply = () => {
      applyThemeToDocument(theme);
    };
    apply();
    persistThemePreference(theme);
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const m = window.matchMedia('(prefers-color-scheme: dark)');
    m.addEventListener('change', apply);
    return () => m.removeEventListener('change', apply);
  }, [theme, ready]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onSessionExpired = () => {
      sessionEpochRef.current += 1;
      sessionBootstrapPromiseRef.current = null;
      setSessionExpired(true);
      setAuthStatus('expired');
      setSessionChecked(true);
      setUser(null);
      setProfile(null);
      query.clear();
      clearWorkspaceCaches();
    };
    window.addEventListener('agree2met:session-expired', onSessionExpired);
    return () => window.removeEventListener('agree2met:session-expired', onSessionExpired);
  }, [query]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  currentData.current = data;

  const update = useCallback((fn) => {
    const next = fn(currentData.current);
    currentData.current = next;
    setData(next);
  }, []);

  async function editAgreement(id, changes, action = 'Agreement updated') {
    const a = currentData.current.agreements?.find((x) => x.id === id);
    if (!a) return;
    if (changes.status && changes.status !== a.status) {
      const { transition } = await import('../domain/lifecycle');
      transition(a.status, changes.status);
    }
    const event = await appendAudit(a, action);
    update((d) => ({
      ...d,
      agreements: (d.agreements || []).map((x) =>
        x.id === id ? { ...x, ...changes, audit: [...(x.audit || []), event] } : x
      ),
    }));
    setToast(action);
  }

  async function login(email, password) {
    sessionEpochRef.current += 1;
    sessionBootstrapPromiseRef.current = null;
    setLoggingOut(false);
    setSessionExpired(false);
    setAuthStatus('checking');
    resetSessionExpiredFlag();
    const res = await authService.login(email, password);
    const session = await authService.getSession().catch(() => null);
    const activeUser = session || res.user;
    applySessionToWorkspace(activeUser);
    setAuthStatus('authenticated');
    setSessionChecked(true);
    setToast('Signed in successfully');
    return activeUser;
  }

  async function refreshSession() {
    const session = await authService.getSession().catch(() => null);
    if (session) {
      applySessionToWorkspace(session);
    }
    return session;
  }

  async function switchOrg(newOrgId) {
    if (isRealMode() && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('agree2met-active-org', newOrgId);
      } catch {}
    }
    const matchedOrg = user?.organizations?.find((o) => o.id === newOrgId);
    update((d) => ({
      ...d,
      org: newOrgId,
      orgName: matchedOrg?.name || d.organization?.[newOrgId] || d.orgName,
      demoRole: matchedOrg?.role || d.demoRole,
    }));
    if (user && matchedOrg?.role) {
      setUser((u) => (u ? { ...u, role: matchedOrg.role } : u));
    }
    clearWorkspaceCaches();
    query.removeQueries({ predicate: (q) => q.queryKey[0] === 'shell' });
    await query.invalidateQueries();
  }

  async function logout() {
    sessionEpochRef.current += 1;
    sessionBootstrapPromiseRef.current = null;
    setLoggingOut(true);
    setAuthStatus('logging-out');
    setSessionExpired(false);
    resetSessionExpiredFlag();
    await query.cancelQueries();
    query.clear();
    clearWorkspaceCaches();
    await authService.logout();
    if (isRealMode()) {
      clearDemoStorage();
      clearWizardDraftStorage();
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.removeItem('agree2met-active-org');
        } catch {}
      }
      setData(createEmptyRealWorkspace());
    }
    setUser(null);
    setProfile(null);
    setAuthStatus('anonymous');
    setSessionChecked(true);
    await navigate({ to: '/', replace: true });
    setLoggingOut(false);
  }

  function openAiDrawer(launchOpts = null) {
    setAiLaunchRequest(launchOpts ? { ...launchOpts, ts: Date.now() } : { ts: Date.now() });
    setAiDrawerOpen(true);
  }

  function clearAiLaunchRequest() {
    setAiLaunchRequest(null);
  }

  function clearPendingAiClause() {
    setPendingAiClause(null);
  }

  function switchRole(newRole) {
    update((d) => ({
      ...d,
      demoRole: newRole,
    }));
    if (user) {
      setUser({ ...user, role: newRole });
    }
    setToast(`Role switched to ${newRole}`);
  }

  function reset() {
    try {
      localStorage.removeItem(MOCK_STORAGE_KEY);
    } catch {}
    setError('');
    const fresh = seed();
    setData(fresh);
    setUser({
      id: 'usr-demo-01',
      name: fresh.profile.name,
      email: fresh.profile.email,
      role: fresh.demoRole,
    });
    setProfile({ display_name: fresh.profile.name, avatar_url: '' });
    setToast('Demo data reset');
  }

  return (
    <Context.Provider
      value={{
        data,
        update,
        ready,
        sessionChecked,
        authStatus,
        loggingOut,
        sessionExpired,
        error,
        toast: setToast,
        theme,
        setTheme: setThemeState,
        user,
        profile,
        setProfile,
        login,
        logout,
        refreshSession,
        switchOrg,
        switchRole,
        editAgreement,
        reset,
        aiDrawerOpen,
        setAiDrawerOpen,
        aiLaunchRequest,
        openAiDrawer,
        clearAiLaunchRequest,
        pendingAiClause,
        setPendingAiClause,
        clearPendingAiClause,
      }}
    >
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="fixed bottom-4 right-4 z-[var(--z-toast)] flex max-w-[min(420px,calc(100vw-32px))] items-center gap-2.5 rounded-lg border border-[var(--toast-border)] bg-[var(--toast-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--toast-fg)] shadow-[var(--shadow-lg)] max-sm:bottom-3 max-sm:left-3 max-sm:right-3 max-sm:max-w-none"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
          <span className="flex-1 leading-snug">{toast}</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setToast('')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--toast-fg)]/80 hover:bg-white/10 hover:text-[var(--toast-fg)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </Context.Provider>
  );
}

export const useWorkspace = () => useContext(Context);
