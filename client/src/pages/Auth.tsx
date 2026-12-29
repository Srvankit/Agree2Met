import { useState, useEffect, useRef, useCallback, type FormEvent } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { ArrowRight, Mail, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { authService, type RegistrationMode } from '@/services/authService';
import { isServiceReal } from '@/services/serviceMode';
import { getAuthReasonMessage, validateSafeRedirect } from '@/lib/redirect';
import { Button } from '@/components/ui/button';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { AuthFormField, PasswordField } from '@/components/auth/AuthFormField';

// eslint-disable-next-line react-refresh/only-export-components
export function passwordStrength(password: string): number {
  if (!password) return 0;
  return [
    password.length >= 10,
    /[a-z]/.test(password) && /[A-Z]/.test(password),
    /\d/.test(password),
    /[^a-zA-Z0-9]/.test(password),
  ].filter(Boolean).length;
}

export interface AuthProps {
  mode?: 'login' | 'register' | 'forgot-password' | 'reset-password' | 'verify-email';
}

const STRENGTH_LABELS = ['Not set', 'Weak', 'Fair', 'Good', 'Strong'] as const;
const STRENGTH_COLORS = [
  'bg-border',
  'bg-[var(--danger)]',
  'bg-[var(--warning)]',
  'bg-[var(--info)]',
  'bg-[var(--success)]',
] as const;

export function Auth({ mode = 'login' }: AuthProps) {
  const ws = useWorkspace() as any;
  const { user, sessionChecked, toast, login, switchRole } = ws;
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [showResendBtn, setShowResendBtn] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  const register = mode === 'register';
  const reset = mode === 'reset-password';
  const forgot = mode === 'forgot-password';
  const verify = mode === 'verify-email';

  const routerPathname = useRouterState({
    select: (r) => r.location.pathname || '',
  });
  const routerSearch = useRouterState({
    select: (r) => {
      const loc = r.location as any;
      if (loc.searchStr) return String(loc.searchStr);
      if (loc.search && typeof loc.search === 'object') {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(loc.search)) {
          if (typeof v === 'string') params.set(k, v);
        }
        const sStr = params.toString();
        return sStr ? `?${sStr}` : '';
      }
      return '';
    },
  });

  const getTokenFromUrl = useCallback(() => {
    const raw = routerSearch || (typeof window !== 'undefined' ? window.location.search : '');
    return new URLSearchParams(raw).get('token') || '';
  }, [routerSearch]);

  const getSafeRedirect = useCallback(() => {
    const raw = routerSearch || (typeof window !== 'undefined' ? window.location.search : '');
    const redir = new URLSearchParams(raw).get('redirect') || '';
    return validateSafeRedirect(redir, '/app');
  }, [routerSearch]);

  const getReasonBanner = useCallback(() => {
    const raw = routerSearch || (typeof window !== 'undefined' ? window.location.search : '');
    const reason = new URLSearchParams(raw).get('reason');
    return getAuthReasonMessage(reason);
  }, [routerSearch]);

  const [token, setToken] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>('open');
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(false);
  const [betaEnrollmentPaused, setBetaEnrollmentPaused] = useState(false);
  const [reasonNotice, setReasonNotice] = useState('');
  const redirectedAfterAuthRef = useRef(false);

  useEffect(() => {
    if (!sessionChecked || !user) {
      redirectedAfterAuthRef.current = false;
      return;
    }
    const onAuthRedirectRoute =
      (mode === 'login' || mode === 'register') &&
      (routerPathname === '/login' || routerPathname === '/register' || routerPathname === '/auth');
    if (onAuthRedirectRoute && !redirectedAfterAuthRef.current) {
      redirectedAfterAuthRef.current = true;
      void navigate({ href: getSafeRedirect(), replace: true });
    }
  }, [sessionChecked, user, mode, routerPathname, getSafeRedirect, navigate]);

  useEffect(() => {
    setReasonNotice(mode === 'login' ? getReasonBanner() : '');
  }, [mode, getReasonBanner]);

  useEffect(() => {
    let active = true;
    Promise.all([
      authService.getRegistrationMode().catch(() => 'open' as RegistrationMode),
      authService.getRegistrationConfig().catch(() => ({
        mode: 'open' as RegistrationMode,
        signupEnabled: true,
        inviteRequired: false,
        betaProfile: false,
        betaEnrollmentEnabled: true,
        googleOAuthEnabled: false,
      })),
    ]).then(([modeRes, cfgRes]) => {
      if (!active) return;
      const resolved = cfgRes?.mode && cfgRes.mode !== 'open' ? cfgRes.mode : modeRes;
      setRegistrationMode(resolved || 'open');
      setGoogleOAuthEnabled(Boolean(cfgRes?.googleOAuthEnabled));
      setBetaEnrollmentPaused(Boolean(cfgRes?.betaProfile && cfgRes?.betaEnrollmentEnabled === false));
    });
    return () => {
      active = false;
    };
  }, [mode]);

  useEffect(() => {
    setError('');
    setMessage('');
    setShowResendBtn(false);
    const urlToken = getTokenFromUrl();
    setToken(urlToken);

    const rawSearch = routerSearch || (typeof window !== 'undefined' ? window.location.search : '');
    const params = new URLSearchParams(rawSearch);
    setInviteToken(params.get('invite') || params.get('inviteToken') || '');

    if (mode === 'verify-email' && urlToken) {
      setBusy(true);
      authService
        .verifyEmail(urlToken)
        .then((res) => {
          setMessage(res?.message || 'Email verified successfully! You can now sign in.');
        })
        .catch((err) => {
          setError(err?.message || 'Verification link is invalid or has expired.');
        })
        .finally(() => {
          setBusy(false);
        });
    }
  }, [mode, routerSearch, getTokenFromUrl]);

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown((v) => v - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function handleResendVerification() {
    if (!email) {
      setError('Please enter your email address to resend verification.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await authService.resendVerification(email);
      setCooldown(60);
      setShowResendBtn(false);
      setMessage(`Verification link resent to ${email}. Please check your inbox.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to resend verification email.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setShowResendBtn(false);

    try {
      if (register) {
        if (password.length < 10) {
          throw new Error('Password must be at least 10 characters long.');
        }
        if (passwordStrength(password) < 3) {
          throw new Error('Choose at least 10 characters with mixed case, a number, and a symbol.');
        }

        const parts = name.trim().split(' ');
        const firstName = parts[0] || name.trim();
        const lastName = parts.slice(1).join(' ') || firstName;

        const res = await authService.register({
          firstName,
          lastName,
          email: email.trim(),
          password,
          ...(inviteToken.trim() ? { inviteToken: inviteToken.trim() } : {}),
        });

        setMessage(
          res?.message ||
            'Account created! Please check your email inbox to verify your account before signing in.',
        );
      } else if (forgot) {
        if (!email) {
          throw new Error('Please enter your email address.');
        }
        await authService.forgotPassword(email.trim());
        setMessage('If an account exists for that email, a password reset link has been sent.');
      } else if (reset) {
        const resetToken = token || getTokenFromUrl();
        if (!resetToken) {
          throw new Error('Invalid or missing password reset token. Please request a new reset link.');
        }
        if (password.length < 10) {
          throw new Error('New password must be at least 10 characters long.');
        }
        await authService.resetPassword(resetToken, password);
        setMessage('Your password has been successfully updated. You can now sign in.');
      } else if (verify) {
        const verifyToken = token || getTokenFromUrl();
        if (verifyToken) {
          const res = await authService.verifyEmail(verifyToken);
          setMessage(res?.message || 'Email verified successfully! You can now sign in.');
        } else {
          if (!email) {
            throw new Error('Please enter your email address to receive a confirmation link.');
          }
          await authService.resendVerification(email.trim());
          setCooldown(60);
          setMessage(`A confirmation email has been sent to ${email}.`);
        }
      } else {
        if (!email || !password) {
          if (!isServiceReal('auth')) {
            const nextDest = getSafeRedirect();
            await login(email || 'alex@agree2met.com', password || 'Demo@1234');
            toast('Signed in to Agree2Met');
            if (!redirectedAfterAuthRef.current) {
              redirectedAfterAuthRef.current = true;
              void navigate({ href: nextDest, replace: true });
            }
            return;
          }
          throw new Error('Please enter your email and password.');
        }

        try {
          const nextDest = getSafeRedirect();
          await login(email.trim(), password);
          toast('Signed in to Agree2Met');
          if (!redirectedAfterAuthRef.current) {
            redirectedAfterAuthRef.current = true;
            void navigate({ href: nextDest, replace: true });
          }
        } catch (loginErr: any) {
          if (loginErr?.code === 'EMAIL_NOT_VERIFIED') {
            setShowResendBtn(true);
            throw new Error(
              'Your email address is not verified. Please verify your email before signing in.',
            );
          } else if (
            loginErr?.code === 'TOO_MANY_ATTEMPTS' ||
            loginErr?.code === 'ACCOUNT_LOCKED' ||
            loginErr?.status === 429
          ) {
            throw new Error('Too many attempts. Please try again later.');
          } else if (loginErr?.code === 'INVALID_CREDENTIALS') {
            throw new Error('Invalid email or password.');
          } else {
            throw loginErr;
          }
        }
      }
    } catch (err: any) {
      setError(err?.message ?? 'Something went wrong. Please try again.');
      requestAnimationFrame(() => {
        const firstInput = formRef.current?.querySelector('input:invalid, input') as HTMLElement | null;
        firstInput?.focus?.();
      });
    } finally {
      setBusy(false);
    }
  }

  const title = register
    ? registrationMode === 'closed'
      ? 'Registration closed'
      : registrationMode === 'invite-only'
        ? 'Have an invitation? Sign up'
        : 'Create account'
    : forgot
      ? 'Forgot your password?'
      : reset
        ? 'Set a new password'
        : verify
          ? 'Check your inbox'
          : 'Welcome back';

  const subtitle = register
    ? 'Your agreements deserve a better home.'
    : forgot
      ? 'We’ll email you a link to reset your password.'
      : reset
        ? 'Choose a secure password for your account.'
        : verify
          ? 'Confirm your email to get started.'
          : 'Sign in to your Agree2Met account.';

  const demoAuthEnabled = !isServiceReal('auth');
  const strength = passwordStrength(password);

  async function handleDemoPresetLogin(presetRole: string) {
    setBusy(true);
    setError('');
    try {
      if (typeof switchRole === 'function') {
        switchRole(presetRole);
      }
      const nextDest = getSafeRedirect();
      await login('alex@agree2met.com', 'Demo@1234');
      toast(`Signed in to demo workspace as ${presetRole}`);
      if (!redirectedAfterAuthRef.current) {
        redirectedAfterAuthRef.current = true;
        void navigate({ href: nextDest, replace: true });
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to launch demo session.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-[26px] font-semibold tracking-[-0.025em] text-foreground leading-tight">
            {title}
          </h1>
          <p className="text-[14px] text-muted-foreground leading-relaxed">{subtitle}</p>
        </div>

        {demoAuthEnabled && !forgot && !reset && (
          <div
            role="status"
            data-testid="auth-demo-banner"
            className="flex items-start gap-2.5 rounded-lg border border-[color-mix(in_oklch,var(--primary),transparent_80%)] bg-[var(--accent)]/60 px-3.5 py-2.5 text-xs text-[var(--primary)]"
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true'
                ? 'Public demo · No account is created and no credentials leave your browser. Use the preset buttons below instead of a real password.'
                : 'Demo mode · Sample accounts and data stay local to this browser.'}
            </span>
          </div>
        )}

        {user && !reset && (
          <div className="flex items-center gap-2 rounded-lg border border-[color-mix(in_oklch,var(--success),transparent_75%)] bg-[var(--success-bg)] px-3.5 py-2.5 text-xs text-[var(--success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              You’re signed in.{' '}
              <Link to="/app" className="font-semibold underline">
                Go to dashboard →
              </Link>
            </span>
          </div>
        )}

        {reasonNotice && !error && !message && (
          <div
            role="status"
            data-testid="auth-redirect-reason"
            className="flex items-start gap-2.5 rounded-lg border border-[color-mix(in_oklch,var(--primary),transparent_80%)] bg-[var(--accent)]/60 px-3.5 py-2.5 text-xs text-[var(--primary)]"
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{reasonNotice}</span>
          </div>
        )}

        {error && (
          <div
            id="auth-form-error"
            role="alert"
            className="space-y-2.5 rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] px-3.5 py-3 text-[13px] text-[var(--danger)]"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            {showResendBtn && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResendVerification}
                disabled={busy || cooldown > 0}
                className="bg-surface"
              >
                {cooldown ? `Resend in ${cooldown}s` : 'Resend verification email'}
              </Button>
            )}
          </div>
        )}

        {message && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-[color-mix(in_oklch,var(--success),transparent_75%)] bg-[var(--success-bg)] px-3.5 py-3 text-[13px] text-[var(--success)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}

        {register && registrationMode === 'invite-only' && (
          <div
            role="status"
            data-testid="registration-invite-only-notice"
            className="flex items-start gap-2.5 rounded-lg border border-[color-mix(in_oklch,var(--primary),transparent_80%)] bg-[var(--accent)]/60 px-3.5 py-2.5 text-xs text-[var(--primary)]"
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Registration is by invitation during the beta. Use your invitation link or sign up
              with an approved email address.
            </span>
          </div>
        )}

        {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
          <div
            role="status"
            data-testid="public-demo-auth-card"
            className="space-y-3 rounded-xl border border-dashed border-border-strong bg-subtle/40 p-5 text-[13px] text-muted-foreground"
          >
            <p className="font-medium text-foreground">
              Interactive demo only — no real accounts or passwords are accepted.
            </p>
            <p className="leading-relaxed">
              Do not enter real credentials, email addresses, or personal details. Launch a
              synthetic workspace stored strictly in your browser instead.
            </p>
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={() => handleDemoPresetLogin('Owner')}
              disabled={busy}
            >
              Explore Demo Workspace
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : register && (registrationMode === 'closed' || betaEnrollmentPaused) ? (
          <div className="space-y-4" data-testid="registration-closed-notice">
            <div
              role="status"
              className="rounded-lg border border-border bg-subtle px-4 py-3 text-[13px] leading-relaxed text-foreground"
            >
              {betaEnrollmentPaused
                ? 'Public enrollment is currently paused while capacity is monitored. Existing accounts can still sign in below.'
                : 'Self-registration is currently closed on this workspace. Ask an administrator to create or invite your account, or log in with an existing account.'}
            </div>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline"
            >
              Log in to your account →
            </Link>
          </div>
        ) : (
          <form
            ref={formRef}
            className="space-y-4"
            onSubmit={submit}
            onInvalid={(e) => {
              const firstInvalid = formRef.current?.querySelector(
                'input:invalid, select:invalid, textarea:invalid',
              ) as HTMLElement | null;
              if (firstInvalid === e.target) {
                firstInvalid?.focus?.();
              }
            }}
          >
            {register && (
              <AuthFormField
                id="auth-full-name"
                label="Full name"
                autoComplete="name"
                placeholder="Jordan Lee"
                value={name}
                required
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={error ? 'auth-form-error' : undefined}
                onChange={(e) => setName(e.target.value)}
              />
            )}

            {register && registrationMode === 'invite-only' && (
              <AuthFormField
                id="auth-invite-token"
                label="Invitation token (optional for approved emails)"
                autoComplete="off"
                placeholder="Paste invitation token"
                value={inviteToken}
                onChange={(e) => setInviteToken(e.target.value)}
              />
            )}

            {!reset && (
              <AuthFormField
                id="auth-email"
                label="Email address"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                required
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={error ? 'auth-form-error' : undefined}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}

            {!forgot && !verify && (
              <div className="space-y-3">
                <PasswordField
                  id="auth-password"
                  label={reset ? 'New password' : 'Password'}
                  autoComplete={register || reset ? 'new-password' : 'current-password'}
                  minLength={register || reset ? 10 : 1}
                  placeholder={register || reset ? 'At least 10 characters' : 'Enter your password'}
                  required
                  aria-invalid={Boolean(error) || undefined}
                  aria-describedby={error ? 'auth-form-error' : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />

                {register && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4].map((level) => (
                        <span
                          key={level}
                          className={`h-1 rounded-full transition-colors ${
                            strength >= level ? STRENGTH_COLORS[strength] : 'bg-border'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Password strength:{' '}
                      <strong className="font-medium text-foreground">
                        {STRENGTH_LABELS[strength]}
                      </strong>
                    </p>
                    <label className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        required
                        className="relative mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--primary-solid)] before:absolute before:-inset-1 before:content-['']"
                      />
                      <span>
                        I agree to the{' '}
                        <Link to="/terms" className="font-medium text-primary hover:underline">
                          Terms
                        </Link>{' '}
                        and{' '}
                        <Link to="/privacy" className="font-medium text-primary hover:underline">
                          Privacy policy
                        </Link>
                        .
                      </span>
                    </label>
                  </div>
                )}
              </div>
            )}

            {reset && !token && (
              <div className="rounded-lg border border-border bg-subtle px-3.5 py-2.5 text-xs text-muted-foreground">
                Open your recovery email link to continue, or{' '}
                <Link to="/forgot-password" className="font-medium text-primary hover:underline">
                  request a new link
                </Link>
                .
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              loading={busy}
              disabled={busy || cooldown > 0 || (reset && !token)}
              className="w-full"
            >
              {busy
                ? 'Please wait…'
                : cooldown
                  ? `Resend in ${cooldown}s`
                  : register
                    ? 'Create account'
                    : forgot
                      ? 'Send reset link'
                      : reset
                        ? 'Update password'
                        : verify
                          ? 'Resend confirmation'
                          : 'Sign in'}
              {!busy &&
                (verify ? (
                  <Mail className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                ))}
            </Button>
          </form>
        )}

        {import.meta.env.VITE_PUBLIC_DEMO_BUILD !== 'true' &&
          isServiceReal('auth') &&
          googleOAuthEnabled &&
          (mode === 'login' || (register && !betaEnrollmentPaused && registrationMode !== 'closed')) && (
            <div className="space-y-3" data-testid="google-oauth-section">
              <div className="relative flex items-center py-0.5" aria-hidden="true">
                <div className="flex-1 border-t border-border" />
                <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  or
                </span>
                <div className="flex-1 border-t border-border" />
              </div>
              <Button asChild variant="outline" size="lg" className="w-full bg-surface">
                <a href="/api/v1/auth/oauth/google/start">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  {register ? 'Sign up with Google' : 'Continue with Google'}
                </a>
              </Button>
            </div>
          )}

        {import.meta.env.VITE_PUBLIC_DEMO_BUILD !== 'true' && (
          <div className="space-y-2.5 text-[13px] text-muted-foreground">
            {!register && !forgot && !reset && !verify && (
              <p>
                <Link to="/forgot-password" className="font-medium text-primary hover:underline">
                  Forgot password?
                </Link>
              </p>
            )}

            {!(register && registrationMode === 'closed') && (
              <p>
                {register ? (
                  <>
                    Already have an account?{' '}
                    <Link to="/login" className="font-medium text-primary hover:underline">
                      Sign in
                    </Link>
                  </>
                ) : registrationMode === 'invite-only' ? (
                  <>
                    Registration is by invitation during the beta.{' '}
                    <Link to="/register" className="font-medium text-primary hover:underline">
                      Have an invitation? Sign up
                    </Link>
                  </>
                ) : (
                  <>
                    New to Agree2Met?{' '}
                    <Link to="/register" className="font-medium text-primary hover:underline">
                      Create account
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
        )}

        {demoAuthEnabled && (
          <div
            className="space-y-3 rounded-xl border border-dashed border-border-strong bg-subtle/40 p-4"
            data-testid="auth-demo-presets"
          >
            {import.meta.env.VITE_PUBLIC_DEMO_BUILD !== 'true' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full bg-surface"
                onClick={() => handleDemoPresetLogin('Owner')}
                disabled={busy}
              >
                Explore the demo workspace
              </Button>
            )}
            {!forgot && !reset && (
              <>
                {import.meta.env.VITE_PUBLIC_DEMO_BUILD !== 'true' && (
                  <p className="font-mono text-[11px] text-muted-foreground text-center">
                    Demo login: alex@agree2met.com / Demo@1234
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(['Owner', 'Admin', 'Member', 'Viewer'] as const).map((presetRole) => (
                    <Button
                      key={presetRole}
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 border border-border/60 bg-surface/60 px-2 text-xs whitespace-nowrap"
                      disabled={busy}
                      onClick={() => handleDemoPresetLogin(presetRole)}
                    >
                      Demo {presetRole}
                    </Button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
