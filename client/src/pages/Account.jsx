import { useState, useEffect, useRef } from 'react';
import {
  Camera,
  KeyRound,
  LogOut,
  Monitor,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { deleteAccount } from '@/services/account.functions';
import { userService } from '@/services/userService';
import { authService } from '@/services/authService';
import { useWorkspace } from '@/context/Workspace';
import { isRealMode } from '@/services/serviceMode';
import {
  Button,
  ConfirmDialog,
  PageHeader,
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

/**
 * Dedicated Personal Account & Security experience (/account).
 * Persists strictly to /api/v1/users/* and /api/v1/auth/sessions in real mode
 * (never writes real profile data to demo localStorage).
 */
export function Account() {
  const { user, profile, setProfile, update, toast, logout } = useWorkspace();
  const fileInputRef = useRef(null);
  const real = isRealMode();

  const [name, setName] = useState(profile?.display_name ?? user?.name ?? '');
  const [profileEmail, setProfileEmail] = useState(user?.email ?? '');
  const [avatar, setAvatar] = useState(profile?.avatar_url ?? '');
  const [currentPassword, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [openDelete, setOpenDelete] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [identities, setIdentities] = useState(null);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(false);

  const loadIdentities = async () => {
    if (!real) return;
    try {
      const [idRes, cfgRes] = await Promise.all([
        authService.getIdentities().catch(() => null),
        authService.getRegistrationConfig().catch(() => null),
      ]);
      if (idRes) setIdentities(idRes);
      if (cfgRes) setGoogleOAuthEnabled(Boolean(cfgRes.googleOAuthEnabled));
    } catch {
      // Optional section gracefully ignored if unavailable
    }
  };

  const loadSessions = async () => {
    setSessionsLoading(true);
    try {
      const res = await authService.getSessions();
      setSessions(res?.sessions || []);
    } catch {
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    loadSessions();
    loadIdentities();
    async function loadRealProfile() {
      try {
        const res = await userService.getProfile();
        if (!active || !res) return;
        const p = res.profile || res;
        const displayName =
          p?.displayName ||
          (p?.firstName ? `${p.firstName} ${p.lastName || ''}`.trim() : user?.name || '');
        const avatarUrl = p?.avatarUrl || '';
        setName(displayName);
        if (res.user?.email) setProfileEmail(res.user.email);
        setAvatar(avatarUrl);
        setProfile({ display_name: displayName, avatar_url: avatarUrl });
      } catch {
        if (active && profile) {
          setName(profile.display_name ?? user?.name ?? '');
          setAvatar(profile.avatar_url ?? '');
        }
      }
    }
    loadRealProfile();
    return () => {
      active = false;
    };
  }, []);

  async function handleAvatarUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Avatar must be an image (PNG, JPEG, or WebP).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Avatar file size must be less than 2 MB.');
      return;
    }

    setUploadingAvatar(true);
    setError('');
    try {
      const res = await userService.uploadAvatar(file);
      const newAvatarUrl = res.avatarUrl || res.avatar_url || '';
      setAvatar(newAvatarUrl);
      setProfile((prev) => ({ ...(prev || {}), avatar_url: newAvatarUrl }));
      toast('Avatar updated successfully');
    } catch (err) {
      setError(err?.message || 'Failed to upload avatar.');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function saveProfile(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const parts = name.trim().split(/\s+/);
      const firstName = parts[0] || name.trim();
      const lastName = parts.slice(1).join(' ') || undefined;

      await userService.updateProfile({
        displayName: name.trim(),
        firstName,
        ...(lastName ? { lastName } : {}),
      });

      // Only mirror into demo store when NOT running in real mode
      if (!real) {
        update((d) => ({
          ...d,
          profile: { ...(d?.profile || {}), name: name.trim() },
        }));
      }
      setProfile({ display_name: name.trim(), avatar_url: avatar || '' });
      toast('Your profile has been saved');
    } catch (err) {
      setError(err?.message || 'Failed to save profile.');
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (password.length < 10) {
        throw new Error('New password must be at least 10 characters long.');
      }
      await userService.changePassword(currentPassword, password);
      setPassword('');
      setCurrent('');
      toast('Password changed successfully');
    } catch (err) {
      setError(err?.message || 'Failed to change password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1120px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow="Account"
        title="Your account"
        description="Manage your personal Agree2Met profile, password, and active browser sessions."
        actions={
          <Button type="button" variant="outline" onClick={logout}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </Button>
        }
      />

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] px-4 py-3 text-[13px] font-medium text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Profile Card */}
        <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
          <div className="border-b border-border bg-subtle/40 px-5 py-3.5">
            <h2 className="text-[14px] font-semibold text-foreground">Account profile</h2>
          </div>
          <form onSubmit={saveProfile} className="space-y-4 p-5">
            <div className="flex items-center gap-4">
              <UserAvatar name={name || user?.email || 'User'} src={avatar} size="lg" />
              <div className="space-y-1.5">
                {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
                  <p className="text-xs text-muted-foreground">
                    Avatar uploads are disabled in the public demonstration.
                  </p>
                ) : (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleAvatarUpload}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingAvatar}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      {uploadingAvatar ? 'Uploading…' : 'Upload photo'}
                    </Button>
                    <p className="text-[11px] text-muted-foreground">PNG, JPEG, or WebP · Max 2 MB</p>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="account-display-name">Display name</Label>
              <Input
                id="account-display-name"
                value={name}
                required
                onChange={(e) => setName(e.target.value)}
                className="bg-surface"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="account-email">Email</Label>
              <Input
                id="account-email"
                value={real ? (user?.email || profileEmail || '') : (user?.email || profileEmail || 'alex@agree2met.com')}
                readOnly
                className="bg-subtle/60 text-muted-foreground"
              />
            </div>

            <div className="pt-1">
              <Button type="submit" disabled={busy}>
                Save profile
              </Button>
            </div>
          </form>
        </section>

        {/* Password Card */}
        <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
          <div className="flex items-center gap-2 border-b border-border bg-subtle/40 px-5 py-3.5">
            <KeyRound className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-foreground">Change password</h2>
          </div>
          <form onSubmit={changePassword} className="space-y-4 p-5">
            <div className="space-y-1.5">
              <Label htmlFor="current-password-input">Current password</Label>
              <Input
                id="current-password-input"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrent(e.target.value)}
                className="bg-surface"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-password-input">New password</Label>
              <Input
                id="new-password-input"
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-surface"
              />
              <p className="text-[11px] text-muted-foreground">Minimum 10 characters.</p>
            </div>
            <div className="pt-1">
              <Button type="submit" variant="outline" disabled={busy}>
                Update password
              </Button>
            </div>
          </form>
        </section>
      </div>

      {/* Active Sessions */}
      {real && identities && (
        <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
          <div className="flex items-center justify-between border-b border-border bg-subtle/40 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-foreground">Linked sign-in methods</h2>
            </div>
          </div>
          <div className="divide-y divide-border">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[13px]">
              <div>
                <p className="font-semibold text-foreground">Email &amp; password</p>
                <p className="text-xs text-muted-foreground">
                  {identities.hasPassword ? 'Configured' : 'Not set yet'}
                </p>
              </div>
              <span className="text-xs font-medium text-muted-foreground">
                {identities.hasPassword ? 'Active' : 'Optional'}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[13px]">
              <div>
                <p className="font-semibold text-foreground">Google account</p>
                <p className="text-xs text-muted-foreground">
                  {identities.identities?.some((i) => i.provider === 'GOOGLE')
                    ? `Linked (${identities.identities.find((i) => i.provider === 'GOOGLE')?.providerEmail})`
                    : 'Not linked'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {googleOAuthEnabled && !identities.identities?.some((i) => i.provider === 'GOOGLE') && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      try {
                        const res = await authService.startGoogleLink();
                        window.location.href = res.authUrl;
                      } catch (err) {
                        setError(err?.message || 'Could not start Google account linking.');
                      }
                    }}
                  >
                    Link Google
                  </Button>
                )}
                {identities.identities?.some((i) => i.provider === 'GOOGLE') && identities.hasPassword && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-[var(--danger)] hover:text-[var(--danger)]"
                    onClick={async () => {
                      try {
                        await authService.unlinkGoogle();
                        toast('Google account unlinked');
                        await loadIdentities();
                      } catch (err) {
                        setError(err?.message || 'Could not unlink Google account.');
                      }
                    }}
                  >
                    Unlink Google
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between border-b border-border bg-subtle/40 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-foreground">Active sessions</h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={sessionsLoading}
            onClick={loadSessions}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {sessionsLoading ? 'Loading…' : 'Refresh'}
          </Button>
        </div>

        <div className="divide-y divide-border">
          {sessions.length === 0 ? (
            <p className="px-5 py-6 text-[13px] text-muted-foreground">
              No active sessions found.
            </p>
          ) : (
            sessions.map((sess) => (
              <div
                key={sess.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-[13px] font-semibold text-foreground">
                      {sess.userAgent || 'Browser session'}
                    </p>
                    {sess.isCurrent && (
                      <span className="rounded border border-[color-mix(in_oklch,var(--success),transparent_72%)] bg-[var(--success-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                        Current session
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    IP: {sess.ipAddress || 'unknown'} · Started{' '}
                    {sess.createdAt ? new Date(sess.createdAt).toLocaleString() : 'recently'}
                  </p>
                </div>
                {!sess.isCurrent && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => setRevokeTarget(sess)}
                    className="text-[var(--danger)] hover:text-[var(--danger)]"
                  >
                    Revoke session
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Danger Zone */}
      <section className="overflow-hidden rounded-xl border border-[color-mix(in_oklch,var(--danger),transparent_72%)] bg-[var(--danger-bg)]/40">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--danger)]">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              Danger zone
            </h2>
            <p className="text-xs text-muted-foreground">
              Permanently delete your account and profile records. Sole organization owners must
              transfer ownership first.
            </p>
          </div>
          <Button type="button" variant="destructive" size="sm" onClick={() => setOpenDelete(true)}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete account
          </Button>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        title="Revoke session?"
        description="This will sign out the selected browser session immediately."
        confirmLabel="Revoke session"
        variant="destructive"
        loading={busy}
        onConfirm={async () => {
          if (!revokeTarget) return;
          setBusy(true);
          try {
            await authService.revokeSession(revokeTarget.id);
            toast('Session revoked');
            await loadSessions();
          } catch (e) {
            setError(e?.message || 'Failed to revoke session.');
          } finally {
            setBusy(false);
            setRevokeTarget(null);
          }
        }}
      />

      <Dialog open={openDelete} onOpenChange={(next) => !busy && setOpenDelete(next)}>
        <DialogContent className="bg-surface border-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete your account</DialogTitle>
            <DialogDescription>
              This permanently deletes your account and profile records. This action cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="delete-confirm-text">Type &quot;DELETE&quot; to confirm</Label>
              <Input
                id="delete-confirm-text"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                className="bg-surface"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="delete-confirm-pw">Enter your password to confirm</Label>
              <Input
                id="delete-confirm-pw"
                type="password"
                required
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                className="bg-surface"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setOpenDelete(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || confirmation !== 'DELETE' || !deletePassword}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await deleteAccount({ confirmation, password: deletePassword });
                  setOpenDelete(false);
                  await logout();
                } catch (e) {
                  if (
                    e?.code === 'SOLE_OWNER_CANNOT_DELETE' ||
                    e?.message?.includes('sole owner')
                  ) {
                    setError(
                      e.message ||
                        'You are the sole owner of an organization. Transfer ownership before deleting your account.',
                    );
                  } else {
                    setError(e?.message || 'Failed to delete account.');
                  }
                  setOpenDelete(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Permanently delete account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
