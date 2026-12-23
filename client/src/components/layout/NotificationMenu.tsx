import { useNavigate } from '@tanstack/react-router';
import { Bell, Check, ArrowRight, Loader2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { EmptyState, ErrorState } from '@/components/shared/StateViews';
import { cn } from '@/lib/utils';

export interface NotificationPreviewItem {
  id: string;
  title: string;
  body?: string;
  text?: string;
  linkPath?: string | null;
  agreement?: string | null;
  isRead?: boolean;
  read?: boolean;
  createdAt?: string;
}

export interface NotificationMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unreadCount: number;
  items: NotificationPreviewItem[];
  loading: boolean;
  error?: boolean;
  onRetry?: () => void;
  onMarkRead: (item: NotificationPreviewItem) => void;
}

export function NotificationMenu({
  open,
  onOpenChange,
  unreadCount,
  items,
  loading,
  error = false,
  onRetry,
  onMarkRead,
}: NotificationMenuProps) {
  const navigate = useNavigate();

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <div className="relative inline-flex">
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Open notifications"
                className="relative h-8 w-8 text-muted-foreground hover:text-foreground"
              >
                <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--primary)] ring-2 ring-[var(--surface)]"
                  />
                )}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">Notifications</TooltipContent>
        </Tooltip>
        <span aria-live="polite" aria-atomic="true" className="sr-only">
          {unreadCount > 0 ? `${unreadCount} unread notifications` : 'No unread notifications'}
        </span>
      </div>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[340px] max-w-[calc(100vw-24px)] p-0 bg-popover border-border shadow-[var(--shadow-lg)] overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-[13px] font-semibold text-foreground">Notifications</h2>
            {unreadCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)] tabular-nums">
                {unreadCount} unread
              </span>
            )}
          </div>
        </div>

        <div className="max-h-[340px] overflow-y-auto divide-y divide-border">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading notifications…</span>
            </div>
          ) : error ? (
            <div className="p-3">
              <ErrorState
                compact
                title="Couldn’t load notifications"
                message="Please try again in a moment."
                onRetry={onRetry}
              />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              compact
              icon={<Bell className="h-4 w-4" aria-hidden="true" />}
              title="All caught up"
              description="No notifications for this organization."
            />
          ) : (
            items.map((n) => {
              const isRead = Boolean(n.isRead ?? n.read);
              const description = n.body ?? n.text ?? '';
              const target = n.linkPath || (n.agreement ? `/app/agreements/${n.agreement}` : null);

              return (
                <div
                  key={n.id}
                  className={cn(
                    'flex items-start gap-3 px-4 py-3 transition-colors hover:bg-subtle/60',
                    !isRead && 'bg-[var(--accent)]/40',
                  )}
                >
                  <span
                    className={cn(
                      'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                      !isRead ? 'bg-[var(--primary)]' : 'bg-transparent',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    {target ? (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenChange(false);
                          void navigate({ to: target as any });
                        }}
                        className="text-left text-[13px] font-medium text-foreground hover:text-primary transition-colors line-clamp-2"
                      >
                        {n.title}
                      </button>
                    ) : (
                      <p className="text-[13px] font-medium text-foreground line-clamp-2">
                        {n.title}
                      </p>
                    )}
                    {description && (
                      <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                        {description}
                      </p>
                    )}
                  </div>
                  {!isRead && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Mark "${n.title}" as read`}
                          onClick={() => onMarkRead(n)}
                          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="left">Mark as read</TooltipContent>
                    </Tooltip>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="border-t border-border bg-subtle/40 px-4 py-2.5">
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              void navigate({ to: '/app/$page', params: { page: 'notifications' } });
            }}
            className="inline-flex w-full items-center justify-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            View all notifications
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
