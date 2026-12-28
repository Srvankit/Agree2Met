import { describe, it, expect, afterEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import {
  APPROVED_BREVO_API_URL,
  SERVICE_MODE,
  SERVICE_NAME,
  appendBoundedPoolParams,
  classifySafeErrorReason,
  createDiagServer,
  evaluateBrevoConfigStatus,
  verifyOpsToken,
} from '../../ops/render-staging-diag.mjs';

const VALID_OPS_TOKEN = 'diag-test-ops-token-0123456789abcdef0123456789';

async function startTestServer(
  envOverrides: Record<string, string | undefined> = {},
  depsOverrides: Partial<{
    checkDatabase: (timeoutMs?: number) => Promise<any>;
    checkRedis: (timeoutMs?: number) => Promise<any>;
    close: () => Promise<void>;
  }> = {},
) {
  const { server } = createDiagServer(
    {
      NODE_ENV: 'production',
      OPS_TOKEN: VALID_OPS_TOKEN,
      DIAG_TIMEOUT_MS: '300',
      DIAG_RATE_LIMIT_MAX: '5',
      DIAG_RATE_LIMIT_GLOBAL_MAX: '10',
      ...envOverrides,
    },
    {
      checkDatabase: async () => ({
        ok: true,
        restrictedRoleMatched: true,
        migrationHistoryAvailable: true,
        appliedMigrations: 15,
      }),
      checkRedis: async () => ({ ok: true, tls: true }),
      close: async () => {},
      ...depsOverrides,
    },
  );

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl };
}

