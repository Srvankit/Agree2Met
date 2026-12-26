import { Link } from '@tanstack/react-router';
import { Plus, Files, FileText, Sparkles, UserPlus, FolderOpen } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface QuickActionsStripProps {
  canCreate: boolean;
  canManageTeam: boolean;
  onOpenAi?: () => void;
}

type QuickActionItem =
  | {
      label: string;
      desc: string;
      icon: typeof Plus;
      kind: 'new';
      primary?: boolean;
    }
  | {
      label: string;
      desc: string;
      icon: typeof Plus;
      kind: 'page';
      page: 'agreements' | 'documents' | 'templates' | 'team';
      primary?: boolean;
    };

export function QuickActionsStrip({
  canCreate,
  canManageTeam,
  onOpenAi,
}: QuickActionsStripProps) {
  const actions: QuickActionItem[] = [
    ...(canCreate
      ? [
          {
            label: 'New agreement',
            desc: 'Start guided draft',
            icon: Plus,
            kind: 'new' as const,
            primary: true,
          },
        ]
      : []),
    {
      label: 'Browse agreements',
      desc: 'Search & filter repository',
      icon: Files,
      kind: 'page',
      page: 'agreements',
    },
    {
      label: 'Documents',
      desc: 'PDFs & attachments',
      icon: FolderOpen,
      kind: 'page',
      page: 'documents',
    },
    {
      label: 'Templates',
      desc: 'Categories & clauses',
      icon: FileText,
      kind: 'page',
      page: 'templates',
    },
    ...(canManageTeam
      ? [
          {
            label: 'Invite team',
            desc: 'Manage members',
            icon: UserPlus,
            kind: 'page' as const,
            page: 'team' as const,
          },
        ]
      : []),
  ];

  const cardClass = (primary?: boolean) =>
    cn(
      'group flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
      primary
        ? 'border-[color-mix(in_oklch,var(--primary-solid),transparent_65%)] bg-[var(--accent)]/60 hover:bg-[var(--accent)]'
        : 'border-border bg-surface hover:border-border-strong hover:bg-subtle/50',
    );

  const innerContent = (item: QuickActionItem) => {
    const Icon = item.icon;
    return (
      <>
        <span
          className={cn(
            'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
            item.primary
              ? 'border-transparent bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]'
              : 'border-border bg-subtle text-muted-foreground group-hover:text-foreground',
          )}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold text-foreground">
            {item.label}
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">{item.desc}</span>
        </span>
      </>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {actions.map((item) =>
        item.kind === 'new' ? (
          <Link key={item.label} to="/app/new" className={cardClass(item.primary)}>
            {innerContent(item)}
          </Link>
        ) : (
          <Link
            key={item.label}
            to="/app/$page"
            params={{ page: item.page }}
            className={cardClass(item.primary)}
          >
            {innerContent(item)}
          </Link>
        ),
      )}

      {onOpenAi && (
        <button
          type="button"
          onClick={onOpenAi}
          className="group flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3 text-left transition-colors hover:border-border-strong hover:bg-subtle/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          <span
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[color-mix(in_oklch,var(--primary),transparent_80%)] bg-[var(--accent)] text-[var(--primary)]"
            aria-hidden="true"
          >
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold text-foreground">
              AI Assistant
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">
              Draft or explain clauses
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
