import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { Link, useRouterState, useNavigate } from '@tanstack/react-router';
import {
  LayoutDashboard,
  Files,
  FileText,
  Layers3,
  CalendarDays,
  Bell,
  ChartNoAxesCombined,
  Users,
  Settings,
  Sparkles,
  PanelLeft,
  Search,
  Plus,
  ChevronRight,
  Sun,
  Moon,
  HelpCircle,
  Building2,
  Check,
  LogOut,
  ArrowUpRight,
} from 'lucide-react';
import { useWorkspace } from '../../context/Workspace';
import { Button, IconButton, Modal, Input, Avatar, Menu, EmptyState } from './ui';
import { notificationsService } from '../../services/notificationsService';
import { aiService } from '../../services/aiService';
import { isRealMode } from '../../services/serviceMode';
import { canWrite } from '../../domain/lifecycle';
import { Logo } from './Logo';
import s from './Shell.module.css';

export { Logo };

const LazyAI = lazy(() => import('../../pages/AI').then((m) => ({ default: m.AI })));

export const navItems = [
  ['Dashboard', 'dashboard', LayoutDashboard],
  ['Agreements', 'agreements', Files],
  ['Documents', 'documents', FileText],
  ['Templates', 'templates', Layers3],
  ['Deadlines', 'deadlines', CalendarDays],
  ['Notifications', 'notifications', Bell],
  ['Analytics', 'analytics', ChartNoAxesCombined],
  ['Team', 'team', Users],
  ['AI Assistant', 'ai', Sparkles],
  ['Settings', 'settings', Settings],
];

export function AppLink({ page, children, ...props }) {
  return page === 'dashboard' ? (
    <Link to="/app" {...props}>
      {children}
    </Link>
  ) : (
    <Link to="/app/$page" params={{ page }} {...props}>
      {children}
    </Link>
  );
}

export function AgreementLink({ id, children, ...props }) {
  return (
    <Link to="/app/agreements/$id" params={{ id }} {...props}>
      {children}
    </Link>
  );
}

