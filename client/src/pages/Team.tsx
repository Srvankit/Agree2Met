import { useState, useEffect, useMemo, useCallback, type FormEvent } from 'react';
import {
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserMinus,
  Users,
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
  UserAvatar,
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
import { organizationsService } from '@/services/organizationsService';
import { isServiceReal } from '@/services/serviceMode';

const ROLE_STYLES: Record<string, string> = {
  OWNER:
    'border-[color-mix(in_oklch,var(--primary),transparent_72%)] bg-[var(--accent)] text-[var(--primary)]',
  ADMIN:
    'border-[color-mix(in_oklch,var(--info),transparent_75%)] bg-[var(--info-bg)] text-[var(--info)]',
  MEMBER: 'border-border bg-subtle text-foreground',
  VIEWER: 'border-border bg-subtle text-muted-foreground',
};

/**
 * Dedicated Organization Team Management workspace (/app/team).
 * Wires full supported invitation lifecycle (invite, resend, revoke) and
 * permission-aware member role updates / removals with ConfirmDialog.
 */
export function Team() {
  const { data, update, toast, user } = useWorkspace() as any;
  const permissions = usePermissions();
  const isOrgReal = isServiceReal('organizations');

  const [members, setMembers] = useState<any[]>([]);
  const [invitations, setInvitations] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('MEMBER');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState('');

  const [resendingId, setResendingId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadTeam = useCallback(async () => {
    if (!isOrgReal) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await organizationsService.getMembers(data.org || undefined);
      setMembers(res.members || []);
      setInvitations(res.invitations || []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load organization members.');
    } finally {
      setLoading(false);
    }
  }, [isOrgReal, data.org]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setInviteError('Enter a valid email address.');
      return;
    }
    setInviteBusy(true);
    setInviteError('');
    try {
      if (isOrgReal) {
        await organizationsService.inviteMember(
          data.org || 'default',
          cleanEmail,
          inviteRole.toUpperCase(),
        );
        toast(`Invitation sent to ${cleanEmail}`);
        await loadTeam();
      } else {
        update((d: any) => ({
          ...d,
          team: [
            ...d.team,
            {
              id: Date.now(),
              name: inviteName.trim() || cleanEmail.split('@')[0],
              email: cleanEmail,
              role: inviteRole,
              status: 'Invited',
            },
          ],
        }));
        toast('Team invitation created (demo)');
      }
      setInviteOpen(false);
      setInviteName('');
      setInviteEmail('');
      setInviteRole('MEMBER');
    } catch (err: any) {
      setInviteError(err?.message || 'Failed to send invitation.');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRoleChange = async (memberId: string | number, nextRole: string) => {
    if (isOrgReal) {
      try {
        await organizationsService.updateMemberRole(
          data.org || 'default',
          String(memberId),
          nextRole.toUpperCase(),
        );
        toast('Member role updated');
        await loadTeam();
      } catch (err: any) {
        toast(err?.message || 'Failed to update member role');
      }
    } else {
      update((d: any) => ({
        ...d,
        team: d.team.map((m: any) => (m.id === memberId ? { ...m, role: nextRole } : m)),
      }));
      toast('Demo role updated');
    }
  };

  const handleResendInvitation = async (invitationId: string, email: string) => {
    setResendingId(invitationId);
    try {
      await organizationsService.resendInvitation(data.org || 'default', invitationId);
      toast(`Invitation resent to ${email}`);
    } catch (err: any) {
      toast(err?.message || 'Failed to resend invitation');
    } finally {
      setResendingId(null);
    }
  };

  const normalizedMembers = useMemo<Array<{ id: string | number; name: string; email: string; role: string; status: string; avatarUrl: string; isSelf: boolean }>>(() => {
    const rawList = isOrgReal ? members : data.team || [];
    return rawList.map((m: any) => {
      const mName =
        m.name ||
        m.user?.profile?.displayName ||
        `${m.user?.profile?.firstName || ''} ${m.user?.profile?.lastName || ''}`.trim() ||
        m.email ||
        m.user?.email ||
        'Team Member';
      const mEmail = m.email || m.user?.email || '';
      const mRole = String(m.role || 'MEMBER').toUpperCase();
      return {
        id: m.id,
        name: mName,
        email: mEmail,
        role: mRole,
        status: m.status || 'Active',
        avatarUrl: m.user?.profile?.avatarUrl || '',
        isSelf: Boolean(user?.email && mEmail.toLowerCase() === String(user.email).toLowerCase()),
      };
    });
  }, [isOrgReal, members, data.team, user?.email]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedMembers.filter((m) => {
      if (roleFilter !== 'ALL' && m.role !== roleFilter) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q);
    });
  }, [normalizedMembers, search, roleFilter]);

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1200px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow="Management"
        title="Team"
        description="Manage organization members, roles, and pending invitations."
        actions={
          permissions.canManage ? (
            <Button
              type="button"
              onClick={() => {
                setInviteError('');
                setInviteOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Invite member
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-subtle/60 px-4 py-2.5 text-xs text-muted-foreground">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
        <span>
          {isOrgReal
            ? `Signed in as ${user?.name || user?.email || 'User'} (${permissions.role}). Server-side organization role checks apply.`
            : 'Demo team permissions apply only to simulated workspace actions.'}
        </span>
      </div>

      {!isOrgReal && (
        <div className="flex items-center gap-2">
          <Label htmlFor="demo-role-preview" className="text-xs text-muted-foreground">
            Preview demo role:
          </Label>
          <select
            id="demo-role-preview"
            value={data.demoRole}
            onChange={(e) => update((d: any) => ({ ...d, demoRole: e.target.value }))}
            className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
          >
            {['Owner', 'Admin', 'Member', 'Viewer'].map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter members by role"
          className="inline-flex w-fit flex-wrap items-center rounded-lg border border-border bg-subtle p-1"
        >
          {['ALL', 'OWNER', 'ADMIN', 'MEMBER', 'VIEWER'].map((r) => {
            const active = roleFilter === r;
            return (
              <button
                key={r}
                type="button"
                aria-pressed={active}
                onClick={() => setRoleFilter(r)}
                className={
                  active
                    ? 'rounded-md bg-surface px-2.5 py-1 text-xs font-medium text-foreground shadow-[var(--shadow-xs)]'
                    : 'rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                }
              >
                {r === 'ALL' ? 'All roles' : r}
              </button>
            );
          })}
        </div>

        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch('')}
          placeholder="Search members…"
          aria-label="Search team members"
          containerClassName="w-full sm:max-w-xs"
        />
      </div>

      {/* Members List */}
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between border-b border-border bg-subtle/40 px-5 py-3">
          <h2 className="text-[13px] font-semibold text-foreground">
            Members ({filteredMembers.length})
          </h2>
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
          </div>
        ) : errorMsg ? (
          <div className="p-5">
            <ErrorState title="Unable to load team members" message={errorMsg} onRetry={loadTeam} />
          </div>
        ) : filteredMembers.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="No matching members"
            description="Try adjusting your search or role filter."
          />
        ) : (
          <div className="divide-y divide-border">
            {filteredMembers.map((member) => {
              const isOwner = member.role === 'OWNER';
              const canEditMember = permissions.canManage && !isOwner && !member.isSelf;
              return (
                <div
                  key={member.id}
                  className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar name={member.name} src={member.avatarUrl} size="md" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[14px] font-semibold text-foreground">
                          {member.name}
                        </p>
                        {member.isSelf && (
                          <span className="rounded bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            You
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {member.email} · {member.status}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canEditMember ? (
                      <select
                        aria-label={`Role for ${member.name}`}
                        value={member.role}
                        onChange={(e) => handleRoleChange(member.id, e.target.value)}
                        className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="MEMBER">MEMBER</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>
                    ) : (
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${ROLE_STYLES[member.role] || ROLE_STYLES['MEMBER']}`}
                      >
                        {member.role}
                      </span>
                    )}

                    {canEditMember && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-[var(--danger)]"
                        aria-label={`Remove ${member.name}`}
                        onClick={() =>
                          setConfirmAction({
                            title: 'Remove team member?',
                            description: `Remove ${member.name} from this organization? They will lose access immediately.`,
                            confirmLabel: 'Remove member',
                            onConfirm: async () => {
                              if (isOrgReal) {
                                await organizationsService.removeMember(
                                  data.org || 'default',
                                  String(member.id),
                                );
                                await loadTeam();
                              } else {
                                update((d: any) => ({
                                  ...d,
                                  team: d.team.filter((m: any) => m.id !== member.id),
                                }));
                              }
                              toast('Member removed');
                            },
                          })
                        }
                      >
                        <UserMinus className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pending Invitations */}
      {isOrgReal && (
        <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
          <div className="flex items-center justify-between border-b border-border bg-subtle/40 px-5 py-3">
            <h2 className="text-[13px] font-semibold text-foreground">
              Pending invitations ({invitations.length})
            </h2>
          </div>

          {invitations.length === 0 ? (
            <EmptyState
              compact
              icon={<Mail className="h-5 w-5" aria-hidden="true" />}
              title="No pending invitations"
              description="Invited teammates who have not yet accepted appear here."
            />
          ) : (
            <div className="divide-y divide-border">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar name={inv.email} size="md" />
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium text-foreground">
                        {inv.email}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Invited as {inv.role}
                        {inv.expiresAt
                          ? ` · Expires ${new Date(inv.expiresAt).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${ROLE_STYLES[String(inv.role || '').toUpperCase()] || ROLE_STYLES['MEMBER']}`}
                    >
                      {inv.role}
                    </span>
                    {permissions.canManage && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={resendingId === inv.id}
                          onClick={() => handleResendInvitation(inv.id, inv.email)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          {resendingId === inv.id ? 'Sending…' : 'Resend'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-[var(--danger)]"
                          aria-label={`Revoke invitation for ${inv.email}`}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Revoke invitation?',
                              description: `Revoke the pending invitation sent to ${inv.email}? The invite link will stop working.`,
                              confirmLabel: 'Revoke invitation',
                              onConfirm: async () => {
                                await organizationsService.revokeInvitation(
                                  data.org || 'default',
                                  inv.id,
                                );
                                await loadTeam();
                                toast('Invitation revoked');
                              },
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Invite member dialog */}
      <Dialog open={inviteOpen} onOpenChange={(next) => !inviteBusy && setInviteOpen(next)}>
        <DialogContent className="bg-surface border-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite team member</DialogTitle>
            <DialogDescription>
              {isOrgReal
                ? 'Send an email invitation link to join this organization.'
                : 'Creates a simulated invitation inside the demo workspace.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleInvite} className="space-y-4">
            {inviteError && (
              <div
                role="alert"
                className="rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
              >
                {inviteError}
              </div>
            )}
            {!isOrgReal && (
              <div className="space-y-1.5">
                <Label htmlFor="invite-name-input">Full name</Label>
                <Input
                  id="invite-name-input"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Jordan Lee"
                  className="bg-surface"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="invite-email-input">Email address</Label>
              <Input
                id="invite-email-input"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                className="bg-surface"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-role-select">Role</Label>
              <select
                id="invite-role-select"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                className="flex h-9 w-full rounded-md border border-border bg-surface px-3 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <option value="ADMIN">Admin — manage settings, members &amp; agreements</option>
                <option value="MEMBER">Member — create, edit &amp; send agreements</option>
                <option value="VIEWER">Viewer — read-only workspace access</option>
              </select>
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={inviteBusy}
                onClick={() => setInviteOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={inviteBusy || !inviteEmail.trim()}>
                {inviteBusy ? 'Sending…' : 'Send invitation'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => {
          if (!open && !confirmBusy) setConfirmAction(null);
        }}
        title={confirmAction?.title || ''}
        description={confirmAction?.description || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Confirm'}
        variant="destructive"
        loading={confirmBusy}
        onConfirm={async () => {
          if (!confirmAction) return;
          setConfirmBusy(true);
          try {
            await confirmAction.onConfirm();
          } catch (err: any) {
            toast(err?.message || 'Action failed');
          } finally {
            setConfirmBusy(false);
            setConfirmAction(null);
          }
        }}
      />
    </main>
  );
}
