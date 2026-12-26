import { Building2, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface WorkspaceOption {
  id: string;
  name: string;
  role?: string;
}

export interface WorkspaceSelectorProps {
  options: WorkspaceOption[];
  value: string;
  onChange: (orgId: string) => void;
  roleLabel?: string | undefined;
  isRealSession: boolean;
  collapsed?: boolean;
  className?: string;
}

/**
 * Workspace switcher preserving native <select aria-label="Workspace"> semantics
 * for accessibility and E2E selectOption() compatibility.
 * Only displays actual memberships returned by the session/workspace.
 */
export function WorkspaceSelector({
  options,
  value,
  onChange,
  roleLabel,
  isRealSession,
  collapsed = false,
  className,
}: WorkspaceSelectorProps) {
  if (collapsed) {
    return (
      <div
        className={cn(
          'flex h-9 w-9 mx-auto items-center justify-center rounded-md border border-border bg-subtle/60 text-muted-foreground',
          className,
        )}
        title={options.find((o) => o.id === value)?.name || 'Workspace'}
      >
        <Building2 className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }

  const displayRole = roleLabel
    ? roleLabel.charAt(0).toUpperCase() + roleLabel.slice(1).toLowerCase()
    : isRealSession
      ? 'Member'
      : 'Demo workspace';

  const subtitle = isRealSession ? `${displayRole} role` : `Demo · ${displayRole}`;

  return (
    <div
      className={cn(
        'relative flex items-center gap-2.5 rounded-lg border border-border bg-subtle/40 px-2.5 py-2 transition-colors hover:border-[var(--border-strong)] hover:bg-subtle/70',
        className,
      )}
    >
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground shadow-[var(--shadow-xs)]">
        <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1 pr-4">
        <select
          aria-label="Workspace"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={options.length === 0}
          className="min-h-6 w-full appearance-none truncate bg-transparent text-[13px] font-medium text-foreground outline-none cursor-pointer disabled:cursor-default"
        >
          {options.length === 0 ? (
            <option value="">No workspace</option>
          ) : (
            options.map((org) => (
              <option key={org.id} value={org.id} className="bg-popover text-popover-foreground">
                {org.name}
              </option>
            ))
          )}
        </select>
        <p className="truncate text-[11px] text-muted-foreground leading-tight mt-0.5">
          {subtitle}
        </p>
      </div>
      <ChevronsUpDown
        className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
  );
}
