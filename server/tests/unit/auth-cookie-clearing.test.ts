import { describe, it, expect, vi, afterEach } from 'vitest';
import { authController } from '../../src/api/controllers/auth.controller.js';
import { authService } from '../../src/services/auth.service.js';

function createMockRes() {
  const cleared: string[] = [];
  const res: any = {
    statusCode: 200,
    body: null,
    clearCookie: vi.fn((name: string) => {
      cleared.push(name);
      return res;
    }),
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((payload: unknown) => {
      res.body = payload;
      return res;
    }),
    setHeader: vi.fn(),
  };
  return { res, cleared };
}

describe('authController.refreshToken stale cookie clearing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clears access_token, refresh_token, and csrf_token when refresh cookie is missing', async () => {
    const req: any = { cookies: {}, headers: {}, ip: '127.0.0.1' };
    const { res, cleared } = createMockRes();
    const next = vi.fn();

    await authController.refreshToken(req, res, next);

    expect(res.statusCode).toBe(401);
    expect(cleared).toEqual(['access_token', 'refresh_token', 'csrf_token']);
    expect(next).not.toHaveBeenCalled();
  });

  it('clears access_token, refresh_token, and csrf_token on any 401 refresh failure', async () => {
    vi.spyOn(authService, 'refreshToken').mockRejectedValueOnce({
      code: 'TOKEN_EXPIRED',
      statusCode: 401,
      message: 'Refresh token expired.',
    });

    const req: any = {
      cookies: { refresh_token: 'stale-ref', csrf_token: 'stale-csrf' },
      headers: {},
      ip: '127.0.0.1',
    };
    const { res, cleared } = createMockRes();
    const next = vi.fn();

    await authController.refreshToken(req, res, next);

    expect(res.statusCode).toBe(401);
    expect(cleared).toEqual(['access_token', 'refresh_token', 'csrf_token']);
    expect(res.body?.error?.code).toBe('TOKEN_EXPIRED');
    expect(next).not.toHaveBeenCalled();
  });
});
