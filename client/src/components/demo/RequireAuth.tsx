import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { Lock } from 'lucide-react';
import { useWorkspace } from '../../context/Workspace';
import { validateSafeRedirect } from '../../lib/redirect';
import { Skeleton, uiStyles } from './ui';
import s from '../../pages/pages.module.css';

interface AuthWorkspaceSlice {
  user?: Record<string, any> | null;
  sessionChecked?: boolean;
  loggingOut?: boolean;
  sessionExpired?: boolean;
}

export function SessionRequiredState({
  title = 'Please log in to continue',
  description = 'Your session is missing or has expired. Sign in to access this workspace.',
  redirectTo,
}: {
  title?: string;
  description?: string;
  redirectTo?: string;
}) {
  const safeRedirect = redirectTo ? validateSafeRedirect(redirectTo, '/app') : '/app';
  const loginHref = `/login?redirect=${encodeURIComponent(safeRedirect)}&reason=auth_required`;

  return (
    <main className={s['page']}>
      <section className={s['panel']} role="alert" style={{ maxWidth: 460, margin: '48px auto', padding: 28 }}>
        <div className={s['flex']} style={{ marginBottom: 12 }}>
          <Lock size={20} aria-hidden="true" />
          <h1 style={{ fontSize: 18, fontWeight: 600 }}>{title}</h1>
        </div>
        <p className={s['muted']} style={{ marginBottom: 20, lineHeight: 1.7 }}>
          {description}
        </p>
        <Link to={loginHref as any} className={`${uiStyles['button']} ${uiStyles['primary']}`}>
          Log in
        </Link>
      </section>
    </main>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const ws = (useWorkspace() ?? {}) as AuthWorkspaceSlice;
  const { user = null, sessionChecked = false, loggingOut = false, sessionExpired = false } = ws;
  const navigate = useNavigate();
  const locationHref = useRouterState({
    select: (state) => state.location.href || state.location.pathname || '/app',
  });
  const locationPathname = useRouterState({
    select: (state) => state.location.pathname || '',
  });
  const redirectedRef = useRef(false);

  useEffect(() => {
    if (user) {
      redirectedRef.current = false;
      return;
    }
    if (
      !sessionChecked ||
      loggingOut ||
      redirectedRef.current ||
      locationPathname.startsWith('/login') ||
      locationPathname.startsWith('/register') ||
      locationPathname.startsWith('/auth')
    ) {
      return;
    }

    redirectedRef.current = true;
    const safeTarget = validateSafeRedirect(locationHref, '/app');
    const reason = sessionExpired ? 'expired' : 'auth_required';
    navigate({
      to: '/login',
      search: {
        redirect: safeTarget,
        reason,
      } as any,
      replace: true,
    });
  }, [user, sessionChecked, loggingOut, sessionExpired, locationHref, locationPathname, navigate]);

  if (!sessionChecked) {
    return (
      <main className={s['page']} aria-busy="true" aria-label="Checking session">
        <Skeleton />
      </main>
    );
  }

  if (!user) {
    return (
      <SessionRequiredState
        title={sessionExpired ? 'Your session expired' : 'Please log in to continue'}
        description={
          sessionExpired
            ? 'Your session has expired. Log in again to resume where you left off.'
            : 'Log in to access your Agree2Met workspace.'
        }
        redirectTo={locationHref}
      />
    );
  }

  return <>{children}</>;
}
