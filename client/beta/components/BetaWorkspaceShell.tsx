import React, { useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  FolderLock,
  Settings,
  LogOut,
  PanelLeft,
  Menu,
  Sun,
  Moon,
  Upload,
  FileText,
  PenLine,
  Layers3,
  Bell,
  Sparkles,
  Users,
  ChevronRight,
  Check,
  Monitor,
  ExternalLink,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { getNextToggledTheme, resolveTheme, type ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';
import type { BetaUser } from '../betaApi';
import {
  MARKETING_HOME_URL,
  getUserDisplayName,
  getUserInitials,
  type BetaView,
} from '../utils';

interface BetaWorkspaceShellProps {
  view: BetaView;
  user: BetaUser;
  documentCount: number | null;
  theme: ThemePreference;
  onSelectTheme: (theme: ThemePreference) => void;
  onNavigate: (next: BetaView, path: string) => void;
  onLogout: () => void;
  onQuickUpload: (file: File) => void;
  uploadBusy: boolean;
  children: ReactNode;
}

const COMING_LATER_MODULES = [
  { label: 'Agreements', icon: FileText },
  { label: 'Signing', icon: PenLine },
  { label: 'Templates', icon: Layers3 },
  { label: 'Deadlines', icon: Bell },
  { label: 'AI Assistant', icon: Sparkles },
  { label: 'Team', icon: Users },
] as const;

const VIEW_LABELS: Record<string, string> = {
  app: 'Dashboard',
  vault: 'Document vault',
  settings: 'Account & security',
};

export function BetaWorkspaceShell({
  view,
  user,
  documentCount,
  theme,
  onSelectTheme,
  onNavigate,
  onLogout,
  onQuickUpload,
  uploadBusy,
  children,
}: BetaWorkspaceShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isDark = resolveTheme(theme) === 'dark';
  const displayName = getUserDisplayName(user);
  const initials = getUserInitials(user);

  const primaryItems: Array<{
    view: BetaView;
    path: string;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number | null;
  }> = [
    { view: 'app', path: '/app', label: 'Dashboard', icon: LayoutDashboard },
    {
      view: 'vault',
      path: '/app/vault',
      label: 'Document vault',
      icon: FolderLock,
      badge: documentCount,
    },
  ];

  const renderSidebarBody = (isCollapsed: boolean, closeMobile?: () => void) => (
    <div className="flex h-full min-h-0 flex-col bg-surface text-foreground">
      {/* Brand header */}
      <div
        className={cn(
          'flex h-14 shrink-0 items-center px-4',
          isCollapsed && 'justify-center px-2',
        )}
      >
        <button
          type="button"
          onClick={() => {
            onNavigate('app', '/app');
            closeMobile?.();
          }}
          aria-label="Agree2Met dashboard"
          className="inline-flex items-center rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandLogo variant={isCollapsed ? 'icon' : 'horizontal'} size="md" decorative />
        </button>
      </div>

      {/* Beta workspace pill */}
      {!isCollapsed && (
        <div className="shrink-0 px-3 pb-3">
          <div className="flex items-center justify-between rounded-lg border border-border bg-subtle/60 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-foreground">Personal Workspace</p>
              <p className="truncate font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Public Beta v1.0
              </p>
            </div>
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-[var(--success)]"
              title="Real account mode"
              aria-hidden="true"
            />
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav
        aria-label="Workspace navigation"
        className={cn(
          'flex-1 min-h-0 overflow-y-auto px-3 pb-3 space-y-5',
          isCollapsed && 'px-2 space-y-3',
        )}
      >
        <div className="space-y-1">
          {!isCollapsed && (
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
              Workspace
            </p>
          )}
          {primaryItems.map(({ view: itemView, path, label, icon: Icon, badge }) => {
            const active = view === itemView;
            const btn = (
              <button
                key={itemView}
                type="button"
                onClick={() => {
                  onNavigate(itemView, path);
                  closeMobile?.();
                }}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isCollapsed && 'justify-center px-2',
                  active
                    ? 'bg-[var(--accent)] text-[var(--primary)]'
                    : 'text-muted-foreground hover:bg-subtle hover:text-foreground',
                )}
              >
                <Icon
                  className={cn(
                    'h-[17px] w-[17px] shrink-0',
                    active
                      ? 'text-[var(--primary)]'
                      : 'text-muted-foreground group-hover:text-foreground',
                  )}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {!isCollapsed && <span className="flex-1 truncate text-left">{label}</span>}
                {!isCollapsed && typeof badge === 'number' && badge >= 0 && (
                  <span
                    className={cn(
                      'inline-flex min-w-[20px] items-center justify-center rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums leading-none',
                      active
                        ? 'bg-surface/80 text-[var(--primary)]'
                        : 'bg-subtle text-muted-foreground',
                    )}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );

            if (!isCollapsed) return btn;
            return (
              <Tooltip key={itemView} delayDuration={120}>
                <TooltipTrigger asChild>{btn}</TooltipTrigger>
                <TooltipContent side="right">
                  {label}
                  {typeof badge === 'number' ? ` (${badge})` : ''}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        {/* Coming later modules — clearly disabled, never call blocked routes */}
        <div className="space-y-1">
          {!isCollapsed && (
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
              Coming later
            </p>
          )}
          {COMING_LATER_MODULES.map(({ label, icon: Icon }) => {
            if (isCollapsed) return null;
            return (
              <div
                key={label}
                aria-disabled="true"
                className="flex cursor-not-allowed items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] text-muted-foreground/65 select-none"
              >
                <Icon className="h-[16px] w-[16px] shrink-0 opacity-60" aria-hidden="true" />
                <span className="flex-1 truncate">{label}</span>
                <span className="rounded border border-border bg-subtle px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground">
                  Soon
                </span>
              </div>
            );
          })}
        </div>

        <div className="space-y-1">
          {!isCollapsed && (
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
              Account
            </p>
          )}
          {(() => {
            const active = view === 'settings';
            const btn = (
              <button
                type="button"
                onClick={() => {
                  onNavigate('settings', '/app/settings');
                  closeMobile?.();
                }}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isCollapsed && 'justify-center px-2',
                  active
                    ? 'bg-[var(--accent)] text-[var(--primary)]'
                    : 'text-muted-foreground hover:bg-subtle hover:text-foreground',
                )}
              >
                <Settings
                  className={cn(
                    'h-[17px] w-[17px] shrink-0',
                    active
                      ? 'text-[var(--primary)]'
                      : 'text-muted-foreground group-hover:text-foreground',
                  )}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {!isCollapsed && <span className="truncate">Settings &amp; security</span>}
              </button>
            );

            if (!isCollapsed) return btn;
            return (
              <Tooltip delayDuration={120}>
                <TooltipTrigger asChild>{btn}</TooltipTrigger>
                <TooltipContent side="right">Settings &amp; security</TooltipContent>
              </Tooltip>
            );
          })()}
        </div>
      </nav>

      {/* Sidebar footer */}
      <div className="shrink-0 border-t border-border p-3 space-y-2">
        {!isCollapsed && (
          <a
            href={MARKETING_HOME_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground"
          >
            <span>Agree2Met overview</span>
            <ExternalLink className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
          </a>
        )}
        <div
          className={cn(
            'flex items-center gap-2.5 rounded-lg bg-subtle/60 p-2',
            isCollapsed && 'justify-center p-1.5',
          )}
        >
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary-solid)] text-xs font-semibold text-[var(--primary-solid-foreground)]">
            {initials}
          </span>
          {!isCollapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-foreground">{displayName}</p>
              <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onQuickUpload(file);
  };

  return (
    <TooltipProvider>
      <div className="min-h-dvh bg-background text-foreground flex">
        {/* Desktop Sticky Sidebar */}
        <aside
          className={cn(
            'hidden lg:block sticky top-0 h-dvh shrink-0 border-r border-border bg-surface transition-[width] duration-200',
            collapsed ? 'w-[68px]' : 'w-[244px]',
          )}
        >
          {renderSidebarBody(collapsed)}
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Topbar */}
          <header className="sticky top-0 z-[var(--z-header)] flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface/90 px-4 backdrop-blur-md sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              {/* Desktop Collapse Toggle */}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="hidden h-8 w-8 text-muted-foreground hover:text-foreground lg:inline-flex"
              >
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </Button>

              {/* Mobile Drawer Trigger */}
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Open navigation menu"
                    className="h-9 w-9 bg-surface lg:hidden"
                  >
                    <Menu className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="left"
                  className="w-[264px] border-r border-border bg-surface p-0"
                >
                  <SheetHeader className="sr-only">
                    <SheetTitle>Workspace navigation</SheetTitle>
                  </SheetHeader>
                  {renderSidebarBody(false, () => setMobileOpen(false))}
                </SheetContent>
              </Sheet>

              {/* Breadcrumbs */}
              <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
                <span className="hidden text-muted-foreground sm:inline">Workspace</span>
                <ChevronRight
                  className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground/70 sm:inline"
                  aria-hidden="true"
                />
                <span className="truncate font-semibold text-foreground">
                  {VIEW_LABELS[view] ?? 'Dashboard'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {user.isEmailVerified && (
                <label
                  className={cn(
                    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--primary-solid)] px-3 text-xs font-medium text-[var(--primary-solid-foreground)] transition-colors hover:bg-[var(--primary-solid-hover)]',
                    uploadBusy && 'pointer-events-none opacity-60',
                  )}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{uploadBusy ? 'Uploading…' : 'Upload'}</span>
                  <input
                    type="file"
                    className="hidden"
                    disabled={uploadBusy}
                    onChange={handleFilePick}
                    aria-label="Upload document"
                  />
                </label>
              )}

              <Button
                variant="ghost"
                size="icon"
                onClick={() => onSelectTheme(getNextToggledTheme(theme))}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
              >
                {isDark ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-2 bg-surface pl-1.5 pr-2.5"
                    aria-label="Account menu"
                  >
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--primary-solid)] text-[10px] font-semibold text-[var(--primary-solid-foreground)]">
                      {initials}
                    </span>
                    <span className="hidden max-w-[120px] truncate text-xs font-medium md:inline">
                      {displayName}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={8} className="w-56">
                  <DropdownMenuLabel className="font-normal">
                    <p className="truncate text-xs font-semibold text-foreground">{displayName}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onNavigate('settings', '/app/settings')}>
                    <Settings className="mr-2 h-4 w-4" aria-hidden="true" />
                    Settings &amp; security
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Theme
                  </DropdownMenuLabel>
                  {(
                    [
                      ['light', 'Light', Sun],
                      ['dark', 'Dark', Moon],
                      ['system', 'System', Monitor],
                    ] as const
                  ).map(([val, label, Icon]) => (
                    <DropdownMenuItem key={val} onClick={() => onSelectTheme(val)}>
                      <Icon className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                      <span className="flex-1">{label}</span>
                      {theme === val && <Check className="h-3.5 w-3.5 text-[var(--primary)]" />}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={onLogout}
                    className="text-[var(--danger)] focus:text-[var(--danger)]"
                  >
                    <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          {/* Content */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
            {children}
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
