import { Link } from '@tanstack/react-router';
import { Activity, ArrowRight } from 'lucide-react';
import { UserAvatar, EmptyState, ErrorState } from '@/components/shared';
import { Skeleton } from '@/components/ui/skeleton';

export interface ActivityListItem {
  id: string;
  actorName: string;
  actorAvatarUrl?: string | undefined;
  summary: string;
  timestamp?: string | undefined;
  subtitle?: string | undefined;
}

export interface LatestActivityPanelProps {
  items: ActivityListItem[];
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
}

function formatActivityTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function LatestActivityPanel({
  items,
  loading = false,
  error = false,
  onRetry,
}: LatestActivityPanelProps) {
  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-start gap-3">
            <Skeleton className="h-7 w-7 rounded-full shrink-0" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        compact
        title="Activity unavailable"
        message="Recent workspace activity could not be loaded."
        {...(onRetry ? { onRetry } : {})}
      />
    );
  }

  if (!items.length) {
    return (
      <EmptyState
        compact
        icon={<Activity className="h-5 w-5" aria-hidden="true" />}
        title="No activity recorded yet"
        description="Workspace actions and signing updates will appear here."
      />
    );
  }

  return (
    <div className="space-y-3">
      <ul className="m-0 list-none divide-y divide-border p-0">
        {items.slice(0, 5).map((item) => (
          <li key={item.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
            <UserAvatar name={item.actorName} src={item.actorAvatarUrl} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-snug text-foreground">{item.summary}</p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {item.subtitle || formatActivityTime(item.timestamp)}
              </p>
            </div>
          </li>
        ))}
      </ul>

      <div className="border-t border-border pt-2.5">
        <Link
          to="/app/$page"
          params={{ page: 'notifications' }}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          View all activity
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
