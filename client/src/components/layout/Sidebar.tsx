import { Link } from '@tanstack/react-router';
import { HelpCircle, ArrowUpRight } from 'lucide-react';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { ThemePreference } from '@/lib/theme';
import { NAV_GROUPS, type NavItem } from './navConfig';
import { WorkspaceSelector, type WorkspaceOption } from './WorkspaceSelector';
import { AccountMenu } from './AccountMenu';

export interface SidebarContentProps {
  activeKey: string;
  collapsed?: boolean;
  workspaces: WorkspaceOption[];
  activeOrgId: string;
  onSwitchOrg: (orgId: string) => void;
  roleLabel?: string | undefined;
  isRealSession: boolean;
  agreementsCount: number | null;
  unreadCount: number;
  aiEnabled: boolean;
  userName: string;
  userEmail: string;
  avatarUrl?: string | null | undefined;
  isAuthenticated: boolean;
  theme: ThemePreference;
  onSelectTheme: (theme: ThemePreference) => void;
  onLogout: () => void;
  onNavigate?: (() => void) | undefined;
}

function SidebarNavItem({
  item,
  isActive,
  collapsed,
  badge,
  aiDot,
  onNavigate,
}: {
  item: NavItem;
  isActive: boolean;
  collapsed: boolean;
  badge?: number | null | undefined;
  aiDot?: boolean | undefined;
  onNavigate?: (() => void) | undefined;
}) {
  const Icon = item.icon;
  const linkProps = item.params
    ? { to: item.to as '/app/$page', params: item.params }
    : { to: item.to as '/app' };

  const linkEl = (
    <Link
      {...linkProps}
      onClick={onNavigate}
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        'group relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
        collapsed && 'justify-center px-2',
        isActive
          ? 'bg-[var(--accent)] text-[var(--primary)]'
          : 'text-muted-foreground hover:bg-subtle hover:text-foreground',
      )}
    >
      <Icon
        className={cn(
          'h-[17px] w-[17px] shrink-0 transition-colors',
          isActive ? 'text-[var(--primary)]' : 'text-muted-foreground group-hover:text-foreground',
        )}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      {!collapsed && <span className="truncate flex-1">{item.label}</span>}
      {!collapsed && typeof badge === 'number' && badge >= 0 && (
        <span
          className={cn(
            'ml-auto inline-flex min-w-[20px] items-center justify-center rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums leading-none',
            isActive
              ? 'bg-surface/80 text-[var(--primary)]'
              : 'bg-subtle text-muted-foreground',
          )}
        >
          {badge}
        </span>
      )}
      {!collapsed && aiDot && (
        <span
          aria-label="AI enabled"
          title="AI enabled for this workspace"
          className="ml-auto h-1.5 w-1.5 rounded-full bg-[var(--success)]"
        />
      )}
      {collapsed && typeof badge === 'number' && badge > 0 && item.key === 'notifications' && (
        <span
          aria-hidden="true"
          className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--primary)]"
        />
      )}
    </Link>
  );

  if (!collapsed) return linkEl;

  return (
    <Tooltip delayDuration={120}>
      <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
      <TooltipContent side="right" className="flex items-center gap-1.5">
        <span>{item.label}</span>
        {typeof badge === 'number' && badge > 0 && (
          <span className="opacity-80 tabular-nums">({badge})</span>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Shared sidebar inner layout used by both sticky desktop sidebar and mobile Sheet drawer.
 * Flex column with independent scrolling <nav> guarantees footer controls never clip
 * even at short 720px desktop heights.
 */
export function SidebarContent({
  activeKey,
  collapsed = false,
  workspaces,
  activeOrgId,
  onSwitchOrg,
  roleLabel,
  isRealSession,
  agreementsCount,
  unreadCount,
  aiEnabled,
  userName,
  userEmail,
  avatarUrl,
  isAuthenticated,
  theme,
  onSelectTheme,
  onLogout,
  onNavigate,
}: SidebarContentProps) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-surface text-foreground">
      {/* Pinned Brand Header */}
      <div
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-transparent px-4',
          collapsed && 'justify-center px-2',
        )}
      >
        <Link
          to="/app"
          onClick={onNavigate}
          aria-label="Agree2Met dashboard"
          className="inline-flex items-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-md"
        >
          <BrandLogo
            variant={collapsed ? 'icon' : 'horizontal'}
            size="md"
            decorative
          />
        </Link>
      </div>

      {/* Workspace Selector */}
      <div className={cn('shrink-0 px-3 pb-2.5', collapsed && 'px-2')}>
        <WorkspaceSelector
          options={workspaces}
          value={activeOrgId}
          onChange={onSwitchOrg}
          roleLabel={roleLabel}
          isRealSession={isRealSession}
          collapsed={collapsed}
        />
      </div>

      {/* Independently Scrollable Navigation Region */}
      <nav
        aria-label="Main navigation"
        className={cn('flex-1 min-h-0 overflow-y-auto px-3 pb-2 space-y-3', collapsed && 'px-2 space-y-2.5')}
      >
        {NAV_GROUPS.map((group, groupIdx) => (
          <div key={group.id} className="space-y-0.5">
            {!collapsed ? (
              <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                {group.label}
              </p>
            ) : groupIdx > 0 ? (
              <div className="mx-2 my-2 h-px bg-border" />
            ) : null}
            {group.items.map((item) => {
              const badge =
                item.key === 'agreements'
                  ? agreementsCount
                  : item.key === 'notifications' && unreadCount > 0
                    ? unreadCount
                    : undefined;
              const aiDot = item.key === 'ai' && aiEnabled;
              return (
                <SidebarNavItem
                  key={item.key}
                  item={item}
                  isActive={activeKey === item.key}
                  collapsed={collapsed}
                  badge={badge}
                  aiDot={aiDot}
                  onNavigate={onNavigate}
                />
              );
            })}
          </div>
        ))}
      </nav>

      {/* Pinned Footer — never clipped on short viewports */}
      <div className={cn('shrink-0 border-t border-border p-2.5 space-y-1', collapsed && 'p-2')}>
        {!collapsed && (
          <Link
            to="/"
            onClick={onNavigate}
            className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground"
          >
            <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1 truncate">Help &amp; getting started</span>
            <ArrowUpRight className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
          </Link>
        )}
        <AccountMenu
          name={userName}
          email={userEmail}
          avatarUrl={avatarUrl}
          isAuthenticated={isAuthenticated}
          theme={theme}
          onSelectTheme={onSelectTheme}
          onLogout={onLogout}
          collapsed={collapsed}
        />
      </div>
    </div>
  );
}
