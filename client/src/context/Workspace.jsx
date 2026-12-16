import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { useRouter, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { seed, load, persist, appendAudit, MOCK_STORAGE_KEY } from '../services/mock';
import { authService } from '../services/authService';
import { isRealMode, isServiceReal } from '../services/serviceMode';
import { clearDemoStorage, clearWizardDraftStorage, createEmptyRealWorkspace } from '../services/sessionHygiene';
import { resetSessionExpiredFlag } from '../services/api';
import { transition } from '../domain/lifecycle';
import { aiService } from '../services/aiService';
import { notificationsService } from '../services/notificationsService';
import { uiStyles, IconButton } from '../components/demo/ui';
import { X, CheckCircle2 } from 'lucide-react';

const Context = createContext(null);

export function WorkspaceProvider({ children }) {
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
    let active = true;
    try {
      setThemeState(localStorage.getItem('agree2met-theme') ?? 'system');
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

    // Resolve session cookie (real mode) or mock session (demo mode); missing/expired cookie => logged out
    authService
      .getSession()
      .then((session) => {
        if (!active) return;
        if (session) {
          applySessionToWorkspace(session);
        } else if (isRealMode() || isServiceReal('auth')) {
          setUser(null);
          setProfile(null);
        }
      })
      .catch(() => {
        if (!active) return;
        if (isRealMode() || isServiceReal('auth')) {
          setUser(null);
          setProfile(null);
        }
      })
      .finally(() => {
        if (active) setSessionChecked(true);
      });

    return () => {
      active = false;
    };
  }, [applySessionToWorkspace]);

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
      document.documentElement.dataset.theme =
        theme === 'system'
          ? matchMedia('(prefers-color-scheme:dark)').matches
            ? 'dark'
            : 'light'
          : theme;
    };
    apply();
    try {
      localStorage.setItem('agree2met-theme', theme);
    } catch {}
    const m = matchMedia('(prefers-color-scheme:dark)');
    m.addEventListener('change', apply);
    return () => m.removeEventListener('change', apply);
  }, [theme, ready]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onSessionExpired = () => {
      setSessionExpired(true);
      setUser(null);
      setProfile(null);
      query.clear();
      aiService.clearCache();
      notificationsService.clearCache();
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
    if (changes.status && changes.status !== a.status) transition(a.status, changes.status);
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
    setLoggingOut(false);
    setSessionExpired(false);
    resetSessionExpiredFlag();
    const res = await authService.login(email, password);
    const session = await authService.getSession().catch(() => null);
    const activeUser = session || res.user;
    applySessionToWorkspace(activeUser);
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
    aiService.clearCache();
    notificationsService.clearCache();
    await query.invalidateQueries();
  }

  async function logout() {
    setLoggingOut(true);
    setSessionExpired(false);
    resetSessionExpiredFlag();
    await query.cancelQueries();
    query.clear();
    aiService.clearCache();
    notificationsService.clearCache();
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
        <div role="status" aria-live="polite" aria-atomic="true" className={uiStyles.toast}>
          <CheckCircle2 size={18} />
          {toast}
          <IconButton icon={X} label="Dismiss" onClick={() => setToast('')} />
        </div>
      )}
    </Context.Provider>
  );
}

export const useWorkspace = () => useContext(Context);
