import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  List,
  Plus,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { usePermissions } from '@/hooks/usePermissions';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  SearchInput,
  Skeleton,
  StatusBadge,
} from '@/components/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AgreementLink } from '@/components/demo/Shell';
import { dashboardService } from '@/services/dashboardService';
import { remindersService } from '@/services/remindersService';
import { agreementsService } from '@/services/agreementsService';
import { isServiceReal } from '@/services/serviceMode';
import { dateLabel } from '@/services/mock';

interface DeadlineEvent {
  id: string;
  rawReminderId?: string;
  kind: 'EXPIRATION' | 'REMINDER';
  agreementId: string;
  title: string;
  dateKey: string;
  subtitle: string;
  status: string;
  isAuto?: boolean;
  isOverdue: boolean;
}

type KindFilter = 'ALL' | 'EXPIRATION' | 'REMINDER';

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Dedicated Deadlines & Reminders workspace (/app/deadlines).
 * Clearly separates agreement expiration dates from scheduled reminders.
 * Zero invented recurring rules or external calendar sync claims.
 */
export function Deadlines() {
  const { data, toast, user } = useWorkspace() as any;
  const permissions = usePermissions();

  const isDashboardReal = isServiceReal('dashboard');
  const isRealSession = Boolean(user && user.id !== 'usr-demo-01');
  const isRemindersReal = isRealSession && remindersService.isReal();
  const isRealFeed = isRemindersReal || (isDashboardReal && isRealSession);

  const [view, setView] = useState<'Calendar' | 'List'>('Calendar');
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [kindFilter, setKindFilter] = useState<KindFilter>('ALL');
  const [search, setSearch] = useState('');

  const [realDeadlines, setRealDeadlines] = useState<any[]>([]);
  const [realReminders, setRealReminders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [cancelTarget, setCancelTarget] = useState<DeadlineEvent | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [agreementsOptions, setAgreementsOptions] = useState<any[]>([]);
  const [newAgreementId, setNewAgreementId] = useState('');
  const [newRecipientType, setNewRecipientType] = useState<'SIGNER' | 'CREATOR'>('SIGNER');
  const [newScheduledFor, setNewScheduledFor] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');

  const loadData = useCallback(async () => {
    if (!isRealFeed) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const monthStart = new Date(Date.UTC(year, month, 1)).toISOString();
      const monthEnd = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59)).toISOString();
      const [dlRes, remRes] = await Promise.all([
        isDashboardReal && isRealSession
          ? dashboardService.getDeadlines(90, data.org)
          : Promise.resolve([]),
        isRemindersReal
          ? remindersService.listOrgReminders({ from: monthStart, to: monthEnd }, data.org)
          : Promise.resolve([]),
      ]);
      setRealDeadlines(Array.isArray(dlRes) ? dlRes : []);
      setRealReminders(Array.isArray(remRes) ? remRes : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load deadlines and reminders.');
    } finally {
      setLoading(false);
    }
  }, [isRealFeed, isDashboardReal, isRemindersReal, isRealSession, year, month, data.org]);

  useEffect(() => {
    setRealDeadlines([]);
    setRealReminders([]);
    loadData();
  }, [loadData]);

  const openCreateReminder = async () => {
    setCreateError('');
    setNewMessage('');
    setNewScheduledFor('');
    setCreateOpen(true);
    if (isRealSession && agreementsOptions.length === 0) {
      try {
        const res = await agreementsService.getAgreements({ limit: 40 }, data.org);
        const list = (res as any)?.agreements || (res as any)?.items || (res as any)?.data || [];
        setAgreementsOptions(list);
        if (list[0]?.id) setNewAgreementId(list[0].id);
      } catch {
        setAgreementsOptions([]);
      }
    }
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgreementId || !newScheduledFor) {
      setCreateError('Select an agreement and scheduled date/time.');
      return;
    }
    setCreateBusy(true);
    setCreateError('');
    try {
      await remindersService.createAgreementReminder(
        newAgreementId,
        {
          recipientType: newRecipientType,
          scheduledFor: new Date(newScheduledFor).toISOString(),
          ...(newMessage.trim() ? { message: newMessage.trim() } : {}),
        },
        data.org,
      );
      setCreateOpen(false);
      toast('Reminder scheduled');
      await loadData();
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to schedule reminder.');
    } finally {
      setCreateBusy(false);
    }
  };

  const handleCancelReminder = async () => {
    if (!cancelTarget?.rawReminderId) return;
    setCancelBusy(true);
    try {
      await remindersService.cancelReminder(cancelTarget.rawReminderId, data.org);
      setCancelTarget(null);
      toast('Reminder cancelled');
      await loadData();
    } catch (err: any) {
      setCancelTarget(null);
      toast(err?.message || 'Failed to cancel reminder.');
    } finally {
      setCancelBusy(false);
    }
  };

  const demoRows = (data?.agreements || []).filter((a: any) => a.org === data.org && !a.archived);
  const today = todayKey();

  const allEvents: DeadlineEvent[] = useMemo(() => {
    if (isRealFeed) {
      return [
        ...realDeadlines.map((d) => {
          const dk = String(d.expirationDate || '').slice(0, 10);
          return {
            id: `dl-${d.id}`,
            kind: 'EXPIRATION' as const,
            agreementId: d.id,
            title: d.title,
            dateKey: dk,
            subtitle: `${d.referenceNumber || ''} · Expiration`.trim(),
            status: d.status,
            isOverdue: Boolean(dk && dk < today && d.status !== 'COMPLETED'),
          };
        }),
        ...realReminders.map((r) => {
          const dk = String(r.scheduledFor || '').slice(0, 10);
          return {
            id: `rem-${r.id}`,
            rawReminderId: r.id,
            kind: 'REMINDER' as const,
            agreementId: r.agreementId,
            title: `${r.agreement?.title || 'Reminder'} (${r.recipientName})`,
            dateKey: dk,
            subtitle: `${r.isAuto ? 'Auto' : 'Manual'} reminder · ${r.status}`,
            status: r.status,
            isAuto: Boolean(r.isAuto),
            isOverdue: Boolean(dk && dk < today && r.status === 'PENDING'),
          };
        }),
      ];
    }
    return demoRows.map((a: any) => ({
      id: a.id,
      kind: 'EXPIRATION' as const,
      agreementId: a.id,
      title: a.title,
      dateKey: a.deadline || '',
      subtitle: a.client || 'Demo counterparty',
      status: a.status,
      isOverdue: Boolean(a.deadline && a.deadline < today && a.status !== 'Completed'),
    }));
  }, [isRealFeed, realDeadlines, realReminders, demoRows, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEvents
      .filter((ev) => {
        if (kindFilter !== 'ALL' && ev.kind !== kindFilter) return false;
        if (!q) return true;
        return (
          ev.title.toLowerCase().includes(q) ||
          ev.subtitle.toLowerCase().includes(q) ||
          ev.dateKey.includes(q)
        );
      })
      .sort((a, b) => (a.dateKey || '').localeCompare(b.dateKey || ''));
  }, [allEvents, kindFilter, search]);

  const expirationCount = allEvents.filter((e) => e.kind === 'EXPIRATION').length;
  const pendingReminderCount = allEvents.filter(
    (e) => e.kind === 'REMINDER' && e.status === 'PENDING',
  ).length;

  const moveMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setMonth(next.getMonth());
    setYear(next.getFullYear());
  };

  const monthLabel = new Date(year, month).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const firstDayOffset = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow="Schedule"
        title="Deadlines"
        description="Track agreement expirations and scheduled reminders across your workspace."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isRemindersReal && permissions.canWrite && (
              <Button type="button" size="sm" onClick={openCreateReminder}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New reminder
              </Button>
            )}
            <div
              role="group"
              aria-label="Switch deadline view"
              className="inline-flex items-center rounded-lg border border-border bg-subtle p-1"
            >
              {(['Calendar', 'List'] as const).map((v) => {
                const active = view === v;
                const Icon = v === 'Calendar' ? CalendarDays : List;
                return (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setView(v)}
                    className={
                      active
                        ? 'inline-flex items-center gap-1.5 rounded-md bg-surface px-2.5 py-1 text-xs font-medium text-foreground shadow-[var(--shadow-xs)]'
                        : 'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                    }
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {v}
                  </button>
                );
              })}
            </div>
          </div>
        }
      />

      {/* Current-view counts (honestly labelled — never presented as org-wide totals) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface px-4 py-3.5 shadow-[var(--shadow-xs)]">
          <p className="text-xs font-medium text-muted-foreground">Expirations in view</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {expirationCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface px-4 py-3.5 shadow-[var(--shadow-xs)]">
          <p className="text-xs font-medium text-muted-foreground">Pending reminders ({monthLabel})</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {pendingReminderCount}
          </p>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-3.5 shadow-[var(--shadow-xs)]">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Active month</p>
            <p className="mt-1 text-[15px] font-semibold text-foreground">{monthLabel}</p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label="Previous month"
              onClick={() => moveMonth(-1)}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label="Next month"
              onClick={() => moveMonth(1)}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter by deadline type"
          className="inline-flex w-fit items-center rounded-lg border border-border bg-subtle p-1"
        >
          {(
            [
              { value: 'ALL', label: 'All events' },
              { value: 'EXPIRATION', label: 'Expirations' },
              { value: 'REMINDER', label: 'Reminders' },
            ] as const
          ).map((item) => {
            const active = kindFilter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={active}
                onClick={() => setKindFilter(item.value)}
                className={
                  active
                    ? 'rounded-md bg-surface px-3 py-1.5 text-xs font-medium text-foreground shadow-[var(--shadow-xs)]'
                    : 'rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground'
                }
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch('')}
          placeholder="Search agreements or reminders…"
          aria-label="Search deadlines"
          containerClassName="w-full sm:max-w-xs"
        />
      </div>

      {loading ? (
        <Skeleton className="h-[360px] w-full rounded-xl" />
      ) : errorMsg ? (
        <ErrorState title="Unable to load deadlines" message={errorMsg} onRetry={loadData} />
      ) : view === 'Calendar' ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
          <div className="grid min-w-[680px] grid-cols-7 border-b border-border bg-subtle/50">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div
                key={d}
                className="px-3 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                {d}
              </div>
            ))}
          </div>
          <div className="grid min-w-[680px] grid-cols-7">
            {Array.from({ length: firstDayOffset }, (_, i) => (
              <div
                key={`blank-${i}`}
                className="min-h-[104px] border-b border-r border-border bg-subtle/25 p-2"
              />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = i + 1;
              const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const isToday = key === today;
              const dayEvents = filtered.filter((ev) => ev.dateKey === key);
              return (
                <div
                  key={key}
                  className={`min-h-[104px] border-b border-r border-border p-2 space-y-1.5 ${isToday ? 'bg-[var(--accent)]/40' : 'bg-surface'}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums ${
                        isToday
                          ? 'bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]'
                          : 'text-foreground'
                      }`}
                    >
                      {day}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {dayEvents.map((ev) => (
                      <AgreementLink
                        key={ev.id}
                        id={ev.agreementId}
                        title={ev.title}
                        className={`block truncate rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                          ev.kind === 'REMINDER'
                            ? 'border-[color-mix(in_oklch,var(--info),transparent_75%)] bg-[var(--info-bg)] text-[var(--info)]'
                            : ev.isOverdue
                              ? 'border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] text-[var(--danger)]'
                              : 'border-[color-mix(in_oklch,var(--primary),transparent_78%)] bg-[var(--accent)] text-[var(--primary)]'
                        }`}
                      >
                        {ev.title}
                      </AgreementLink>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
          <EmptyState
            icon={<Clock className="h-5 w-5" aria-hidden="true" />}
            title="No upcoming deadlines or reminders"
            description="Scheduled reminders and expiring agreements matching your filters appear here."
          />
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
          {filtered.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                    ev.kind === 'REMINDER'
                      ? 'border-border bg-[var(--info-bg)] text-[var(--info)]'
                      : ev.isOverdue
                        ? 'border-border bg-[var(--danger-bg)] text-[var(--danger)]'
                        : 'border-border bg-[var(--accent)] text-[var(--primary)]'
                  }`}
                >
                  {ev.kind === 'REMINDER' ? (
                    <Bell className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <AgreementLink
                    id={ev.agreementId}
                    className="block truncate text-[14px] font-semibold text-foreground hover:text-[var(--primary)]"
                  >
                    {ev.title}
                  </AgreementLink>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {ev.dateKey ? dateLabel(ev.dateKey) : 'Scheduled'} · {ev.subtitle}
                    {ev.isOverdue && (
                      <span className="ml-2 font-medium text-[var(--danger)]">Overdue</span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <StatusBadge status={ev.status} size="sm" />
                {ev.kind === 'REMINDER' &&
                  ev.status === 'PENDING' &&
                  ev.rawReminderId &&
                  permissions.canWrite && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-[var(--danger)]"
                      aria-label={`Cancel reminder for ${ev.title}`}
                      onClick={() => setCancelTarget(ev)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                <AgreementLink
                  id={ev.agreementId}
                  className="text-xs font-medium text-[var(--primary)] hover:underline"
                >
                  Open →
                </AgreementLink>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Cancel reminder confirmation */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open && !cancelBusy) setCancelTarget(null);
        }}
        title="Cancel scheduled reminder?"
        description={
          cancelTarget
            ? `Cancel the pending reminder for "${cancelTarget.title}"? No email will be sent.`
            : ''
        }
        confirmLabel="Cancel reminder"
        variant="destructive"
        loading={cancelBusy}
        onConfirm={handleCancelReminder}
      />

      {/* Schedule manual reminder dialog */}
      <Dialog open={createOpen} onOpenChange={(next) => !createBusy && setCreateOpen(next)}>
        <DialogContent className="bg-surface border-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule reminder</DialogTitle>
            <DialogDescription>
              Send a one-time email reminder linked to an active agreement.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateReminder} className="space-y-4">
            {createError && (
              <p role="alert" className="text-xs font-medium text-[var(--danger)]">
                {createError}
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="rem-agreement-select">Agreement</Label>
              <select
                id="rem-agreement-select"
                required
                value={newAgreementId}
                onChange={(e) => setNewAgreementId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-border bg-surface px-3 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <option value="">Select agreement…</option>
                {agreementsOptions.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.referenceNumber ? `${ag.referenceNumber} · ` : ''}
                    {ag.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rem-recipient-select">Recipient</Label>
              <select
                id="rem-recipient-select"
                value={newRecipientType}
                onChange={(e) => setNewRecipientType(e.target.value as 'SIGNER' | 'CREATOR')}
                className="flex h-9 w-full rounded-md border border-border bg-surface px-3 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <option value="SIGNER">Pending signer(s)</option>
                <option value="CREATOR">Agreement creator</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rem-date-input">Send date &amp; time</Label>
              <Input
                id="rem-date-input"
                type="datetime-local"
                required
                value={newScheduledFor}
                onChange={(e) => setNewScheduledFor(e.target.value)}
                className="bg-surface"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rem-msg-input">Optional note</Label>
              <Textarea
                id="rem-msg-input"
                rows={3}
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder="Friendly nudge to review and sign before deadline."
                className="bg-surface"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={createBusy}
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createBusy || !newAgreementId || !newScheduledFor}>
                {createBusy ? 'Scheduling…' : 'Schedule reminder'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
