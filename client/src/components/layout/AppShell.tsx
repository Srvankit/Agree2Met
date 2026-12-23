import { useState, useEffect, useCallback, lazy, Suspense, type ReactNode, type ComponentType } from 'react';
import { Link, useRouterState, useNavigate } from '@tanstack/react-router';
import { PanelLeft, Search, Plus, Sparkles, Sun, Moon, WifiOff } from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { Breadcrumbs } from '@/components/shared/Breadcrumbs';
import { Logo } from '@/components/brand/Logo';
import { notificationsService } from '@/services/notificationsService';
import { aiService } from '@/services/aiService';
import { isRealMode } from '@/services/serviceMode';
import { canWrite } from '@/domain/lifecycle';
import { getNextToggledTheme, resolveTheme, type ThemePreference } from '@/lib/theme';
import { useSidebarAgreementsCount, useOrgAiEnabled } from '@/hooks/useShellData';
import { cn } from '@/lib/utils';
import { ALL_NAV_ITEMS, getActiveNavKey, getPageBreadcrumbLabel } from './navConfig';
import { SidebarContent } from './Sidebar';
import { CommandPalette } from './CommandPalette';
import { NotificationMenu, type NotificationPreviewItem } from './NotificationMenu';
import type { WorkspaceOption } from './WorkspaceSelector';

export { Logo };

// eslint-disable-next-line react-refresh/only-export-components
export const navItems = ALL_NAV_ITEMS.map((item) => [item.label, item.key, item.icon] as const);

