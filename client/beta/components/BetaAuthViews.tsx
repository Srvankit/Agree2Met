import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  ShieldAlert,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { RegistrationConfig } from '../betaApi';
import { GoogleIcon } from './GoogleIcon';
import type { BetaView } from '../utils';

interface AlertBannerProps {
  notice: string | null;
  errorMsg: string | null;
}

export function BetaStatusBanner({ notice, errorMsg }: AlertBannerProps) {
  return (
    <>
      {notice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-[color-mix(in_oklch,var(--success),transparent_72%)] bg-[var(--success-bg)] px-3.5 py-3 text-[13px] leading-snug text-[var(--success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_72%)] bg-[var(--danger-bg)] px-3.5 py-3 text-[13px] leading-snug text-[var(--danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}
    </>
  );
}

interface AuthViewsProps {
  view: BetaView;
  regConfig: RegistrationConfig | null;
  busy: boolean;
  notice: string | null;
  errorMsg: string | null;
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  firstName: string;
  setFirstName: (v: string) => void;
  lastName: string;
  setLastName: (v: string) => void;
  newPassword: string;
  setNewPassword: (v: string) => void;
  onNavigate: (next: BetaView, path: string) => void;
  onLogin: (e: React.FormEvent) => void;
  onRegister: (e: React.FormEvent) => void;
  onResend: () => void;
  onForgot: (e: React.FormEvent) => void;
  onReset: (e: React.FormEvent) => void;
}

export function BetaAuthViews(props: AuthViewsProps) {
  const {
    view,
    regConfig,
    busy,
    notice,
    errorMsg,
    email,
    setEmail,
    password,
    setPassword,
    firstName,
    setFirstName,
    lastName,
    setLastName,
    newPassword,
    setNewPassword,
    onNavigate,
    onLogin,
    onRegister,
    onResend,
    onForgot,
    onReset,
  } = props;

  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const enrollmentOpen =
    Boolean(regConfig?.signupEnabled) && Boolean(regConfig?.betaEnrollmentEnabled);

  if (view === 'landing') {
    return (
      <div className="space-y-6">
        <div className="space-y-2.5">
          <p className="inline-flex items-center gap-2 rounded-full border border-border bg-subtle px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[var(--primary)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
            Public Beta v1.0
          </p>
          <h1 className="text-[28px] font-semibold leading-[1.16] tracking-[-0.03em] text-foreground">
            Welcome to Agree2Met
          </h1>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            Access your private document vault with real email verification, Google sign-in,
            SHA-256 checksums, and fail-closed malware quarantine.
          </p>
        </div>

        <BetaStatusBanner notice={notice} errorMsg={errorMsg} />

        <div className="space-y-2.5">
          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={() => onNavigate('register', '/register')}
          >
            {enrollmentOpen ? 'Create free account' : 'Request beta access'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="lg"
            variant="outline"
            className="w-full bg-surface"
            onClick={() => onNavigate('login', '/login')}
          >
            Sign in
          </Button>
          {regConfig?.googleOAuthEnabled && (
            <Button asChild size="lg" variant="outline" className="w-full bg-surface">
              <a href="/api/v1/auth/oauth/google/start">
                <GoogleIcon className="h-4 w-4" />
                Continue with Google
              </a>
            </Button>
          )}
        </div>

        {!enrollmentOpen && (
          <div className="flex items-start gap-2.5 rounded-lg border border-[color-mix(in_oklch,var(--warning),transparent_72%)] bg-[var(--warning-bg)] px-3.5 py-3 text-xs leading-relaxed text-[var(--warning)]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              New public registrations are currently paused while capacity is monitored. Existing
              accounts can sign in above.
            </span>
          </div>
        )}

        <div className="rounded-lg border border-border bg-subtle/40 p-4 text-xs leading-relaxed text-muted-foreground space-y-1">
          <p className="font-medium text-foreground">What’s included in Public Beta v1.0</p>
          <p>
            Real accounts, email verification, password recovery, Google OAuth, and private
            quarantined document storage. Signing, PDF execution, reminders, team invites, and AI
            assistant are coming in later releases.
          </p>
        </div>
      </div>
    );
  }

  if (view === 'login') {
    return (
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.03em] text-foreground">
            Sign in
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Sign in to your real Agree2Met workspace.
          </p>
        </div>

        <BetaStatusBanner notice={notice} errorMsg={errorMsg} />

        {regConfig?.googleOAuthEnabled && (
          <>
            <Button asChild variant="outline" size="lg" className="w-full bg-surface">
              <a href="/api/v1/auth/oauth/google/start">
                <GoogleIcon className="h-4 w-4" />
                Continue with Google
              </a>
            </Button>

            <div className="relative flex items-center py-0.5" aria-hidden="true">
              <div className="flex-1 border-t border-border" />
              <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                or with email
              </span>
              <div className="flex-1 border-t border-border" />
            </div>
          </>
        )}

        <form onSubmit={onLogin} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email address</Label>
            <Input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 bg-surface"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="login-password">Password</Label>
              <button
                type="button"
                onClick={() => onNavigate('forgot', '/forgot-password')}
                className="text-xs font-medium text-primary hover:underline"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-10 bg-surface pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <Button type="submit" size="lg" disabled={busy} className="w-full">
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Signing in…
              </>
            ) : (
              'Sign in'
            )}
          </Button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
          <span>
            New here?{' '}
            <button
              type="button"
              onClick={() => onNavigate('register', '/register')}
              className="font-medium text-primary hover:underline"
            >
              Create an account
            </button>
          </span>
          <button
            type="button"
            disabled={busy || !email.trim()}
            onClick={onResend}
            title={!email.trim() ? 'Enter your email address above first' : undefined}
            className="font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            Resend verification
          </button>
        </div>
      </div>
    );
  }

  if (view === 'register') {
    const meetsLength = password.length >= 12;
    return (
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.03em] text-foreground">
            Create account
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Start with an empty personal document vault — zero mock data.
          </p>
        </div>

        <BetaStatusBanner notice={notice} errorMsg={errorMsg} />

        {!enrollmentOpen && (
          <div className="flex items-start gap-2.5 rounded-lg border border-[color-mix(in_oklch,var(--warning),transparent_72%)] bg-[var(--warning-bg)] px-3.5 py-3 text-xs leading-relaxed text-[var(--warning)]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Public enrollment is currently paused. New signups will not be provisioned until
              enrollment opens.
            </span>
          </div>
        )}

        {regConfig?.googleOAuthEnabled && enrollmentOpen && (
          <>
            <Button asChild variant="outline" size="lg" className="w-full bg-surface">
              <a href="/api/v1/auth/oauth/google/start">
                <GoogleIcon className="h-4 w-4" />
                Sign up with Google
              </a>
            </Button>

            <div className="relative flex items-center py-0.5" aria-hidden="true">
              <div className="flex-1 border-t border-border" />
              <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                or with email
              </span>
              <div className="flex-1 border-t border-border" />
            </div>
          </>
        )}

        <form onSubmit={onRegister} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="register-first">First name</Label>
              <Input
                id="register-first"
                required
                autoComplete="given-name"
                placeholder="Jordan"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="h-10 bg-surface"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="register-last">Last name</Label>
              <Input
                id="register-last"
                required
                autoComplete="family-name"
                placeholder="Lee"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="h-10 bg-surface"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="register-email">Email address</Label>
            <Input
              id="register-email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 bg-surface"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="register-password">Password</Label>
            <div className="relative">
              <Input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={12}
                autoComplete="new-password"
                placeholder="At least 12 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-10 bg-surface pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p
              className={`text-[11px] ${meetsLength ? 'text-[var(--success)]' : 'text-muted-foreground'}`}
            >
              {meetsLength
                ? 'Length requirement met (12+ characters).'
                : 'Use at least 12 characters for strong account security.'}
            </p>
          </div>

          <Button type="submit" size="lg" disabled={busy || !enrollmentOpen} className="w-full">
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Creating account…
              </>
            ) : enrollmentOpen ? (
              <>
                Create account
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            ) : (
              'Enrollment paused'
            )}
          </Button>
        </form>

        <p className="text-center text-xs text-muted-foreground">
          Already have an account?{' '}
          <button
            type="button"
            onClick={() => onNavigate('login', '/login')}
            className="font-medium text-primary hover:underline"
          >
            Sign in
          </button>
        </p>
      </div>
    );
  }

  if (view === 'verify') {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-subtle text-[var(--primary)]">
            {busy ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : notice ? (
              <ShieldCheck className="h-5 w-5 text-[var(--success)]" aria-hidden="true" />
            ) : (
              <Mail className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.03em] text-foreground">
            Email verification
          </h1>
          <p className="text-[13px] text-muted-foreground">
            {busy
              ? 'Verifying your link with Agree2Met…'
              : 'Verify your email address to unlock private document uploads.'}
          </p>
        </div>

        <BetaStatusBanner notice={notice} errorMsg={errorMsg} />

        {!busy && errorMsg && (
          <div className="space-y-3 rounded-lg border border-border bg-subtle/40 p-4">
            <Label htmlFor="resend-email" className="text-xs">
              Need a fresh verification link?
            </Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="resend-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-9 bg-surface"
              />
              <Button type="button" variant="outline" size="sm" onClick={onResend}>
                Resend
              </Button>
            </div>
          </div>
        )}

        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={() => onNavigate('login', '/login')}
        >
          Go to sign in
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  if (view === 'forgot') {
    return (
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.03em] text-foreground">
            Reset password
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Enter your account email and we’ll send a single-use reset link valid for 1 hour.
          </p>
        </div>

        <BetaStatusBanner notice={notice} errorMsg={errorMsg} />

        <form onSubmit={onForgot} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Email address</Label>
            <Input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 bg-surface"
            />
          </div>

          <Button type="submit" size="lg" disabled={busy} className="w-full">
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Sending link…
              </>
            ) : (
              'Send reset link'
            )}
          </Button>
        </form>

        <p className="text-center text-xs text-muted-foreground">
          Remembered your password?{' '}
          <button
            type="button"
            onClick={() => onNavigate('login', '/login')}
            className="font-medium text-primary hover:underline"
          >
            Back to sign in
          </button>
        </p>
      </div>
    );
  }

  // view === 'reset'
  const newMeetsLength = newPassword.length >= 12;
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.03em] text-foreground">
          Choose a new password
        </h1>
        <p className="text-[13px] text-muted-foreground">
          Saving a new password revokes all existing sessions for security.
        </p>
      </div>

      <BetaStatusBanner notice={notice} errorMsg={errorMsg} />

      <form onSubmit={onReset} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="reset-password">New password</Label>
          <div className="relative">
            <Input
              id="reset-password"
              type={showNewPassword ? 'text' : 'password'}
              required
              minLength={12}
              autoComplete="new-password"
              placeholder="At least 12 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-10 bg-surface pr-10"
            />
            <button
              type="button"
              onClick={() => setShowNewPassword((prev) => !prev)}
              aria-label={showNewPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              {showNewPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          <p
            className={`text-[11px] ${newMeetsLength ? 'text-[var(--success)]' : 'text-muted-foreground'}`}
          >
            {newMeetsLength
              ? 'Length requirement met (12+ characters).'
              : 'Use at least 12 characters.'}
          </p>
        </div>

        <Button type="submit" size="lg" disabled={busy} className="w-full">
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Updating password…
            </>
          ) : (
            'Save new password'
          )}
        </Button>
      </form>

      <p className="text-center text-xs text-muted-foreground">
        <button
          type="button"
          onClick={() => onNavigate('login', '/login')}
          className="font-medium text-primary hover:underline"
        >
          Go to sign in
        </button>
      </p>
    </div>
  );
}
