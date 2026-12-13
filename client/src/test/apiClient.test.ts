import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiClient, ApiError } from '../services/api';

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
});