export function AppLink({ page, children, ...props }: { page: string; children: ReactNode; [k: string]: any }) {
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

export function AgreementLink({ id, children, ...props }: { id: string; children: ReactNode; [k: string]: any }) {
  return (
    <Link to="/app/agreements/$id" params={{ id }} {...props}>
      {children}
    </Link>
  );
}

const LazyAI = lazy(() =>
  import('@/pages/AI').then((m) => ({
    default: m.AI as unknown as ComponentType<{ compact?: boolean; onCloseDrawer?: () => void }>,
  })),
);

export function AppShell({ children }: { children: ReactNode }) {
  const ws = useWorkspace() as any;
  const {
    data,
    update,
    theme,
    setTheme,
    user,
    profile,
    logout,
    switchOrg,
    aiDrawerOpen,
    setAiDrawerOpen,
  } = ws;

  const routerState = useRouterState({ select: (r) => (typeof r === 'string' ? r : r.location.pathname) });
  const pathname = typeof routerState === 'string' ? routerState : '/app';
  const navigate = useNavigate();
  const activeKey = getActiveNavKey(pathname);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [localAi, setLocalAi] = useState(false);
  const aiOpen = typeof aiDrawerOpen === 'boolean' ? aiDrawerOpen : localAi;
  const setAiOpen = setAiDrawerOpen || setLocalAi;

  const [notifOpen, setNotifOpen] = useState(false);
  const [realUnread, setRealUnread] = useState(0);
  const [realItems, setRealItems] = useState<NotificationPreviewItem[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState(false);

  const isRealSession = Boolean(user && user.id !== 'usr-demo-01' && notificationsService.isReal());
  const realMode = isRealMode();
  const orgKey = data?.org || 'default';
  const userId = user?.id || null;

  const demoUnread = realMode
    ? 0
    : (data?.notifications || []).filter((n: any) => !n.read).length;
  const unread = isRealSession ? realUnread : demoUnread;

  const userName = realMode
    ? profile?.display_name || user?.name || user?.email || ''
    : profile?.display_name || user?.user_metadata?.display_name || data?.profile?.name || 'Alex Morgan';

  const userEmail = realMode
    ? user?.email || ''
    : user?.email || 'alex@agree2met.com';

  const canCreate = canWrite(user?.role || data?.demoRole);

  // Real workspace memberships only in real mode; mock org map strictly in demo mode
  const workspaces: WorkspaceOption[] = Array.isArray(user?.organizations) && user.organizations.length > 0
    ? user.organizations.map((o: any) => ({ id: o.id, name: o.name, role: o.role }))
    : Object.entries(data?.organization || {}).map(([id, orgName]) => ({
        id,
        name: String(orgName),
      }));

  const demoAgreementsCount = realMode
    ? 0
    : (data?.agreements || []).filter((a: any) => a.org === data?.org && !a.archived).length;

  const agreementsCount = useSidebarAgreementsCount({
    userId,
    orgId: data?.org || null,
    isRealSession,
    demoCount: demoAgreementsCount,
  });

  const aiEnabled = useOrgAiEnabled({
    userId,
    orgId: data?.org || null,
    isRealSession,
  });

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  const shortcutLabel = isMac ? '⌘K' : 'Ctrl K';

  const effectiveTheme = resolveTheme((theme || 'system') as ThemePreference);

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
      // Keep last known count on transient network error
    }
  }, [isRealSession, orgKey]);

  const loadBellPreview = useCallback(async () => {
    if (!isRealSession) return;
    setNotifLoading(true);
    setNotifError(false);
    try {
      const res = await notificationsService.list({ limit: 8 }, data?.org);
      setRealItems(res.items || []);
      setRealUnread(res.unreadCount ?? 0);
    } catch {
      setNotifError(true);
      setRealItems([]);
    } finally {
      setNotifLoading(false);
    }
  }, [isRealSession, data?.org]);

  useEffect(() => {
    setRealUnread(0);
    setRealItems([]);
    if (!isRealSession) return;
    notificationsService.clearCache();
    aiService.clearCache();
    void pollUnread();
  }, [orgKey, isRealSession, pollUnread]);

  // 45s visibility & focus-aware ETag polling
  useEffect(() => {
    if (!isRealSession) return;
    const timer = window.setInterval(() => {
      void pollUnread();
    }, 45_000);

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && (!document.hasFocus || document.hasFocus())) {
        void pollUnread();
      }
    };

    const onNotificationsMutated = () => {
      notificationsService.clearCache(orgKey);
      void pollUnread();
      if (notifOpen) {
        void loadBellPreview();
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
  }, [isRealSession, orgKey, notifOpen, pollUnread, loadBellPreview]);

  useEffect(() => {
    if (notifOpen && isRealSession) {
      void loadBellPreview();
    }
  }, [notifOpen, isRealSession, loadBellPreview]);

  // Ctrl+K / Cmd+K global command palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Offline indicator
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

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleSwitchOrg = (orgId: string) => {
    if (typeof switchOrg === 'function') {
      void switchOrg(orgId);
    } else if (typeof update === 'function') {
      update((d: any) => ({ ...d, org: orgId }));
    }
  };

  const handleMarkItemRead = async (item: NotificationPreviewItem) => {
    if (!isRealSession) {
      update?.((d: any) => ({
        ...d,
        notifications: (d.notifications || []).map((x: any) =>
          x.id === item.id ? { ...x, read: true } : x,
        ),
      }));
      return;
    }
    try {
      await notificationsService.markRead(item.id, data?.org);
      setRealItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)));
      setRealUnread((c) => Math.max(0, c - 1));
      window.dispatchEvent(new Event('agree2met:notifications-changed'));
    } catch {
      // Transient failure — keep existing state
    }
  };

  const handleToggleSidebar = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches) {
      setMobileOpen((v) => !v);
    } else {
      setCollapsed((v) => !v);
    }
  };

  const handleQuickToggleTheme = () => {
    setTheme(getNextToggledTheme((theme || 'system') as ThemePreference));
  };

  const sidebarSharedProps = {
    activeKey,
    workspaces,
    activeOrgId: data?.org || '',
    onSwitchOrg: handleSwitchOrg,
    roleLabel: user?.role || data?.demoRole,
    isRealSession,
    agreementsCount,
    unreadCount: unread,
    aiEnabled,
    userName,
    userEmail,
    avatarUrl: profile?.avatar_url || user?.avatar_url || null,
    isAuthenticated: Boolean(user),
    theme: (theme || 'system') as ThemePreference,
    onSelectTheme: (next: ThemePreference) => setTheme(next),
    onLogout: () => void logout?.(),
  };

  const breadcrumbItems = [
    { label: 'Workspace', to: '/app' },
    { label: getPageBreadcrumbLabel(activeKey) },
  ];

  const showNewCta = activeKey !== 'new';

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex min-h-dvh w-full bg-background text-foreground">
        {/* Desktop Sticky Sidebar (never clips footer at short 720px heights) */}
        <aside
          aria-label="Primary sidebar"
          className={cn(
            'hidden min-[901px]:block shrink-0 sticky top-0 h-dvh border-r border-border bg-surface z-[var(--z-sidebar)] transition-[width] duration-200 ease-[var(--ease-standard)]',
            collapsed ? 'w-16' : 'w-[248px]',
          )}
        >
          <SidebarContent {...sidebarSharedProps} collapsed={collapsed} />
        </aside>

        {/* Mobile Slide-Out Navigation Drawer */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-[272px] p-0 border-r border-border bg-surface">
            <SheetHeader className="sr-only">
              <SheetTitle>Workspace navigation</SheetTitle>
            </SheetHeader>
            <SidebarContent
              {...sidebarSharedProps}
              collapsed={false}
              onNavigate={() => setMobileOpen(false)}
            />
          </SheetContent>
        </Sheet>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-[var(--z-header)] flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface/95 px-3 sm:px-5 lg:px-7 backdrop-blur-sm">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Toggle sidebar"
                    aria-expanded={mobileOpen || !collapsed}
                    onClick={handleToggleSidebar}
                    className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                  >
                    <PanelLeft className="h-[18px] w-[18px]" aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Toggle sidebar</TooltipContent>
              </Tooltip>
              <Breadcrumbs items={breadcrumbItems} />
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCommandOpen(true)}
                aria-label="Search workspace"
                className="h-8 w-8 px-0 sm:w-auto sm:min-w-[190px] lg:min-w-[230px] sm:justify-start sm:px-2.5 text-muted-foreground font-normal bg-subtle/50 border-border hover:bg-subtle hover:text-foreground"
              >
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline flex-1 text-left text-xs">
                  Search anything…
                </span>
                <kbd
                  aria-hidden="true"
                  className="hidden sm:inline-flex items-center rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground"
                >
                  {shortcutLabel}
                </kbd>
              </Button>

              {showNewCta && (
                <Button
                  size="sm"
                  aria-label="New Agreement"
                  disabled={!canCreate}
                  title={
                    !canCreate
                      ? 'Viewers have read-only workspace access'
                      : 'Create a new agreement'
                  }
                  onClick={() => void navigate({ to: '/app/new' })}
                  className="h-8 gap-1.5 px-2.5 sm:px-3"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">New Agreement</span>
                </Button>
              )}

              <div className="hidden sm:block h-5 w-px bg-border mx-0.5" aria-hidden="true" />

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Open AI assistant"
                    onClick={() => setAiOpen(true)}
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  >
                    <Sparkles className="h-[17px] w-[17px]" aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">AI Assistant</TooltipContent>
              </Tooltip>

              <NotificationMenu
                open={notifOpen}
                onOpenChange={setNotifOpen}
                unreadCount={unread}
                items={isRealSession ? realItems : data?.notifications || []}
                loading={notifLoading}
                error={notifError}
                onRetry={() => void loadBellPreview()}
                onMarkRead={(item) => void handleMarkItemRead(item)}
              />

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Toggle theme"
                    onClick={handleQuickToggleTheme}
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  >
                    {effectiveTheme === 'dark' ? (
                      <Sun className="h-[17px] w-[17px]" aria-hidden="true" />
                    ) : (
                      <Moon className="h-[17px] w-[17px]" aria-hidden="true" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {effectiveTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                </TooltipContent>
              </Tooltip>
            </div>
          </header>

          {!realMode && (
            <div className="flex h-7 shrink-0 items-center justify-center gap-2 border-b border-border bg-[var(--accent)]/60 px-3 text-[11px] font-medium text-[var(--primary)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
              {isRealSession ? (
                <span>Live workspace · Connected to Agree2Met API</span>
              ) : (
                <span>
                  Demo mode · Simulated data.{' '}
                  <Link to="/login" className="underline underline-offset-2 hover:opacity-80">
                    Sign in for real workspace
                  </Link>
                </span>
              )}
            </div>
          )}

          {isOffline && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-center gap-2 border-b border-[color-mix(in_oklch,var(--warning),transparent_65%)] bg-[var(--warning-bg)] px-4 py-2 text-xs font-medium text-[var(--warning)]"
            >
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>You are offline — changes cannot be saved until your connection returns.</span>
            </div>
          )}

          <div className="flex-1 min-w-0">{children}</div>
        </div>

        {/* Global Ctrl/Cmd+K Command Palette */}
        <CommandPalette
          open={commandOpen}
          onOpenChange={setCommandOpen}
          userId={userId}
          orgId={data?.org || null}
          isRealSession={isRealSession}
          canCreateAgreement={canCreate}
          demoAgreements={data?.agreements || []}
          onOpenAi={() => setAiOpen(true)}
          onOpenNotifications={() => setNotifOpen(true)}
          onSelectTheme={(next) => setTheme(next)}
        />

        {/* Lazy-loaded AI Assistant Sheet Drawer */}
        <Sheet open={aiOpen} onOpenChange={setAiOpen}>
          <SheetContent
            side="right"
            className="flex w-full sm:max-w-[500px] flex-col gap-0 p-0 bg-surface border-l border-border"
          >
            <SheetHeader className="border-b border-border px-5 py-4">
              <SheetTitle className="flex items-center gap-2 text-base font-semibold">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                Agree2Met AI
              </SheetTitle>
            </SheetHeader>
            <div className="flex-1 min-h-0 overflow-y-auto p-5">
              {aiOpen && (
                <Suspense
                  fallback={
                    <p className="text-sm text-muted-foreground py-8 text-center">
                      Loading AI Assistant…
                    </p>
                  }
                >
                  <LazyAI compact onCloseDrawer={() => setAiOpen(false)} />
                </Suspense>
              )}
            </div>
          </SheetContent>
        </Sheet>

        <Toaster />
      </div>
    </TooltipProvider>
  );
}
