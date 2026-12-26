import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
  const { ready, sessionChecked, user } = useWorkspace() as any;
  return (
    <div>
      <span data-testid="ready">{String(ready)}</span>
      <span data-testid="session-checked">{String(sessionChecked)}</span>
      <span data-testid="user-email">{user?.email || 'none'}</span>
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
});
