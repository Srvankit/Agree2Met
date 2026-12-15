import { useState, useEffect } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { CheckCircle2, UserPlus } from 'lucide-react';
import { useWorkspace } from '../context/Workspace';
import { organizationsService } from '../services/organizationsService';
import { Button } from '../components/demo/ui';
import { Logo } from '../components/demo/Logo';
import s from './pages.module.css';

export function AcceptInvitation() {
  const { user, refreshSession, toast } = useWorkspace();
  const navigate = useNavigate();
  const [token, setToken] = useState('');
  const [redirectParam, setRedirectParam] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const t = new URLSearchParams(window.location.search).get('token') || '';
    setToken(t);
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
      navigate({ to: '/app' });
    } catch (err) {
      setError(err?.message || 'Failed to accept invitation.');
    } finally {
      setBusy(false);
    }
  };

  const loginHref = redirectParam ? `/login?redirect=${redirectParam}` : '/login';

  return (
    <main className={s.auth}>
      <div className={s.authBox}>
        <Link to="/" className={s.authLogo}>
          <Logo />
          Agree2Met
        </Link>
        <div>
          <h1>Accept team invitation</h1>
          <p>Join your organization workspace on Agree2Met.</p>
        </div>

        {error && (
          <div role="alert" className={s.error}>
            {error}
          </div>
        )}

        {doneMsg && (
          <div role="status" className={s.success}>
            <CheckCircle2 size={16} /> {doneMsg}
          </div>
        )}

        {user ? (
          <div className={s.stack}>
            <p className={s.muted}>
              Signed in as <b>{user.email}</b>
            </p>
            <Button variant="primary" icon={UserPlus} disabled={busy || !token} onClick={handleAccept}>
              {busy ? 'Joining organization…' : 'Accept invitation'}
            </Button>
          </div>
        ) : (
          <div className={s.stack}>
            <p className={s.muted}>Sign in with your invited email address (or register first) to accept this invitation.</p>
            <div className={s.flex}>
              <Link to={loginHref} className={s.textLink}>
                Sign in to accept →
              </Link>
              <Link to="/register" className={s.textLink}>
                Create account →
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