describe('Render Free isolated staging connectivity diagnostic service', () => {
  const activeServers: Array<{ close: (cb?: () => void) => void }> = [];

  afterEach(async () => {
    while (activeServers.length > 0) {
      const s = activeServers.pop()!;
      await new Promise<void>((resolve) => s.close(() => resolve()));
    }
  });

  it('serves minimal public GET /health/live with strict security headers and no external calls', async () => {
    let dbCalls = 0;
    let redisCalls = 0;
    const { server, baseUrl } = await startTestServer(
      {},
      {
        checkDatabase: async () => {
          dbCalls += 1;
          return { ok: true };
        },
        checkRedis: async () => {
          redisCalls += 1;
          return { ok: true };
        },
      },
    );
    activeServers.push(server);

    const res = await fetch(`${baseUrl}/health/live`);
    const body: any = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'");
    expect(body.status).toBe('alive');
    expect(body.service).toBe(SERVICE_NAME);
    expect(body.mode).toBe(SERVICE_MODE);
    expect(dbCalls).toBe(0);
    expect(redisCalls).toBe(0);
  });

  it('blocks non-GET methods and exposes zero application routes', async () => {
    const { server, baseUrl } = await startTestServer();
    activeServers.push(server);

    for (const route of ['/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/agreements', '/api/v1/signing', '/api/v1/documents']) {
      const res = await fetch(`${baseUrl}${route}`);
      expect(res.status).toBe(404);
      const body: any = await res.json();
      expect(body.error).toBe('NOT_FOUND');
    }

    const postDiag = await fetch(`${baseUrl}/diag`, {
      method: 'POST',
      headers: { authorization: `Bearer ${VALID_OPS_TOKEN}` },
    });
    expect(postDiag.status).toBe(405);
    expect(postDiag.headers.get('allow')).toBe('GET');
  });

  it('fails closed when OPS_TOKEN is missing/short or Authorization header is invalid', async () => {
    const unconfigured = await startTestServer({ OPS_TOKEN: 'too-short' });
    activeServers.push(unconfigured.server);
    const r0 = await fetch(`${unconfigured.baseUrl}/diag`, {
      headers: { authorization: 'Bearer too-short' },
    });
    expect(r0.status).toBe(503);

    const configured = await startTestServer();
    activeServers.push(configured.server);

    for (const headers of [
      {},
      { authorization: 'Bearer wrong-token-value-12345678901234567890' },
      { authorization: `Basic ${VALID_OPS_TOKEN}` },
    ] as Array<Record<string, string>>) {
      const res = await fetch(`${configured.baseUrl}/diag`, { headers });
      expect(res.status).toBe(401);
      const text = await res.text();
      expect(text).not.toContain(VALID_OPS_TOKEN);
    }

    expect(verifyOpsToken(`Bearer ${VALID_OPS_TOKEN}`, VALID_OPS_TOKEN)).toEqual({ ok: true });
    expect(verifyOpsToken('Bearer wrong', VALID_OPS_TOKEN)).toEqual({ ok: false, reason: 'unauthorized' });
  });

  it('returns bounded read-only diagnostics without requiring BREVO_API_KEY and marks storage pending', async () => {
    const { server, baseUrl } = await startTestServer({
      BREVO_API_KEY: '',
      DATABASE_URL: 'postgresql://agree2met_app:supersecret@db.internal:5432/postgres',
      REDIS_URL: 'rediss://default:redissecret@redis.internal:6379',
    });
    activeServers.push(server);

    const res = await fetch(`${baseUrl}/diag`, {
      headers: { authorization: `Bearer ${VALID_OPS_TOKEN}` },
    });
    const text = await res.text();
    const body = JSON.parse(text);

    expect(res.status).toBe(200);
    expect(body.overall).toBe('diagnostics_ok');
    expect(body.mode).toBe(SERVICE_MODE);
    expect(body.checks.database).toEqual({
      ok: true,
      restrictedRoleMatched: true,
      migrationHistoryAvailable: true,
      appliedMigrations: 15,
    });
    expect(body.checks.redis).toEqual({ ok: true, tls: true });
    expect(body.checks.storage.status).toBe('pending');
    expect(body.checks.storage.ready).toBe(false);
    expect(body.checks.email).toEqual({
      provider: 'brevo',
      checkMode: 'config_only',
      status: 'not_yet_configured',
      connectivityVerified: false,
    });

    // Zero secret or URI leakage
    expect(text).not.toContain('supersecret');
    expect(text).not.toContain('redissecret');
    expect(text).not.toContain('db.internal');
    expect(text).not.toContain('redis.internal');
    expect(text).not.toContain(VALID_OPS_TOKEN);
  });

  it('returns 503 diagnostics_degraded with generic reason codes on failed or timed-out dependencies', async () => {
    const { server, baseUrl } = await startTestServer(
      { DIAG_TIMEOUT_MS: '250' },
      {
        checkDatabase: async () => {
          throw new Error('password authentication failed for postgresql://agree2met_app:leakme@host:5432/postgres');
        },
        checkRedis: () => new Promise(() => {}), // hangs to trigger timeout
      },
    );
    activeServers.push(server);

    const res = await fetch(`${baseUrl}/diag`, {
      headers: { authorization: `Bearer ${VALID_OPS_TOKEN}` },
    });
    const text = await res.text();
    const body = JSON.parse(text);

    expect(res.status).toBe(503);
    expect(body.overall).toBe('diagnostics_degraded');
    expect(body.checks.database.ok).toBe(false);
    expect(body.checks.database.reason).toBe('auth_failed');
    expect(body.checks.redis.ok).toBe(false);
    expect(body.checks.redis.reason).toBe('timeout');
    expect(text).not.toContain('leakme');
    expect(text).not.toContain('postgresql://');
  });

  it('rate limits authenticated GET /diag calls cleanly with Retry-After', async () => {
    const { server, baseUrl } = await startTestServer({
      DIAG_RATE_LIMIT_MAX: '2',
      DIAG_RATE_LIMIT_GLOBAL_MAX: '5',
    });
    activeServers.push(server);

    const headers = { authorization: `Bearer ${VALID_OPS_TOKEN}` };
    expect((await fetch(`${baseUrl}/diag`, { headers })).status).toBe(200);
    expect((await fetch(`${baseUrl}/diag`, { headers })).status).toBe(200);

    const limited = await fetch(`${baseUrl}/diag`, { headers });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
  });

  it('evaluates Brevo config status honestly and appends bounded DB pool parameters', () => {
    expect(evaluateBrevoConfigStatus({})).toEqual({
      provider: 'brevo',
      checkMode: 'config_only',
      status: 'not_yet_configured',
      connectivityVerified: false,
    });
    expect(
      evaluateBrevoConfigStatus({
        BREVO_API_KEY: 'REPLACE_WITH_KEY',
        SMTP_FROM: 'Agree2Met <sender@example.com>',
      }).status,
    ).toBe('invalid_config');
    expect(
      evaluateBrevoConfigStatus({
        BREVO_API_KEY: 'fake-key-123456',
        BREVO_API_URL: 'https://evil.example/v3/smtp/email',
        SMTP_FROM: 'Agree2Met <sender@example.com>',
      }).status,
    ).toBe('invalid_config');
    expect(
      evaluateBrevoConfigStatus({
        BREVO_API_KEY: 'fake-key-123456',
        BREVO_API_URL: APPROVED_BREVO_API_URL,
        SMTP_FROM: 'Agree2Met <sender@example.com>',
      }),
    ).toEqual({
      provider: 'brevo',
      checkMode: 'config_only',
      status: 'configured_not_probed',
      connectivityVerified: false,
    });

    const bounded = new URL(
      appendBoundedPoolParams('postgresql://agree2met_app:pw@host:5432/postgres?sslmode=require'),
    );
    expect(bounded.searchParams.get('sslmode')).toBe('require');
    expect(bounded.searchParams.get('connection_limit')).toBe('2');
    expect(bounded.searchParams.get('pool_timeout')).toBe('5');
    expect(bounded.searchParams.get('connect_timeout')).toBe('5');

    expect(classifySafeErrorReason(new Error('42501 permission denied for table _prisma_migrations'))).toBe('permission_denied');
    expect(classifySafeErrorReason(new Error('certificate has expired TLS'))).toBe('tls_error');
  });
});
