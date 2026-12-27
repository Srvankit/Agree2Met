import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { createRouter, RouterProvider, createMemoryHistory } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { routeTree } from '../routeTree.gen';
import {
  resolveAppModeState,
  resetMixedModeWarningForTests,
  isServiceReal,
  isFullDemoMode,
} from '../services/serviceMode';
import { clearDemoStorage, clearWizardDraftStorage } from '../services/sessionHygiene';
import {
  validateSafeRedirect,
  sanitizeAuthErrorMessage,
  isAuthRequiredError,
  getAuthReasonMessage,
} from '../lib/redirect';
import { authService } from '../services/authService';
import * as api from '../services/api';

function renderWithRouter(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const router = createRouter({
    routeTree,
    history,
    context: { queryClient },
  });

  return {
    router,
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

describe('Landing-First Auth Flow & Unified App Mode (Items 1–6)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetMixedModeWarningForTests();
    localStorage.clear();
    api.resetSessionExpiredFlag();
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetMixedModeWarningForTests();
    localStorage.clear();
  });

  describe('1. Unified VITE_APP_MODE & Mixed-Mode Warning', () => {
    it('defaults to demo mode when VITE_APP_MODE is unset and enables all services when real', () => {
      const warnFn = vi.fn();
      const devUnset = resolveAppModeState({}, warnFn);
      expect(devUnset).toEqual({
        mode: 'demo',
        isProduction: false,
        isMixedMode: false,
        overrideServices: [],
      });
      expect(warnFn).not.toHaveBeenCalled();
      expect(isFullDemoMode()).toBe(true);
      expect(isServiceReal('dashboard')).toBe(false);
      expect(isServiceReal('auth')).toBe(false);

      vi.stubEnv('VITE_APP_MODE', 'real');
      const realState = resolveAppModeState({ VITE_APP_MODE: 'real' }, warnFn);
      expect(realState.mode).toBe('real');
      expect(realState.isMixedMode).toBe(false);
      expect(isFullDemoMode()).toBe(false);
      expect(isServiceReal('auth')).toBe(true);
      expect(isServiceReal('dashboard')).toBe(true);
      expect(warnFn).not.toHaveBeenCalled();
    });

    it('logs a console warning when VITE_REAL_SERVICES creates a mixed mode in development', () => {
      const warnFn = vi.fn();
      const mixed = resolveAppModeState(
        { VITE_APP_MODE: 'demo', VITE_REAL_SERVICES: 'auth,dashboard' },
        warnFn,
      );
      expect(mixed.mode).toBe('demo');
      expect(mixed.isMixedMode).toBe(true);
      expect(mixed.overrideServices).toEqual(['auth', 'dashboard']);
      expect(warnFn).toHaveBeenCalledTimes(1);
      expect(warnFn.mock.calls[0]?.[0]).toMatch(/Mixed mode active/i);

      vi.stubEnv('VITE_APP_MODE', 'demo');
      vi.stubEnv('VITE_REAL_SERVICES', 'auth');
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(isServiceReal('auth')).toBe(true);
      expect(isServiceReal('agreements')).toBe(false);
      expect(isFullDemoMode()).toBe(false);
      expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    });

    it('enforces real mode under production runtime even if VITE_APP_MODE=demo is passed', () => {
      const warnFn = vi.fn();
      const prod = resolveAppModeState({ PROD: true, VITE_APP_MODE: 'demo' }, warnFn);
      expect(prod.mode).toBe('real');
      expect(prod.isProduction).toBe(true);
      expect(warnFn).toHaveBeenCalledTimes(1);
    });
  });

  describe('2. Session Hygiene & Demo Storage Isolation', () => {
    it('deletes agree2met-demo-* and mock session keys cleanly while preserving theme preference', () => {
      localStorage.setItem('agree2met-demo-v4', '{"org":"studio"}');
      localStorage.setItem('agree2met-demo-v1', 'legacy');
      localStorage.setItem('agree2met_mock_db', 'legacy');
      localStorage.setItem('agree2met-mock-session', 'fake');
      localStorage.setItem('agree2met-wizard', '{"title":"Draft"}');
      localStorage.setItem('agree2met-theme', 'dark');

      const removed = clearDemoStorage();
      expect(removed).toEqual(
        expect.arrayContaining([
          'agree2met-demo-v4',
          'agree2met-demo-v1',
          'agree2met_mock_db',
          'agree2met-mock-session',
        ]),
      );
      expect(removed).not.toContain('agree2met-wizard');
      expect(localStorage.getItem('agree2met-demo-v4')).toBeNull();
      expect(localStorage.getItem('agree2met-mock-session')).toBeNull();
      expect(localStorage.getItem('agree2met-wizard')).toBe('{"title":"Draft"}');
      expect(localStorage.getItem('agree2met-theme')).toBe('dark');

      const wizardRemoved = clearWizardDraftStorage();
      expect(wizardRemoved).toEqual(['agree2met-wizard']);
      expect(localStorage.getItem('agree2met-wizard')).toBeNull();
    });

    it('scrubs demo keys at startup in real mode and never honors stale Alex Morgan mock session', async () => {
      vi.stubEnv('VITE_APP_MODE', 'real');
      localStorage.setItem(
        'agree2met-demo-v4',
        JSON.stringify({
          _version: 4,
          profile: { name: 'Alex Morgan', email: 'alex@agree2met.com' },
          org: 'studio',
          orgName: 'Studio Collective',
        }),
      );

      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: new Headers(),
        json: async () => ({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Authentication required. No access token provided.' },
        }),
      } as any);

      const { router } = renderWithRouter('/app');

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/login');
      });

      expect(localStorage.getItem('agree2met-demo-v4')).toBeNull();
      expect(screen.queryByText(/No access token provided/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Alex Morgan/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Studio Collective/i)).not.toBeInTheDocument();
      expect(screen.getByTestId('auth-redirect-reason')).toHaveTextContent(/Please log in to continue/i);
    });

    it('preserves full deep-link path and query string when redirecting unauthenticated /app/* requests', async () => {
      vi.stubEnv('VITE_APP_MODE', 'real');
      vi.spyOn(authService, 'getSession').mockResolvedValue(null);

      const { router } = renderWithRouter('/app/agreements?status=DRAFT');

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/login');
      });
      expect(router.state.location.search).toMatchObject({
        redirect: '/app/agreements?status=DRAFT',
        reason: 'auth_required',
      });
    });
  });

  describe('3. Redirect Validation & Global 401 Message Hygiene', () => {
    it('allows relative same-origin paths and blocks external/open/loop redirects', () => {
      expect(validateSafeRedirect('/app')).toBe('/app');
      expect(validateSafeRedirect('/app/agreements/123?tab=files#audit')).toBe(
        '/app/agreements/123?tab=files#audit',
      );
      expect(validateSafeRedirect('/account')).toBe('/account');

      const dangerousInputs = [
        '',
        '   ',
        null,
        undefined,
        'https://evil.example/steal',
        'http://127.0.0.1:9999/phish',
        '//evil.example/app',
        '/\\evil.example',
        '\\evil.example',
        '/%2f%2fevil.example',
        '/%5cevil.example',
        'javascript:alert(1)',
        'data:text/html,<script>',
        '/app\r\nLocation: https://evil.example',
        '/login?redirect=/app',
        '/register',
        '/auth',
      ];

      for (const bad of dangerousInputs) {
        expect(validateSafeRedirect(bad), `Expected open-redirect block for "${String(bad)}"`).toBe('/app');
      }
    });

    it('sanitizes raw "No access token provided" errors while preserving domain 401 messages', () => {
      expect(sanitizeAuthErrorMessage('Authentication required. No access token provided.', 401)).toBe(
        'Please log in to continue.',
      );
      expect(sanitizeAuthErrorMessage('Invalid access code', 401)).toBe('Invalid access code');
      expect(isAuthRequiredError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Expired' })).toBe(true);
      expect(getAuthReasonMessage('expired')).toBe('Your session expired. Please log in to continue.');
      expect(getAuthReasonMessage('auth_required')).toBe('Please log in to continue.');
    });
  });

  describe('4. Registration Mode UI States (open, invite-only, closed, demo)', () => {
    it('treats demo mode as open even without backend endpoint calls', async () => {
      expect(await authService.getRegistrationMode()).toBe('open');
    });

    it('adapts Landing & /register UI across open, invite-only, and closed in real mode', async () => {
      vi.stubEnv('VITE_APP_MODE', 'real');
      vi.spyOn(authService, 'getSession').mockResolvedValue(null);

      // (a) invite-only
      const modeSpy = vi.spyOn(authService, 'getRegistrationMode').mockResolvedValue('invite-only');
      const configSpy = vi.spyOn(authService, 'getRegistrationConfig').mockResolvedValue({
        mode: 'invite-only',
        signupEnabled: true,
        inviteRequired: true,
      });
      const landingInvite = renderWithRouter('/');
      await waitFor(() => {
        expect(screen.getByTestId('landing-invite-only-note')).toHaveTextContent(
          'Registration is by invitation during the beta.',
        );
      });
      expect(screen.getAllByRole('link', { name: /Have an invitation\? Sign up/i }).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByRole('link', { name: 'Log in' }).length).toBeGreaterThanOrEqual(1);
      landingInvite.unmount();

      const regInvite = renderWithRouter('/register');
      await waitFor(() => {
        expect(screen.getByTestId('registration-invite-only-notice')).toHaveTextContent(
          'Registration is by invitation during the beta.',
        );
      });
      expect(screen.getByRole('heading', { level: 1, name: /Have an invitation\? Sign up/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Create account/i })).toBeInTheDocument();
      regInvite.unmount();

      // (b) closed
      modeSpy.mockResolvedValue('closed');
      configSpy.mockResolvedValue({
        mode: 'closed',
        signupEnabled: false,
        inviteRequired: false,
      });
      const landingClosed = renderWithRouter('/');
      await waitFor(() => {
        expect(screen.queryByRole('link', { name: /Create account|Have an invitation|Get started/i })).not.toBeInTheDocument();
      });
      expect(screen.getAllByRole('link', { name: 'Log in' }).length).toBeGreaterThanOrEqual(1);
      landingClosed.unmount();

      const regClosed = renderWithRouter('/register');
      await waitFor(() => {
        expect(screen.getByTestId('registration-closed-notice')).toBeInTheDocument();
      });
      expect(screen.queryByLabelText('Full name')).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Log in to your account/i })).toBeInTheDocument();
      regClosed.unmount();

      // (c) open
      modeSpy.mockResolvedValue('open');
      configSpy.mockResolvedValue({
        mode: 'open',
        signupEnabled: true,
        inviteRequired: false,
      });
      const landingOpen = renderWithRouter('/');
      await waitFor(() => {
        expect(screen.getAllByRole('link', { name: /Create account/i }).length).toBeGreaterThanOrEqual(1);
      });
      landingOpen.unmount();
    });
  });

  describe('5. Landing Auth-State Header Links & Demo vs Real Login', () => {
    it('always renders / as Landing (never redirects) with auth-appropriate header CTAs', async () => {
      vi.stubEnv('VITE_APP_MODE', 'real');
      vi.spyOn(authService, 'getRegistrationMode').mockResolvedValue('open');

      // Logged out
      const sessionSpy = vi.spyOn(authService, 'getSession').mockResolvedValue(null);
      const outView = renderWithRouter('/');
      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
          /Clear agreements, from first draft to signature/i,
        );
      });
      const header = screen.getByRole('banner');
      expect(header).toBeInTheDocument();
      expect(screen.getByRole('main')).toBeInTheDocument();
      expect(screen.getByRole('contentinfo')).toBeInTheDocument();
      expect(within(header).getByRole('link', { name: 'Features' })).toHaveAttribute('href', '#features');
      expect(within(header).getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '#how-it-works');
      expect(within(header).getByRole('link', { name: 'Security' })).toHaveAttribute('href', '#security');
      expect(within(header).getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '#faq');
      expect(screen.getAllByText(/AI assistant \(Optional\)/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Agree2Met · Beta/i).length).toBeGreaterThanOrEqual(1);
      expect(document.body.textContent).not.toMatch(/eIDAS|ESIGN|UETA|SOC\s*2/i);
      expect(screen.queryByRole('link', { name: /Go to dashboard/i })).not.toBeInTheDocument();
      expect(within(header).getByRole('link', { name: /Get started/i })).toHaveAttribute('href', '/register');
      outView.unmount();

      // Logged in on / MUST stay on / and show "Go to dashboard"
      sessionSpy.mockResolvedValue({
        id: 'u-real-1',
        name: 'Jordan Lee',
        email: 'jordan@acme.example',
        role: 'OWNER',
        organizations: [{ id: 'org-1', name: 'Acme', slug: 'acme', role: 'OWNER' }],
      });
      const inView = renderWithRouter('/');
      await waitFor(() => {
        expect(screen.getAllByRole('link', { name: /Go to dashboard/i }).length).toBeGreaterThanOrEqual(1);
      });
      expect(inView.router.state.location.pathname).toBe('/');
      expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
      inView.unmount();
    });

    it('shows demo credentials and role presets on /login in demo mode, and hides them in real mode', async () => {
      // Demo mode (default)
      const demoLogin = renderWithRouter('/login');
      await waitFor(() => {
        expect(screen.getByTestId('auth-demo-banner')).toBeInTheDocument();
      });
      expect(screen.getByText(/Demo login: alex@agree2met\.com \/ Demo@1234/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Demo Owner' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Demo Viewer' })).toBeInTheDocument();
      demoLogin.unmount();

      // Real mode
      vi.stubEnv('VITE_APP_MODE', 'real');
      vi.spyOn(authService, 'getSession').mockResolvedValue(null);
      vi.spyOn(authService, 'getRegistrationMode').mockResolvedValue('open');
      vi.spyOn(authService, 'getRegistrationConfig').mockResolvedValue({
        mode: 'open',
        signupEnabled: true,
        inviteRequired: false,
      });
      const realLogin = renderWithRouter('/login');
      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
      });
      expect(screen.queryByTestId('auth-demo-banner')).not.toBeInTheDocument();
      expect(screen.queryByTestId('auth-demo-presets')).not.toBeInTheDocument();
      expect(screen.queryByText(/alex@agree2met\.com/i)).not.toBeInTheDocument();
      realLogin.unmount();
    });

    it('redirects authenticated users away from /login and /register to /app', async () => {
      vi.stubEnv('VITE_APP_MODE', 'real');
      vi.spyOn(authService, 'getSession').mockResolvedValue({
        id: 'u-real-1',
        name: 'Jordan Lee',
        email: 'jordan@acme.example',
        role: 'OWNER',
      });
      vi.spyOn(authService, 'getRegistrationMode').mockResolvedValue('open');
      vi.spyOn(authService, 'getRegistrationConfig').mockResolvedValue({
        mode: 'open',
        signupEnabled: true,
        inviteRequired: false,
      });

      const viewLogin = renderWithRouter('/login');
      await waitFor(() => {
        expect(viewLogin.router.state.location.pathname).toBe('/app');
      });
      viewLogin.unmount();

      const viewReg = renderWithRouter('/register');
      await waitFor(() => {
        expect(viewReg.router.state.location.pathname).toBe('/app');
      });
      viewReg.unmount();
    });

    it('redirects back to deep-link path with query params after signing in from /login', async () => {
      vi.stubEnv('VITE_APP_MODE', 'real');
      let authedUser: any = null;
      vi.spyOn(authService, 'getSession').mockImplementation(async () => authedUser);
      vi.spyOn(authService, 'getRegistrationMode').mockResolvedValue('open');
      vi.spyOn(authService, 'getRegistrationConfig').mockResolvedValue({ mode: 'open' } as any);
      vi.spyOn(authService, 'login').mockImplementation(async () => {
        authedUser = {
          id: 'u-real-1',
          name: 'Alex Morgan',
          email: 'alex@agree2met.com',
          role: 'OWNER',
        };
        return { user: authedUser } as any;
      });

      const view = renderWithRouter('/app/agreements?status=DRAFT');
      await waitFor(() => {
        expect(view.router.state.location.pathname).toBe('/login');
      });

      fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'alex@agree2met.com' } });
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Demo@1234' } });
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

      await waitFor(() => {
        expect(view.router.state.location.pathname).toBe('/app/agreements');
      });
      expect(view.router.state.location.search).toMatchObject({ status: 'DRAFT' });
      view.unmount();
    });
  });
});