export function Shell({ children }) {
  const { data, update, theme, setTheme, user, profile, logout, switchOrg, aiDrawerOpen, setAiDrawerOpen } = useWorkspace();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const navigate = useNavigate();
  const active = path === '/app' || path === '/app/' ? 'dashboard' : (path.split('/')[2] ?? 'dashboard');

  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [command, setCommand] = useState(false);
  const [search, setSearch] = useState('');
  const [localAi, setLocalAi] = useState(false);
  const ai = typeof aiDrawerOpen === 'boolean' ? aiDrawerOpen : localAi;
  const setAi = setAiDrawerOpen || setLocalAi;
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const isRealSession = Boolean(user && user.id !== 'usr-demo-01' && notificationsService.isReal());
  const orgKey = data.org || 'default';

  const [realUnread, setRealUnread] = useState(0);
  const [realItems, setRealItems] = useState([]);
  const [loadingBell, setLoadingBell] = useState(false);

  const realMode = isRealMode();
  const demoUnread = realMode ? 0 : (data.notifications || []).filter((n) => !n.read).length;
  const unread = isRealSession ? realUnread : demoUnread;
  const name = realMode
    ? (profile?.display_name || user?.name || user?.email || '')
    : (profile?.display_name || user?.user_metadata?.display_name || data.profile?.name || 'Alex Morgan');

  const pollUnread = useCallback(async () => {
    if (!isRealSession) return;
    if (typeof document !== 'undefined') {
      if (document.visibilityState === 'hidden') return;
      if (typeof document.hasFocus === 'function' && !document.hasFocus()) return;
    }
    try {
      const res = await notificationsService.pollUnreadCount(orgKey);
      setRealUnread(res.unreadCount);
    } catch {
      // Keep last known count cleanly on transient network errors
    }
  }, [isRealSession, orgKey]);

  const loadBellPreview = useCallback(async () => {
    if (!isRealSession) return;
    setLoadingBell(true);
    try {
      const res = await notificationsService.list({ limit: 8 }, data.org);
      setRealItems(res.items || []);
      setRealUnread(res.unreadCount ?? 0);
    } catch {
      setRealItems([]);
    } finally {
      setLoadingBell(false);
    }
  }, [isRealSession, data.org]);

  // Clear notification state cleanly and re-poll whenever active organization changes
  useEffect(() => {
    setRealUnread(0);
    setRealItems([]);
    if (!isRealSession) return;
    notificationsService.clearCache();
    aiService.clearCache();
    pollUnread();
  }, [orgKey, isRealSession, pollUnread]);

  // 45s visibility + focus-aware ETag polling
  useEffect(() => {
    if (!isRealSession) return;

    const timer = window.setInterval(() => {
      pollUnread();
    }, 45_000);

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && (!document.hasFocus || document.hasFocus())) {
        pollUnread();
      }
    };

    const onNotificationsMutated = () => {
      notificationsService.clearCache(orgKey);
      pollUnread();
      if (notificationsOpen) {
        loadBellPreview();
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('agree2met:notifications-changed', onNotificationsMutated);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('agree2met:notifications-changed', onNotificationsMutated);
    };
  }, [isRealSession, orgKey, notificationsOpen, pollUnread, loadBellPreview]);

  useEffect(() => {
    if (notificationsOpen && isRealSession) {
      loadBellPreview();
    }
  }, [notificationsOpen, isRealSession, loadBellPreview]);

  useEffect(() => {
    const listener = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommand((v) => !v);
      }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const [isOffline, setIsOffline] = useState(false);
  useEffect(() => {
    setIsOffline(typeof navigator !== 'undefined' && navigator.onLine === false);
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  useEffect(() => setMobile(false), [path]);

  const handleMarkItemRead = async (item) => {
    if (!isRealSession) {
      update((d) => ({
        ...d,
        notifications: d.notifications.map((x) => (x.id === item.id ? { ...x, read: true } : x)),
      }));
      return;
    }
    try {
      await notificationsService.markRead(item.id, data.org);
      setRealItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)));
      setRealUnread((c) => Math.max(0, c - 1));
      window.dispatchEvent(new Event('agree2met:notifications-changed'));
    } catch {
      // ignore transient error
    }
  };

  return (
    <div className={`${s.shell} ${collapsed ? s.mini : ''} ${mobile ? s.mobileOpen : ''}`}>
      <button className={s.overlay} aria-label="Close navigation" onClick={() => setMobile(false)} />
      <aside className={s.sidebar}>
        <Link to="/app" className={s.brand}>
          <Logo />
          <span>
            Agree<em>2</em>Met<span style={{ fontSize: 9, verticalAlign: 'top' }}>®</span>
          </span>
        </Link>
        <div className={s.workspace}>
          <div className={s.workspaceIcon}>
            <Building2 size={17} />
          </div>
          <div>
            <select
              aria-label="Workspace"
              value={data.org}
              onChange={(e) => {
                if (typeof switchOrg === 'function') {
                  switchOrg(e.target.value);
                } else {
                  update((d) => ({ ...d, org: e.target.value }));
                }
              }}
            >
              {Object.entries(data.organization).map(([key, orgLabel]) => (
                <option key={key} value={key}>
                  {orgLabel}
                </option>
              ))}
            </select>
            <small>Pro workspace</small>
          </div>
        </div>
        <nav className={s.navigation}>
          <div className={s.groupLabel}>Workspace</div>
          {navItems.slice(0, 6).map(([label, page, Icon]) => (
            <AppLink
              key={page}
              page={page}
              title={label}
              className={`${s.navLink} ${active === page ? s.navActive : ''}`}
            >
              <Icon />
              <span>{label}</span>
              {page === 'agreements' && (
                <b>{data.agreements.filter((a) => a.org === data.org && !a.archived).length}</b>
              )}
              {page === 'notifications' && unread > 0 && <b>{unread}</b>}
            </AppLink>
          ))}
          <Link
            to="/app/$page"
            params={{ page: 'archive' }}
            className={`${s.navLink} ${active === 'archive' ? s.navActive : ''}`}
            title="Archive"
          >
            <Files />
            <span>Archive</span>
          </Link>
          <div className={s.navSeparator} />
          <div className={s.groupLabel}>Organization</div>
          {navItems.slice(6).map(([label, page, Icon]) => (
            <AppLink
              key={page}
              page={page}
              title={label}
              className={`${s.navLink} ${active === page ? s.navActive : ''}`}
            >
              <Icon />
              <span>{label}</span>
              {page === 'ai' && <b>NEW</b>}
            </AppLink>
          ))}
        </nav>
        <div className={s.sidebarBottom}>
          <Link to="/" className={s.help}>
            <HelpCircle />
            Help & getting started
            <ArrowUpRight size={12} />
          </Link>
          <div className={s.user}>
            <span className={s.topbarAvatar}>
              <Avatar name={name} />
            </span>
            <div>
              <strong>{name || 'Workspace User'}</strong>
              <small>{realMode ? (user?.email ?? '') : (user?.email ?? 'alex@agree2met.com')}</small>
            </div>
            <Menu>
              {user ? (
                <Button icon={LogOut} variant="ghost" onClick={logout}>
                  Sign out
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => navigate({ to: '/login' })}>
                  Sign in / Register
                </Button>
              )}
              <Button variant="ghost" onClick={() => navigate({ to: '/app/$page', params: { page: 'settings' } })}>
                My settings
              </Button>
            </Menu>
          </div>
        </div>
      </aside>
      <div className={s.content}>
        <header className={s.topbar}>
          <div className={s.topbarLeft}>
            <IconButton
              icon={PanelLeft}
              label="Toggle sidebar"
              aria-expanded={mobile}
              onClick={() => {
                if (matchMedia('(max-width:900px)').matches) setMobile((v) => !v);
                else setCollapsed((v) => !v);
              }}
            />
            <div className={s.breadcrumb}>
              <span>Workspace</span>
              <ChevronRight />
              <strong>
                {navItems.find((n) => n[1] === active)?.[0] ??
                  (active === 'new' ? 'New agreement' : active === 'archive' ? 'Archive' : 'Agreements')}
              </strong>
            </div>
          </div>
          <div className={s.topbarRight}>
            <Button
              variant="ghost"
              className={s.searchButton}
              onClick={() => setCommand(true)}
            >
              <Search />
              <span>Search anything…</span>
              <kbd aria-hidden="true">⌘ K</kbd>
            </Button>
            <Button
              variant="primary"
              icon={Plus}
              aria-label="New Agreement"
              disabled={!canWrite(user?.role || data.demoRole)}
              title={!canWrite(user?.role || data.demoRole) ? 'Viewers have read-only workspace access' : 'Create a new agreement'}
              onClick={() => navigate({ to: '/app/new' })}
            >
              New<span className={s.hideMobile}> Agreement</span>
            </Button>
            <div className={s.topDivider} />
            <IconButton icon={Sparkles} label="Open AI assistant" onClick={() => setAi(true)} />
            <div className={s.notificationButton}>
              <IconButton
                icon={Bell}
                label="Open notifications"
                onClick={() => setNotificationsOpen(true)}
              />
              {unread > 0 && <span className={s.unreadDot} />}
              <span
                aria-live="polite"
                aria-atomic="true"
                style={{
                  position: 'absolute',
                  width: 1,
                  height: 1,
                  overflow: 'hidden',
                  clip: 'rect(0 0 0 0)',
                  whiteSpace: 'nowrap',
                }}
              >
                {unread > 0 ? `${unread} unread notifications` : 'No unread notifications'}
              </span>
            </div>
            <IconButton
              icon={theme === 'dark' ? Sun : Moon}
              label="Toggle theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            />
            <span className={s.topbarAvatar}>
              <Avatar name={name} />
            </span>
          </div>
        </header>
        {!realMode && (
          <div className={s.demoBanner}>
            <span />
            {isRealSession
              ? 'Live workspace · Connected to Agree2Met API.'
              : (
                <>
                  Demo mode · Agreements and AI are simulated. <Link to="/login">Real accounts available</Link>
                </>
              )}
          </div>
        )}
        {isOffline && (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: '8px 20px',
              background: 'var(--warning-bg)',
              color: 'var(--warning)',
              borderBottom: '1px solid var(--warning)',
              fontSize: 12,
              fontWeight: 550,
              textAlign: 'center',
            }}
          >
            You are currently offline — changes cannot be saved until your connection returns.
          </div>
        )}
        {children}
      </div>

      <Modal open={command} onClose={() => setCommand(false)} title="Search workspace">
        <Input
          autoFocus
          aria-label="Search agreements and pages"
          placeholder="Search agreements and pages…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {navItems
          .filter((n) => n[0].toLowerCase().includes(search.toLowerCase()))
          .map(([label, page, Icon]) => (
            <AppLink key={page} page={page} className={s.commandItem} onClick={() => setCommand(false)}>
              <Icon />
              <strong>{label}</strong>
            </AppLink>
          ))}
        {data.agreements
          .filter((a) => a.org === data.org && a.title.toLowerCase().includes(search.toLowerCase()))
          .slice(0, 5)
          .map((a) => (
            <AgreementLink key={a.id} id={a.id} className={s.commandItem} onClick={() => setCommand(false)}>
              <FileText />
              <div>
                <strong>{a.title}</strong>
                <small>
                  {a.id} · {a.client}
                </small>
              </div>
            </AgreementLink>
          ))}
      </Modal>

      <Modal drawer open={ai} onClose={() => setAi(false)} title="Agree2Met AI">
        {ai && (
          <Suspense fallback={<p className={s.muted}>Loading AI Assistant…</p>}>
            <LazyAI compact onCloseDrawer={() => setAi(false)} />
          </Suspense>
        )}
      </Modal>

      <Modal open={notificationsOpen} onClose={() => setNotificationsOpen(false)} title="Notifications">
        {isRealSession ? (
          loadingBell ? (
            <p className={s.muted}>Loading notifications…</p>
          ) : realItems.length > 0 ? (
            realItems.map((n) => (
              <div className={s.commandItem} key={n.id}>
                <Bell size={18} />
                <div style={{ flex: 1 }}>
                  {n.linkPath ? (
                    <a
                      href={n.linkPath}
                      onClick={(e) => {
                        e.preventDefault();
                        setNotificationsOpen(false);
                        navigate({ to: n.linkPath });
                      }}
                    >
                      <strong>{n.title}</strong>
                    </a>
                  ) : (
                    <strong>{n.title}</strong>
                  )}
                  <small>{n.body}</small>
                </div>
                {!n.isRead && (
                  <IconButton icon={Check} label="Mark read" onClick={() => handleMarkItemRead(n)} />
                )}
              </div>
            ))
          ) : (
            <EmptyState title="All caught up" text="No notifications for this organization." />
          )
        ) : (
          data.notifications.map((n) => (
            <div className={s.commandItem} key={n.id}>
              <Bell size={18} />
              <div>
                <strong>{n.title}</strong>
                <small>{n.text}</small>
              </div>
              {!n.read && (
                <IconButton icon={Check} label="Mark read" onClick={() => handleMarkItemRead(n)} />
              )}
            </div>
          ))
        )}
        <AppLink page="notifications" onClick={() => setNotificationsOpen(false)}>
          View all notifications →
        </AppLink>
      </Modal>
    </div>
  );
}
