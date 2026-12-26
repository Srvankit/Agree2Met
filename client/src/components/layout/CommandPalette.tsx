import { useState, useEffect } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  FileText,
  Plus,
  Sparkles,
  Bell,
  Sun,
  Moon,
  Monitor,
  Loader2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandSeparator,
} from '@/components/ui/command';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useCommandAgreementSearch } from '@/hooks/useShellData';
import type { ThemePreference } from '@/lib/theme';
import { ALL_NAV_ITEMS } from './navConfig';

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId?: string | null;
  orgId?: string | null;
  isRealSession: boolean;
  canCreateAgreement: boolean;
  demoAgreements: any[];
  onOpenAi: () => void;
  onOpenNotifications: () => void;
  onSelectTheme: (theme: ThemePreference) => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  userId,
  orgId,
  isRealSession,
  canCreateAgreement,
  demoAgreements,
  onOpenAi,
  onOpenNotifications,
  onSelectTheme,
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const { items, isLoading, isError, refetch } = useCommandAgreementSearch({
    userId,
    orgId,
    isRealSession,
    query,
    open,
    demoAgreements,
  });

  const runAndClose = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder="Search agreements, pages, or actions…"
        value={query}
        onValueChange={setQuery}
        aria-label="Search agreements, pages, and actions"
      />
      <CommandList className="max-h-[380px]">
        <CommandEmpty>
          {isLoading ? 'Searching agreements…' : 'No matching pages, actions, or agreements.'}
        </CommandEmpty>

        <CommandGroup heading="Quick actions">
          {canCreateAgreement && (
            <CommandItem
              value="New Agreement create draft"
              onSelect={() => runAndClose(() => void navigate({ to: '/app/new' }))}
            >
              <Plus className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Create new agreement</span>
            </CommandItem>
          )}
          <CommandItem
            value="Open AI Assistant draft explain"
            onSelect={() => runAndClose(onOpenAi)}
          >
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Open AI assistant drawer</span>
          </CommandItem>
          <CommandItem
            value="Open Notifications inbox alerts"
            onSelect={() => runAndClose(onOpenNotifications)}
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span>Open notifications</span>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Agreements">
          {isLoading && (
            <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Searching workspace agreements…</span>
            </div>
          )}
          {isError && !isLoading && (
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs text-[var(--danger)]">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Could not load agreements.
              </span>
              <button
                type="button"
                onClick={() => void refetch()}
                className="inline-flex items-center gap-1 font-medium underline hover:opacity-80"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Retry
              </button>
            </div>
          )}
          {!isLoading &&
            !isError &&
            items.map((ag) => (
              <CommandItem
                key={ag.id}
                value={`${ag.title} ${ag.referenceNumber} ${ag.subtitle}`}
                onSelect={() =>
                  runAndClose(() =>
                    void navigate({ to: '/app/agreements/$id', params: { id: ag.id } }),
                  )
                }
                className="flex items-center justify-between gap-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{ag.title}</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      {ag.subtitle}
                    </p>
                  </div>
                </div>
                <StatusBadge status={ag.status} size="sm" />
              </CommandItem>
            ))}
          {!isLoading && !isError && items.length === 0 && (
            <p className="px-3 py-2 text-xs text-muted-foreground">
              {query.trim() ? 'No agreements match your search.' : 'No agreements in this workspace yet.'}
            </p>
          )}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Navigation">
          {ALL_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.key}
                value={`${item.label} ${(item.keywords || []).join(' ')}`}
                onSelect={() =>
                  runAndClose(() => {
                    if (item.params) {
                      void navigate({ to: item.to as '/app/$page', params: item.params });
                    } else {
                      void navigate({ to: item.to as '/app' });
                    }
                  })
                }
              >
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>{item.label}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Appearance">
          <CommandItem value="Theme Light mode" onSelect={() => runAndClose(() => onSelectTheme('light'))}>
            <Sun className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span>Switch to Light theme</span>
          </CommandItem>
          <CommandItem value="Theme Dark mode" onSelect={() => runAndClose(() => onSelectTheme('dark'))}>
            <Moon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span>Switch to Dark theme</span>
          </CommandItem>
          <CommandItem value="Theme System preference" onSelect={() => runAndClose(() => onSelectTheme('system'))}>
            <Monitor className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span>Follow System theme</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
