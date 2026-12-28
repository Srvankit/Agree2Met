import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { BetaApp } from '../../beta/BetaApp';

const mockUser = {
  id: 'usr-real-01',
  email: 'jordan@example.com',
  isEmailVerified: true,
  profile: {
    firstName: 'Jordan',
    lastName: 'Lee',
    displayName: 'Jordan Lee',
  },
};

function makeJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Public Beta v1.0 Premium UI', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders branded entry and Sign in view with Google OAuth when enabled and zero demo fallbacks', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/auth/registration-config') {
        return makeJsonResponse({
          data: {
            mode: 'open',
            signupEnabled: true,
            inviteRequired: false,
            betaProfile: true,
            betaEnrollmentEnabled: true,
            googleOAuthEnabled: true,
          },
        });
      }
      if (url === '/api/v1/auth/me') {
        return makeJsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Not signed in' } }, 401);
      }
      return makeJsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    render(<BetaApp />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Welcome to Agree2Met' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /create free account/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /continue with google/i })).toHaveAttribute(
      'href',
      '/api/v1/auth/oauth/google/start',
    );
    expect(screen.queryByTestId('public-demo-banner')).not.toBeInTheDocument();

    // Switch to Sign in
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
  });

  it('shows honest enrollment-paused banner when betaEnrollmentEnabled is false', async () => {
    window.history.replaceState({}, '', '/register');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/auth/registration-config') {
        return makeJsonResponse({
          data: {
            mode: 'open',
            signupEnabled: true,
            inviteRequired: false,
            betaProfile: true,
            betaEnrollmentEnabled: false,
            googleOAuthEnabled: true,
          },
        });
      }
      return makeJsonResponse({ error: { code: 'UNAUTHORIZED' } }, 401);
    });

    render(<BetaApp />);
    await waitFor(() => {
      expect(screen.getByText(/public enrollment is currently paused/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /enrollment paused/i })).toBeDisabled();
  });

  it('displays genuine empty zero metrics on Dashboard and gates downloads strictly to CLEAN documents in Vault', async () => {
    window.history.replaceState({}, '', '/app');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/auth/registration-config') {
        return makeJsonResponse({
          data: {
            mode: 'open',
            signupEnabled: true,
            inviteRequired: false,
            betaProfile: true,
            betaEnrollmentEnabled: false,
            googleOAuthEnabled: true,
          },
        });
      }
      if (url === '/api/v1/auth/me') {
        return makeJsonResponse({ data: { user: mockUser } });
      }
      if (url === '/api/v1/vault/usage') {
        return makeJsonResponse({
          data: {
            documentCount: 2,
            pendingScanCount: 1,
            cleanCount: 1,
            blockedCount: 0,
            usedBytes: 4096,
            quotaBytes: 26214400,
            maxUploadBytes: 10485760,
          },
        });
      }
      if (url === '/api/v1/vault/documents') {
        return makeJsonResponse({
          data: {
            documents: [
              {
                id: 'doc-clean',
                originalFilename: 'msa-clean.pdf',
                sanitizedFilename: 'msa-clean.pdf',
                mimeType: 'application/pdf',
                fileSizeBytes: 2048,
                sha256: 'a'.repeat(64),
                scanStatus: 'CLEAN',
                scanDetail: 'OK',
                scannedAt: '2026-12-28T08:00:00Z',
                createdAt: '2026-12-28T07:55:00Z',
              },
              {
                id: 'doc-pending',
                originalFilename: 'nda-pending.pdf',
                sanitizedFilename: 'nda-pending.pdf',
                mimeType: 'application/pdf',
                fileSizeBytes: 2048,
                sha256: 'b'.repeat(64),
                scanStatus: 'PENDING_SCAN',
                scanDetail: null,
                scannedAt: null,
                createdAt: '2026-12-28T08:01:00Z',
              },
            ],
          },
        });
      }
      return makeJsonResponse({ error: { code: 'NOT_FOUND' } }, 404);
    });

    render(<BetaApp />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /welcome back, jordan/i })).toBeInTheDocument();
    });

    // Real metrics rendered inside KPI section
    const metricsSection = screen.getByLabelText('Workspace metrics');
    expect(within(metricsSection).getByText('2')).toBeInTheDocument();
    expect(within(metricsSection).getAllByText('1')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /download/i })).toHaveLength(1);

    // Coming later items visible and non-clickable
    expect(screen.getByText('Coming later')).toBeInTheDocument();

    // Navigate to Vault
    fireEvent.click(screen.getByRole('button', { name: /document vault/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Document vault' })).toBeInTheDocument();
    });
    expect(screen.getAllByText('msa-clean.pdf').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('nda-pending.pdf').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/clean — available/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/pending security scan/i).length).toBeGreaterThanOrEqual(1);

    // Only the CLEAN document exposes a Download button (desktop table + mobile card share DOM; verify pending has none)
    const cleanRows = screen.getAllByText('msa-clean.pdf');
    expect(cleanRows.length).toBeGreaterThanOrEqual(1);
    const pendingRow = screen.getAllByText('nda-pending.pdf')[0]?.closest('tr') ?? null;
    expect(pendingRow).not.toBeNull();
    expect(pendingRow!.querySelector('button[aria-label*="Delete"]')).not.toBeNull();
    expect(pendingRow!.textContent).not.toContain('Download');
  });

  it('shows honest backend unavailable error without mock fallback when API fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network down'));

    render(<BetaApp />);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /service temporarily unavailable/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/no fallback or mock data is used/i)).toBeInTheDocument();
  });

  it('switches dark/light theme cleanly and persists preference', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/auth/registration-config') {
        return makeJsonResponse({
          data: {
            mode: 'open',
            signupEnabled: true,
            inviteRequired: false,
            betaProfile: true,
            betaEnrollmentEnabled: true,
            googleOAuthEnabled: false,
          },
        });
      }
      return makeJsonResponse({ error: { code: 'UNAUTHORIZED' } }, 401);
    });

    render(<BetaApp />);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Welcome to Agree2Met' })).toBeInTheDocument();
    });

    const toggle = screen.getByRole('button', { name: /switch to (dark|light) theme/i });
    fireEvent.click(toggle);
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem('agree2met-theme')).toBe('dark');
  });
});
