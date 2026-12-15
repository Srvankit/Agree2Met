import { describe, it, expect, afterEach, vi } from 'vitest';
import { AuthController } from '../../src/api/controllers/auth.controller.js';
import { env } from '../../src/config/env.js';
import { authRouter } from '../../src/api/routes/auth.routes.js';

function createMockResponse() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    setHeader(key: string, val: string) {
      this.headers[key.toLowerCase()] = String(val);
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('GET /api/v1/auth/registration-mode (Item 4)', () => {
  const origMode = env.REGISTRATION_MODE;
  const controller = new AuthController();

  afterEach(() => {
    (env as any).REGISTRATION_MODE = origMode;
    vi.restoreAllMocks();
  });

  it('returns only { mode } for open, invite-only, and closed without extra config data', async () => {
    for (const candidate of ['open', 'invite-only', 'closed'] as const) {
      (env as any).REGISTRATION_MODE = candidate;
      const res = createMockResponse();
      await controller.getRegistrationMode({} as any, res);

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({
        success: true,
        data: { mode: candidate },
        message: 'Registration mode retrieved.',
      });
      expect(Object.keys(res.body.data)).toEqual(['mode']);
    }
  });

  it('mounts GET /registration-mode on authRouter protected by authRateLimiter', () => {
    const layer = (authRouter as any).stack.find(
      (entry: any) => entry?.route?.path === '/registration-mode' && entry?.route?.methods?.get,
    );
    expect(layer).toBeTruthy();
    // Expect rate-limiter middleware + controller handler (at least 2 stack handlers)
    expect(layer.route.stack.length).toBeGreaterThanOrEqual(2);
  });
});
