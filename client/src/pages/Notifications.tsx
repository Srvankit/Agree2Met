import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  MailOpen,
  PenLine,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import {
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
} from '@/components/shared';
import { AgreementLink } from '@/components/demo/Shell';
import { notificationsService } from '@/services/notificationsService';

const EVENT_ICONS: Record<string, typeof Bell> = {
  AGREEMENT_SIGNED: PenLine,
  AGREEMENT_COMPLETED: CheckCircle2,
  INVITATION_VIEWED: Eye,
  AGREEMENT_EXPIRING_SOON: Clock,
  REMINDER_SENT: Bell,
};

function isSafeInternalPath(path?: string | null): path is string {
  return Boolean(path && path.startsWith('/') && !path.startsWith('//'));
}

/**
 * Dedicated Notification Centre (/app/notifications).
 * Synchronizes unread counts cleanly with AppShell bell via `agree2met:notifications-changed`.
 * Validates internal deep links to prevent open redirects.
 */
export function Notifications() {
  const { data, update, toast, user } = useWorkspace() as any;
  const navigate = useNavigate();

  const isNotificationsReal = Boolean(
    user && user.id !== 'usr-demo-01' && notificationsService.isReal(),
  );

  const [tab, setTab] = useState<'All' | 'Unread'>('All');
  const [eventFilter, setEventFilter] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadNotifications = useCallback(
    async (cursor: string | null = null, append = false) => {
      if (!isNotificationsReal) return;
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await notificationsService.list(
          {
            ...(tab === 'Unread' ? { unreadOnly: true } : {}),
            ...(eventFilter ? { eventType: eventFilter } : {}),
            ...(cursor ? { cursor } : {}),
            limit: 20,
          },
          data.org,
        );
        setItems((prev) => (append ? [...prev, ...(res.items || [])] : res.items || []));
        setNextCursor(res.nextCursor || null);
        setHasMore(Boolean(res.hasMore));
      } catch (err: any) {
        setErrorMsg(err?.message || 'Unable to load notifications.');
      } finally {
        setLoading(false);
      }
    },
    [isNotificationsReal, tab, eventFilter, data.org],
  );

  useEffect(() => {
    setItems([]);
    setNextCursor(null);
    setHasMore(false);
    loadNotifications(null, false);
  }, [loadNotifications]);

  const handleMarkAllRead = async () => {
    if (isNotificationsReal) {
      try {
        await notificationsService.markAllRead(data.org);
        setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
        window.dispatchEvent(new Event('agree2met:notifications-changed'));
        toast('All notifications marked read');
      } catch (err: any) {
        toast(err?.message || 'Failed to mark notifications read');
      }
      return;
    }
    update((d: any) => ({
      ...d,
      notifications: d.notifications.map((n: any) => ({ ...n, read: true })),
    }));
    toast('All notifications marked read');
  };

  const demoList = (data?.notifications || []).filter(
    (n: any) => tab === 'All' || !n.read,
  );

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1120px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description="Updates that keep every signer and teammate aligned."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={handleMarkAllRead}>
            <Check className="h-4 w-4" aria-hidden="true" />
            Mark all read
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter notifications by read state"
          className="inline-flex w-fit items-center rounded-lg border border-border bg-subtle p-1"
        >
          {(['All', 'Unread'] as const).map((t) => {
            const active = tab === t;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(t)}
                className={
                  active
                    ? 'rounded-md bg-surface px-3 py-1.5 text-xs font-medium text-foreground shadow-[var(--shadow-xs)]'
                    : 'rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground'
                }
              >
                {t}
              </button>
            );
          })}
        </div>

        {isNotificationsReal && (
          <select
            aria-label="Filter notifications by event"
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            className="h-9 rounded-md border border-border bg-surface px-3 text-[13px] text-foreground shadow-[var(--shadow-xs)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:w-56"
          >
            <option value="">All events</option>
            <option value="AGREEMENT_SIGNED">Signatures recorded</option>
            <option value="AGREEMENT_COMPLETED">Agreements completed</option>
            <option value="INVITATION_VIEWED">Invitation viewed</option>
            <option value="AGREEMENT_EXPIRING_SOON">Expiring soon</option>
            <option value="REMINDER_SENT">Reminders sent</option>
          </select>
        )}
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
        {isNotificationsReal ? (
          loading && items.length === 0 ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </div>
          ) : errorMsg ? (
            <div className="p-5">
              <ErrorState
                title="Unable to load notifications"
                message={errorMsg}
                onRetry={() => loadNotifications(null, false)}
              />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<MailOpen className="h-5 w-5" aria-hidden="true" />}
              title="You’re all caught up"
              description="No notifications match this filter."
            />
          ) : (
            <div className="divide-y divide-border">
              {items.map((n) => {
                const Icon = EVENT_ICONS[n.eventType] || Bell;
                const safeLink = isSafeInternalPath(n.linkPath);
                return (
                  <article
                    key={n.id}
                    className={`flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-start sm:justify-between ${
                      !n.isRead
                        ? 'border-l-2 border-l-[var(--primary)] bg-[var(--accent)]/35'
                        : 'bg-surface'
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-subtle text-[var(--primary)]">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        {safeLink ? (
                          <a
                            href={n.linkPath}
                            onClick={(e) => {
                              e.preventDefault();
                              navigate({ to: n.linkPath as any });
                            }}
                            className="block text-[14px] font-semibold text-foreground hover:text-[var(--primary)]"
                          >
                            {n.title}
                          </a>
                        ) : (
                          <h2 className="text-[14px] font-semibold text-foreground">{n.title}</h2>
                        )}
                        <p className="text-[13px] leading-relaxed text-muted-foreground">
                          {n.body}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {n.eventType} · {new Date(n.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          try {
                            if (n.isRead) {
                              await notificationsService.markUnread(n.id, data.org);
                            } else {
                              await notificationsService.markRead(n.id, data.org);
                            }
                            setItems((prev) =>
                              prev.map((x) => (x.id === n.id ? { ...x, isRead: !x.isRead } : x)),
                            );
                            window.dispatchEvent(new Event('agree2met:notifications-changed'));
                          } catch (err: any) {
                            toast(err?.message || 'Action failed');
                          }
                        }}
                      >
                        {n.isRead ? 'Mark unread' : 'Mark read'}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-[var(--danger)]"
                        aria-label="Delete notification"
                        onClick={async () => {
                          try {
                            await notificationsService.remove(n.id, data.org);
                            setItems((prev) => prev.filter((x) => x.id !== n.id));
                            window.dispatchEvent(new Event('agree2met:notifications-changed'));
                            toast('Notification removed');
                          } catch (err: any) {
                            toast(err?.message || 'Delete failed');
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </article>
                );
              })}

              {hasMore && nextCursor && (
                <div className="flex justify-center p-4">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={loading}
                    onClick={() => loadNotifications(nextCursor, true)}
                  >
                    {loading ? 'Loading…' : 'Load more'}
                  </Button>
                </div>
              )}
            </div>
          )
        ) : demoList.length === 0 ? (
          <EmptyState
            icon={<MailOpen className="h-5 w-5" aria-hidden="true" />}
            title="You’re all caught up"
            description="No unread notifications."
          />
        ) : (
          <div className="divide-y divide-border">
            {demoList.map((n: any) => (
              <article
                key={n.id}
                className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between ${
                  !n.read ? 'border-l-2 border-l-[var(--primary)] bg-[var(--accent)]/35' : ''
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-subtle text-[var(--primary)]">
                    <Bell className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    {n.agreement ? (
                      <AgreementLink
                        id={n.agreement}
                        className="block text-[14px] font-semibold text-foreground hover:text-[var(--primary)]"
                      >
                        {n.title}
                      </AgreementLink>
                    ) : (
                      <h2 className="text-[14px] font-semibold text-foreground">{n.title}</h2>
                    )}
                    <p className="text-[13px] text-muted-foreground">{n.text}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    update((d: any) => ({
                      ...d,
                      notifications: d.notifications.map((x: any) =>
                        x.id === n.id ? { ...x, read: !x.read } : x,
                      ),
                    }))
                  }
                >
                  {n.read ? 'Mark unread' : 'Mark read'}
                </Button>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
