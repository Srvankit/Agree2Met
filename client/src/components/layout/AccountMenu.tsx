import { useNavigate } from '@tanstack/react-router';
import {
  UserCircle2,
  Settings,
  LogOut,
  LogIn,
  Sun,
  Moon,
  Monitor,
  ChevronsUpDown,
  Check,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { UserAvatar } from '@/components/shared/AvatarGroup';
import type { ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';

export interface AccountMenuProps {
  name: string;
  email: string;
  avatarUrl?: string | null | undefined;
  isAuthenticated: boolean;
  theme: ThemePreference;
  onSelectTheme: (theme: ThemePreference) => void;
  onLogout: () => void;
  collapsed?: boolean;
  className?: string;
}

export function AccountMenu({
  name,
  email,
  avatarUrl,
  isAuthenticated,
  theme,
  onSelectTheme,
  onLogout,
  collapsed = false,
  className,
}: AccountMenuProps) {
  const navigate = useNavigate();
  const displayName = name || 'Workspace User';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          {...(collapsed ? { 'aria-label': `Account menu for ${displayName}` } : {})}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-subtle focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
            collapsed && 'justify-center',
            className,
          )}
        >
          <UserAvatar name={displayName} src={avatarUrl} size="md" />
          {!collapsed && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-foreground leading-tight">
                  {displayName}
                </p>
                {email && (
                  <p className="truncate text-[11px] text-muted-foreground leading-tight mt-0.5">
                    {email}
                  </p>
                )}
              </div>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" side={collapsed ? 'right' : 'top'} sideOffset={8} className="w-56">
        <DropdownMenuLabel className="font-normal">
          <p className="text-[13px] font-semibold text-foreground truncate">{displayName}</p>
          {email && <p className="text-xs text-muted-foreground truncate mt-0.5">{email}</p>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        <DropdownMenuItem onSelect={() => void navigate({ to: '/account' })}>
          <UserCircle2 className="h-4 w-4" aria-hidden="true" />
          My account
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => void navigate({ to: '/app/$page', params: { page: 'settings' } })}
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
          Workspace settings
        </DropdownMenuItem>

        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            {theme === 'dark' ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : theme === 'light' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Monitor className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Theme</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-40">
            {(
              [
                ['light', 'Light', Sun],
                ['dark', 'Dark', Moon],
                ['system', 'System', Monitor],
              ] as const
            ).map(([key, label, Icon]) => (
              <DropdownMenuItem key={key} onSelect={() => onSelectTheme(key)}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="flex-1">{label}</span>
                {theme === key && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        <DropdownMenuSeparator />
        {isAuthenticated ? (
          <DropdownMenuItem onSelect={onLogout} className="text-[var(--danger)] focus:text-[var(--danger)]">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => void navigate({ to: '/login' })}>
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Sign in / Register
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
