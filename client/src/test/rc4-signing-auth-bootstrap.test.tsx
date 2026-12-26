import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  WorkspaceProvider,
  isPublicSigningPathname,
  useWorkspace,
} from '../context/Workspace';
import { authService } from '../services/authService';
import * as serviceMode from '../services/serviceMode';

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    useRouter: () => ({ navigate: vi.fn() }),
    useNavigate: () => vi.fn(),
  };
});

function AuthProbe() {
  const { ready, sessionChecked, authStatus, user, login, logout } = useWorkspace() as any;
  return (
    <div>
      <span data-testid="ready">{String(ready)}</span>
      <span data-testid="session-checked">{String(sessionChecked)}</span>
      <span data-testid="auth-status">{authStatus}</span>
      <span data-testid="user-email">{user?.email || 'none'}</span>
      <button type="button" onClick={() => void login('owner@agree2met.com', 'pw')}>
        do-login
      </button>
      <button type="button" onClick={() => void logout()}>
        do-logout
      </button>
    </div>
  );
}

describe('RC-4 signing route auth-bootstrap isolation', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
  });

  it('matches only public signing routes in isPublicSigningPathname', () => {
    expect(isPublicSigningPathname('/sign')).toBe(true);
    expect(isPublicSigningPathname('/sign/')).toBe(true);
    expect(isPublicSigningPathname('/sign/abc123')).toBe(true);
    expect(isPublicSigningPathname('/sign/header.payload.sig')).toBe(true);

    expect(isPublicSigningPathname('/')).toBe(false);
    expect(isPublicSigningPathname('/login')).toBe(false);
    expect(isPublicSigningPathname('/app')).toBe(false);
    expect(isPublicSigningPathname('/app/new')).toBe(false);
    expect(isPublicSigningPathname('/sign-in')).toBe(false);
    expect(isPublicSigningPathname('/signup')).toBe(false);
    expect(isPublicSigningPathname(undefined)).toBe(false);
    expect(isPublicSigningPathname(null)).toBe(false);
  });

  it('skips authService.getSession() on public signing routes in real mode without blocking ready state', async () => {
    vi.spyOn(serviceMode, 'isRealMode').mockReturnValue(true);
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);
    const getSessionSpy = vi.spyOn(authService, 'getSession').mockResolvedValue(null);

    render(
      <QueryClientProvider client={queryClient}>
        <WorkspaceProvider skipSessionBootstrap>
          <AuthProbe />
        </WorkspaceProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('ready')).toHaveTextContent('true'));
    expect(getSessionSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('session-checked')).toHaveTextContent('false');
    expect(screen.getByTestId('user-email')).toHaveTextContent('none');
  });

  it('bootstraps auth once when navigating from a signing route to a protected app route and preserves session afterward', async () => {
    const getSessionSpy = vi.spyOn(authService, 'getSession').mockResolvedValue({
      id: 'usr-1',
      name: 'Taylor Owner',
      email: 'taylor@agree2met.com',
      role: 'OWNER',
      organizations: [{ id: 'org-1', name: 'Agree2Met Org', slug: 'a2m', role: 'OWNER' }],
    });

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <WorkspaceProvider skipSessionBootstrap>
          <AuthProbe />
        </WorkspaceProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('ready')).toHaveTextContent('true'));
    expect(getSessionSpy).not.toHaveBeenCalled();

    rerender(
      <QueryClientProvider client={queryClient}>
        <WorkspaceProvider skipSessionBootstrap={false}>
          <AuthProbe />
        </WorkspaceProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('session-checked')).toHaveTextContent('true'));
    expect(getSessionSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('user-email')).toHaveTextContent('taylor@agree2met.com');

    // Navigating back to /sign preserves existing authenticated session without re-fetching
    rerender(
      <QueryClientProvider client={queryClient}>
        <WorkspaceProvider skipSessionBootstrap>
          <AuthProbe />
        </WorkspaceProvider>
      </QueryClientProvider>,
    );

    expect(getSessionSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('session-checked')).toHaveTextContent('true');
    expect(screen.getByTestId('user-email')).toHaveTextContent('taylor@agree2met.com');
  });

  it('completes session bootstrap exactly once under React StrictMode double-mount', async () => {
    const getSessionSpy = vi.spyOn(authService, 'getSession').mockResolvedValue(null);

    render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <WorkspaceProvider skipSessionBootstrap={false}>
            <AuthProbe />
          </WorkspaceProvider>
        </QueryClientProvider>
      </StrictMode>,
    );

    await waitFor(() => expect(screen.getByTestId('session-checked')).toHaveTextContent('true'));
    expect(getSessionSpy).toHaveBeenCalledTimes(1);
  });

  it('returns null from authService.getSession() in real mode without csrf_token making zero fetch calls', async () => {
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const session = await authService.getSession();
    expect(session).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('calls /auth/me when csrf_token cookie hint is present in real mode', async () => {
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);
    document.cookie = 'csrf_token=csrf-present-123; path=/';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({
        success: true,
        data: {
          id: 'usr-real',
          email: 'real@agree2met.com',
          profile: { displayName: 'Real User' },
          organizations: [{ id: 'org-1', name: 'Real Org', slug: 'real', role: 'OWNER' }],
        },
      }),
    } as any);

    const session = await authService.getSession();
    expect(session?.email).toBe('real@agree2met.com');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('/auth/me');
  });

  it('transitions authStatus cleanly across anonymous -> login -> logout -> re-login and ignores stale in-flight getSession', async () => {
    vi.spyOn(serviceMode, 'isRealMode').mockReturnValue(true);
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);

    let resolveInFlight!: (val: any) => void;
    const stalePromise = new Promise<any>((resolve) => {
      resolveInFlight = resolve;
    });

    const getSessionSpy = vi.spyOn(authService, 'getSession').mockReturnValueOnce(stalePromise);
    vi.spyOn(authService, 'logout').mockResolvedValue();
    vi.spyOn(authService, 'login').mockResolvedValue({
      user: { id: 'usr-2', name: 'Owner Two', email: 'owner@agree2met.com', role: 'OWNER' },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <WorkspaceProvider skipSessionBootstrap={false}>
          <AuthProbe />
        </WorkspaceProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('auth-status')).toHaveTextContent('checking'));

    // Logout while initial bootstrap request is still in-flight
    await act(async () => {
      screen.getByText('do-logout').click();
    });
    await waitFor(() => expect(screen.getByTestId('auth-status')).toHaveTextContent('anonymous'));
    expect(screen.getByTestId('user-email')).toHaveTextContent('none');

    // Stale bootstrap resolves with an old user — must NOT restore user state
    await act(async () => {
      resolveInFlight({ id: 'usr-stale', name: 'Stale', email: 'stale@agree2met.com', role: 'OWNER' });
      await stalePromise;
    });
    expect(screen.getByTestId('user-email')).toHaveTextContent('none');
    expect(screen.getByTestId('auth-status')).toHaveTextContent('anonymous');
    expect(getSessionSpy).toHaveBeenCalledTimes(1);

    // Re-login after logout succeeds cleanly
    getSessionSpy.mockResolvedValueOnce({
      id: 'usr-2',
      name: 'Owner Two',
      email: 'owner@agree2met.com',
      role: 'OWNER',
      organizations: [{ id: 'org-2', name: 'Org Two', slug: 'org2', role: 'OWNER' }],
    });
    await act(async () => {
      screen.getByText('do-login').click();
    });
    await waitFor(() => expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('user-email')).toHaveTextContent('owner@agree2met.com');

    // Session expiration event transitions cleanly to expired
    await act(async () => {
      window.dispatchEvent(new CustomEvent('agree2met:session-expired'));
    });
    expect(screen.getByTestId('auth-status')).toHaveTextContent('expired');
    expect(screen.getByTestId('user-email')).toHaveTextContent('none');
  });
});
