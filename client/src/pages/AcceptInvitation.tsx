import { useState, useEffect } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { CheckCircle2, UserPlus, AlertCircle, ArrowRight } from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { organizationsService } from '@/services/organizationsService';
import { Button } from '@/components/ui/button';
import { AuthLayout } from '@/components/auth/AuthLayout';

export function AcceptInvitation() {
  const ws = useWorkspace() as any;
  const { user, refreshSession, toast } = ws;
  const navigate = useNavigate();

  const [token, setToken] = useState('');
  const [redirectParam, setRedirectParam] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    setToken(params.get('token') || '');
    setRedirectParam(encodeURIComponent(window.location.pathname + window.location.search));
  }, []);

  const handleAccept = async () => {
    if (!token) {
      setError('Missing invitation token.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await organizationsService.acceptInvitation(token);
      if (typeof refreshSession === 'function') {
        await refreshSession();
      }
      setDoneMsg(res?.message || 'Invitation accepted! Redirecting to workspace…');
      toast('Joined organization successfully');
      void navigate({ to: '/app' });
    } catch (err: any) {
      setError(err?.message || 'Failed to accept invitation.');
    } finally {
      setBusy(false);
    }
  };

  // Preserve invitation redirect across BOTH login and registration flows
  const loginHref = redirectParam ? `/login?redirect=${redirectParam}` : '/login';
  const registerHref = redirectParam
    ? `/register?redirect=${redirectParam}${token ? `&invite=${encodeURIComponent(token)}` : ''}`
    : '/register';

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--primary)]">
            Workspace onboarding
          </p>
          <h1 className="text-[26px] font-semibold tracking-[-0.025em] text-foreground leading-tight">
            Accept team invitation
          </h1>
          <p className="text-[14px] text-muted-foreground leading-relaxed">
            Join your organization workspace on Agree2Met.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] px-3.5 py-3 text-[13px] text-[var(--danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {doneMsg && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-[color-mix(in_oklch,var(--success),transparent_75%)] bg-[var(--success-bg)] px-3.5 py-3 text-[13px] text-[var(--success)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{doneMsg}</span>
          </div>
        )}

        {user ? (
          <div className="space-y-4 rounded-xl border border-border bg-subtle/40 p-5">
            <p className="text-[13px] text-muted-foreground">
              Signed in as <strong className="font-medium text-foreground">{user.email}</strong>
            </p>
            <Button
              size="lg"
              className="w-full"
              loading={busy}
              disabled={busy || !token}
              onClick={handleAccept}
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {busy ? 'Joining organization…' : 'Accept invitation'}
            </Button>
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border border-border bg-subtle/40 p-5">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Sign in with your invited email address — or create an account first — to accept this
              invitation and join the workspace.
            </p>
            <div className="flex flex-col gap-2.5">
              <Button asChild size="lg" className="w-full">
                <Link to={loginHref}>
                  Sign in to accept
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="w-full bg-surface">
                <Link to={registerHref}>Create account</Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
