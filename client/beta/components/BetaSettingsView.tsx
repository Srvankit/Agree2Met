import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Laptop,
  Loader2,
  Monitor,
  Moon,
  ShieldAlert,
  Sun,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { ThemePreference } from '@/lib/theme';
import type { BetaUser, LinkedIdentities, RegistrationConfig, SessionItem } from '../betaApi';
import { formatDateTime, getUserDisplayName, getUserInitials } from '../utils';
import { GoogleIcon } from './GoogleIcon';

interface BetaSettingsViewProps {
  user: BetaUser;
  regConfig: RegistrationConfig | null;
  identities: LinkedIdentities | null;
  sessions: SessionItem[];
  theme: ThemePreference;
  busy: boolean;
  onSelectTheme: (theme: ThemePreference) => void;
  onLinkGoogle: () => void;
  onUnlinkGoogle: () => void;
  onSetPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onRevokeSession: (sessionId: string) => void;
  onDeleteAccount: (password: string) => Promise<void>;
}

export function BetaSettingsView({
  user,
  regConfig,
  identities,
  sessions,
  theme,
  busy,
  onSelectTheme,
  onLinkGoogle,
  onUnlinkGoogle,
  onSetPassword,
  onRevokeSession,
  onDeleteAccount,
}: BetaSettingsViewProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const googleIdentity = identities?.identities.find((i) => i.provider === 'GOOGLE');
  const displayName = getUserDisplayName(user);
  const initials = getUserInitials(user);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSetPassword(currentPassword, newPassword);
    setCurrentPassword('');
    setNewPassword('');
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
          Account &amp; security
        </h1>
        <p className="text-[13px] text-muted-foreground">
          Manage your profile, linked sign-in methods, active sessions, and appearance.
        </p>
      </div>

      {/* Profile Summary */}
      <section className="rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--primary-solid)] text-base font-semibold text-[var(--primary-solid-foreground)]">
              {initials}
            </span>
            <div className="space-y-0.5">
              <h2 className="text-[15px] font-semibold text-foreground">{displayName}</h2>
              <p className="text-[13px] text-muted-foreground">{user.email}</p>
            </div>
          </div>

          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
              user.isEmailVerified
                ? 'border-[color-mix(in_oklch,var(--success),transparent_72%)] bg-[var(--success-bg)] text-[var(--success)]'
                : 'border-[color-mix(in_oklch,var(--warning),transparent_70%)] bg-[var(--warning-bg)] text-[var(--warning)]',
            )}
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {user.isEmailVerified ? 'Email verified' : 'Verification pending'}
          </span>
        </div>
      </section>

      {/* Linked Sign-in Methods */}
      <section className="rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)] space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-[15px] font-semibold text-foreground">Linked sign-in methods</h2>
          <p className="text-xs text-muted-foreground">
            Account linking always requires an active authenticated session.
          </p>
        </div>

        <div className="divide-y divide-border rounded-lg border border-border">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13px] font-medium text-foreground">Email &amp; password</p>
                <p className="text-xs text-muted-foreground">
                  {identities?.hasPassword ? 'Configured' : 'Not set yet'}
                </p>
              </div>
            </div>
            <span className="text-xs font-medium text-muted-foreground">
              {identities?.hasPassword ? 'Active' : 'Optional'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-subtle">
                <GoogleIcon className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[13px] font-medium text-foreground">Google</p>
                <p className="text-xs text-muted-foreground">
                  {googleIdentity ? `Linked as ${googleIdentity.providerEmail}` : 'Not linked'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {regConfig?.googleOAuthEnabled && !googleIdentity && (
                <Button type="button" variant="outline" size="sm" onClick={onLinkGoogle}>
                  Link Google
                </Button>
              )}
              {googleIdentity && identities?.hasPassword && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                  onClick={onUnlinkGoogle}
                >
                  Unlink
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Password Form */}
      <section className="rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)] space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-[15px] font-semibold text-foreground">
            {identities?.hasPassword ? 'Change password' : 'Set a local password'}
          </h2>
          <p className="text-xs text-muted-foreground">
            Use at least 12 characters. You can unlink Google only after a local password is set.
          </p>
        </div>

        <form onSubmit={(e) => void handlePasswordSubmit(e)} className="max-w-sm space-y-3">
          {identities?.hasPassword && (
            <div className="space-y-1.5">
              <Label htmlFor="settings-current-pw">Current password</Label>
              <Input
                id="settings-current-pw"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="h-9 bg-surface"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="settings-new-pw">New password</Label>
            <Input
              id="settings-new-pw"
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
              placeholder="At least 12 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-9 bg-surface"
            />
          </div>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : (
              'Save password'
            )}
          </Button>
        </form>
      </section>

      {/* Active Sessions */}
      <section className="rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)] space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-[15px] font-semibold text-foreground">Active sessions</h2>
          <p className="text-xs text-muted-foreground">
            Sessions persist securely in PostgreSQL and can be revoked immediately.
          </p>
        </div>

        {sessions.length === 0 ? (
          <p className="text-xs text-muted-foreground">No active sessions returned.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border m-0 p-0 list-none">
            {sessions.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate font-medium text-foreground">
                      {s.userAgent || 'Browser session'}
                      {s.isCurrent && (
                        <span className="ml-2 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--primary)]">
                          Current
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {s.ipAddress || 'IP unavailable'} · Created {formatDateTime(s.createdAt)}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                  onClick={() => onRevokeSession(s.id)}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Appearance */}
      <section className="rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)] space-y-3">
        <div className="space-y-0.5">
          <h2 className="text-[15px] font-semibold text-foreground">Appearance</h2>
          <p className="text-xs text-muted-foreground">
            Choose light, dark, or follow your operating system preference.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-border bg-subtle/60 p-1">
          {(
            [
              ['light', 'Light', Sun],
              ['dark', 'Dark', Moon],
              ['system', 'System', Monitor],
            ] as const
          ).map(([val, label, Icon]) => {
            const active = theme === val;
            return (
              <button
                key={val}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectTheme(val)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'bg-surface text-foreground shadow-[var(--shadow-xs)]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Danger Zone */}
      <section className="rounded-xl border border-[color-mix(in_oklch,var(--danger),transparent_68%)] bg-surface p-6 shadow-[var(--shadow-xs)] space-y-3">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" aria-hidden="true" />
          <div className="space-y-0.5">
            <h2 className="text-[15px] font-semibold text-[var(--danger)]">Delete account</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Permanently deletes your account, sessions, and uploaded documents from Agree2Met.
              This action cannot be undone.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="border-[color-mix(in_oklch,var(--danger),transparent_60%)] text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
          onClick={() => setDeleteDialogOpen(true)}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete my account
        </Button>
      </section>

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="bg-surface">
          <DialogHeader>
            <DialogTitle>Permanently delete account?</DialogTitle>
            <DialogDescription>
              All documents in your personal vault and active sessions will be permanently deleted.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onDeleteAccount(deletePassword);
              setDeletePassword('');
              setDeleteDialogOpen(false);
            }}
            className="space-y-4"
          >
            {identities?.hasPassword && (
              <div className="space-y-1.5">
                <Label htmlFor="delete-account-pw">Confirm current password</Label>
                <Input
                  id="delete-account-pw"
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  className="bg-surface"
                />
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setDeleteDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy ? 'Deleting…' : 'Permanently delete'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
