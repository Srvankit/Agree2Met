import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiClient, ApiError, hasSessionCookieHint, resetSessionExpiredFlag } from '../services/api';

describe('apiClient', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = 'csrf_token=test-csrf-token; path=/';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
  });

  it('includes X-Requested-With and credentials include', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { status: 'healthy' } }),
    } as any);

    const res = await apiClient.get('/health');
    expect(res.data.status).toBe('healthy');

    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/v1/health',
      expect.objectContaining({
        method: 'GET',
        credentials: 'include',
        headers: expect.objectContaining({
          'X-Requested-With': 'XMLHttpRequest',
        }),
      })
    );
  });

  it('includes X-CSRF-Token on mutating requests (POST, PUT, DELETE)', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    } as any);

    await apiClient.post('/test', { hello: 'world' });

    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/v1/test',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'X-Requested-With': 'XMLHttpRequest',
          'X-CSRF-Token': 'test-csrf-token',
        }),
      })
    );
  });

  it('performs single-flight token refresh on 401 and retries original request', async () => {
    let callCount = 0;
    global.fetch = vi.fn().mockImplementation((url) => {
      callCount++;
      if (url.toString().includes('/auth/refresh-token')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true }),
        });
      }
      if (callCount === 1) {
        // First call fails with 401
        return Promise.resolve({
          ok: false,
          status: 401,
          json: async () => ({ error: { message: 'Token expired', code: 'UNAUTHORIZED' } }),
        });
      }
      // Retried call succeeds
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { user: 'recovered' } }),
      });
    });

    const res = await apiClient.get('/users/profile');
    expect(res.data.user).toBe('recovered');
    // Original request + refresh call + retried request = 3 calls
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('throws ApiError when 401 refresh fails', async () => {
    global.fetch = vi.fn().mockImplementation((url) => {
      if (url.toString().includes('/auth/refresh-token')) {
        return Promise.resolve({
          ok: false,
          status: 401,
          json: async () => ({ error: { message: 'Invalid refresh token', code: 'INVALID_REFRESH_TOKEN' } }),
        });
      }
      return Promise.resolve({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: 'Token expired', code: 'UNAUTHORIZED' } }),
      });
    });

    await expect(apiClient.get('/users/profile')).rejects.toThrow(ApiError);
  });

  it('passes AbortSignal on request init without leaking signal/headers keys into HTTP headers, and preserves AbortError', async () => {
    const ac = new AbortController();
    global.fetch = vi.fn().mockImplementation((_url, init: RequestInit) => {
      if (init?.signal?.aborted) {
        return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { ok: true } }),
      });
    });

    await apiClient.post(
      '/ai/explain-clause',
      { clauseText: 'Sample' },
      { 'X-Organization-ID': '00000000-0000-0000-0000-000000000123' },
      ac.signal,
    );

    const callInit = (global.fetch as any).mock.calls[0][1];
    expect(callInit.signal).toBe(ac.signal);
    expect(callInit.headers['X-Organization-ID']).toBe('00000000-0000-0000-0000-000000000123');
    expect(callInit.headers['signal']).toBeUndefined();
    expect(callInit.headers['headers']).toBeUndefined();

    ac.abort();
    await expect(
      apiClient.post(
        '/ai/explain-clause',
        { clauseText: 'Sample' },
        { 'X-Organization-ID': '00000000-0000-0000-0000-000000000123' },
        ac.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('sends JSON body on DELETE without leaking body/headers objects into HTTP headers', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { deleted: true } }),
    } as any);

    await apiClient.delete('/users/account', {
      body: { confirmation: 'DELETE', password: 'SecretPassword@1' },
    });

    const callInit = (global.fetch as any).mock.calls[0][1];
    expect(callInit.method).toBe('DELETE');
    expect(callInit.body).toBe(JSON.stringify({ confirmation: 'DELETE', password: 'SecretPassword@1' }));
    expect(callInit.headers['Content-Type']).toBe('application/json');
    expect(callInit.headers['X-CSRF-Token']).toBe('test-csrf-token');
    expect(callInit.headers['body']).toBeUndefined();
    expect(callInit.headers['headers']).toBeUndefined();
  });

  it('does not trigger /auth/refresh-token on 401 from public /signing/ endpoints', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers(),
      json: async () => ({ error: { message: 'Invalid access code. Please try again.', code: 'UNAUTHORIZED' } }),
    } as any);

    await expect(
      apiClient.post('/signing/open', { token: 'sample-token', accessCode: '000000' }),
    ).rejects.toThrow('Invalid access code');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const fetchedUrls = (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));
    expect(fetchedUrls.some((u: string) => u.includes('/auth/refresh-token'))).toBe(false);
  });

  it('hasSessionCookieHint reflects csrf_token cookie presence accurately', () => {
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
    expect(hasSessionCookieHint()).toBe(false);
    document.cookie = 'csrf_token=abc123; path=/';
    expect(hasSessionCookieHint()).toBe(true);
  });

  it('does not trigger /auth/refresh-token on anonymous /auth/me or auth/logout endpoints', async () => {
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers(),
      json: async () => ({ error: { message: 'Authentication required', code: 'UNAUTHORIZED' } }),
    } as any);

    await expect(apiClient.get('/auth/me')).rejects.toThrow(ApiError);
    await expect(apiClient.post('/auth/logout')).rejects.toThrow(ApiError);
    await expect(apiClient.post('/auth/login', { email: 'a@b.com', password: 'pw' })).rejects.toThrow(ApiError);
    await expect(apiClient.post('/auth/register', { email: 'a@b.com' })).rejects.toThrow(ApiError);
    await expect(apiClient.post('/auth/forgot-password', { email: 'a@b.com' })).rejects.toThrow(ApiError);
    await expect(apiClient.post('/auth/reset-password', { token: 't', password: 'pw' })).rejects.toThrow(ApiError);
    await expect(apiClient.post('/auth/verify-email', { token: 't' })).rejects.toThrow(ApiError);
    await expect(apiClient.get('/auth/registration-mode')).rejects.toThrow(ApiError);

    const fetchedUrls = (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));
    expect(fetchedUrls.some((u: string) => u.includes('/auth/refresh-token'))).toBe(false);
  });

  it('shares a single /auth/refresh-token across concurrent authenticated 401 requests', async () => {
    resetSessionExpiredFlag();
    let refreshCalls = 0;
    const seen = new Map<string, number>();

    global.fetch = vi.fn().mockImplementation((url) => {
      const u = String(url);
      if (u.includes('/auth/refresh-token')) {
        refreshCalls += 1;
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({ success: true }),
        });
      }
      const prev = seen.get(u) || 0;
      seen.set(u, prev + 1);
      if (prev === 0) {
        return Promise.resolve({
          ok: false,
          status: 401,
          headers: new Headers(),
          json: async () => ({ error: { message: 'Token expired', code: 'UNAUTHORIZED' } }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ success: true, data: { url: u } }),
      });
    });

    const [a, b] = await Promise.all([
      apiClient.get('/users/profile'),
      apiClient.get('/organizations'),
    ]);

    expect(a.data.url).toContain('/users/profile');
    expect(b.data.url).toContain('/organizations');
    expect(refreshCalls).toBe(1);
  });

  it('does not refresh or dispatch session-expired on 403 authorization failures', async () => {
    resetSessionExpiredFlag();
    const expiredSpy = vi.fn();
    window.addEventListener('agree2met:session-expired', expiredSpy);
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      headers: new Headers(),
      json: async () => ({ error: { message: 'Forbidden', code: 'FORBIDDEN' } }),
    } as any);

    try {
      await expect(apiClient.get('/agreements/restricted')).rejects.toMatchObject({ statusCode: 403 });
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(expiredSpy).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('agree2met:session-expired', expiredSpy);
    }
  });

  it('does not dispatch session-expired when refresh fails due to a transient network error', async () => {
    resetSessionExpiredFlag();
    const expiredSpy = vi.fn();
    window.addEventListener('agree2met:session-expired', expiredSpy);
    global.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).includes('/auth/refresh-token')) {
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return Promise.resolve({
        ok: false,
        status: 401,
        headers: new Headers(),
        json: async () => ({ error: { message: 'Token expired', code: 'UNAUTHORIZED' } }),
      });
    });

    try {
      await expect(apiClient.get('/users/profile')).rejects.toThrow(ApiError);
      expect(expiredSpy).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('agree2met:session-expired', expiredSpy);
    }
  });

  it('dispatches session-expired once when refresh definitively returns 401', async () => {
    resetSessionExpiredFlag();
    const expiredSpy = vi.fn();
    window.addEventListener('agree2met:session-expired', expiredSpy);
    global.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).includes('/auth/refresh-token')) {
        return Promise.resolve({
          ok: false,
          status: 401,
          headers: new Headers(),
          json: async () => ({ error: { message: 'Refresh expired', code: 'TOKEN_EXPIRED' } }),
        });
      }
      return Promise.resolve({
        ok: false,
        status: 401,
        headers: new Headers(),
        json: async () => ({ error: { message: 'Token expired', code: 'UNAUTHORIZED' } }),
      });
    });

    try {
      await expect(apiClient.get('/users/profile')).rejects.toThrow(ApiError);
      await expect(apiClient.get('/organizations')).rejects.toThrow(ApiError);
      expect(expiredSpy).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('agree2met:session-expired', expiredSpy);
      resetSessionExpiredFlag();
    }
  });
});
