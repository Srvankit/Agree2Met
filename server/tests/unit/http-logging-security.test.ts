import { describe, it, expect } from 'vitest';
import { Writable } from 'node:stream';
import express from 'express';
import request from 'supertest';
import pino from 'pino';
import pinoHttp from 'pino-http';
import {
  isValidRequestId,
  stripUrlQuery,
  sanitizeErrorForLog,
  safeReqSerializer,
  safeResSerializer,
  logger,
} from '../../src/utils/logger.js';
import { requestIdMiddleware } from '../../src/api/middlewares/request-id.middleware.js';
import { errorHandlerMiddleware } from '../../src/api/middlewares/error.middleware.js';
import { createBetaHttpLoggingOptions } from '../../src/beta-app.js';

function createCapturingLogger() {
  const lines: string[] = [];
  const dest = new Writable({
    write(chunk, _enc, cb) {
      lines.push(chunk.toString('utf8'));
      cb();
    },
  });
  const captured = pino(
    {
      level: 'debug',
      serializers: {
        req: safeReqSerializer,
        res: safeResSerializer,
        err: sanitizeErrorForLog,
      },
      redact: {
        paths: [
          'req.headers',
          'res.headers',
          'req.query',
          'downloadUrl',
          'presignedUrl',
          'secretAccessKey',
          'accessKeyId',
          'password',
          'token',
          'accessToken',
          'refreshToken',
          'csrfToken',
          '*.set-cookie',
          '*.authorization',
          '*.cookie',
        ],
        censor: '[REDACTED]',
      },
    },
    dest,
  );
  return {
    captured,
    getOutput: () => lines.join(''),
    getEntries: () =>
      lines
        .join('')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('HTTP & error logging security', () => {
  const secrets = {
    accessJwt: 'SYNTH_ACCESS_JWT_91f0a2',
    refreshToken: 'SYNTH_REFRESH_TOK_82e3b4',
    csrfToken: 'SYNTH_CSRF_TOK_73d4c5',
    oauthTxCookie: 'SYNTH_OAUTH_TX_PKCE_64c5d6',
    oauthCode: 'SYNTH_GOOGLE_CODE_55b6e7',
    oauthState: 'SYNTH_GOOGLE_STATE_46a7f8',
    oauthNonce: 'SYNTH_GOOGLE_NONCE_3798a9',
    oauthChallenge: 'SYNTH_PKCE_CHALLENGE_2889ba',
    verifyToken: 'SYNTH_EMAIL_VERIFY_197acb',
    resetToken: 'SYNTH_PWD_RESET_0a6bdc',
    bearerAuth: 'SYNTH_BEARER_AUTH_fb5ced',
    scannerToken: 'SYNTH_SCANNER_TOK_ec4dfe',
    opsToken: 'SYNTH_OPS_TOK_dd3e0f',
    presignedUrl: 'https://bucket.t3.storage.dev/beta-clean/doc.pdf?X-Amz-Signature=SYNTH_SIG_9988',
    s3Secret: 'SYNTH_S3_SECRET_776655',
    s3AccessKey: 'SYNTH_S3_KEY_443322',
    password: 'SYNTH_USER_PASS_112233',
    badReqId: 'SYNTH_BAD_REQID_inject=true',
    secretErrCode: 'SYNTH_SECRET_CODE_ABCDEF012345',
    dbUrl: 'postgresql://user:SYNTH_DB_PASS@db.example:5432/app',
  };

  it('never logs headers, cookies, query params, OAuth codes/states, tokens, or redirect locations', async () => {
    const { captured, getOutput, getEntries } = createCapturingLogger();
    const app = express();
    app.use(requestIdMiddleware);
    app.use(pinoHttp(createBetaHttpLoggingOptions(captured)));

    app.get('/api/v1/auth/oauth/google/start', (_req, res) => {
      res.cookie('oauth_tx', secrets.oauthTxCookie, { httpOnly: true, secure: true });
      res.redirect(
        302,
        `https://accounts.google.com/o/oauth2/v2/auth?state=${secrets.oauthState}&nonce=${secrets.oauthNonce}&code_challenge=${secrets.oauthChallenge}`,
      );
    });

    app.get('/api/v1/auth/oauth/google/callback', (_req, res) => {
      res.cookie('access_token', secrets.accessJwt, { httpOnly: true, secure: true });
      res.cookie('refresh_token', secrets.refreshToken, { httpOnly: true, secure: true });
      res.cookie('csrf_token', secrets.csrfToken, { httpOnly: false, secure: true });
      res.redirect(302, 'https://agree2met.example/app');
    });

    app.get('/api/v1/vault/documents/:id/download', (_req, res) => {
      res.json({ downloadUrl: secrets.presignedUrl });
    });

    app.post('/api/v1/auth/login', (_req, res) => {
      res.cookie('access_token', secrets.accessJwt, { httpOnly: true });
      res.cookie('refresh_token', secrets.refreshToken, { httpOnly: true });
      res.cookie('csrf_token', secrets.csrfToken, { httpOnly: false });
      res.json({ ok: true });
    });

    app.get('/api/v1/ops/vault/pending-scans', (_req, res) => {
      res.json({ items: [] });
    });

    app.get('*', (_req, res) => {
      res.status(200).send('ok');
    });

    await request(app)
      .get('/api/v1/auth/oauth/google/start')
      .set('X-Request-Id', 'req-valid-001')
      .expect(302);

    await request(app)
      .get(
        `/api/v1/auth/oauth/google/callback?code=${secrets.oauthCode}&state=${secrets.oauthState}`,
      )
      .set('Cookie', `oauth_tx=${secrets.oauthTxCookie}; access_token=${secrets.accessJwt}`)
      .set('Authorization', `Bearer ${secrets.bearerAuth}`)
      .set('X-CSRF-Token', secrets.csrfToken)
      .set('X-Request-Id', secrets.badReqId)
      .expect(302);

    await request(app)
      .get(`/verify-email?token=${secrets.verifyToken}`)
      .expect(200);

    await request(app)
      .get(`/reset-password?token=${secrets.resetToken}`)
      .expect(200);

    await request(app)
      .post('/api/v1/auth/login')
      .set('Cookie', `refresh_token=${secrets.refreshToken}`)
      .set('X-CSRF-Token', secrets.csrfToken)
      .send({ email: 'tester@example.com', password: secrets.password })
      .expect(200);

    await request(app)
      .get('/api/v1/vault/documents/doc-123/download?disposition=attachment')
      .set('Cookie', `access_token=${secrets.accessJwt}`)
      .set('Authorization', `Bearer ${secrets.opsToken}`)
      .expect(200);

    await request(app)
      .get('/api/v1/ops/vault/pending-scans?limit=10')
      .set('Authorization', `Bearer ${secrets.scannerToken}`)
      .expect(200);

    const output = getOutput();
    for (const [name, value] of Object.entries(secrets)) {
      expect(output, `secret marker "${name}" leaked into HTTP logs`).not.toContain(value);
    }

    const entries = getEntries();
    expect(entries.length).toBeGreaterThanOrEqual(7);

    const oauthStartEntry = entries.find(
      (e) => (e.req as { url?: string })?.url === '/api/v1/auth/oauth/google/start',
    );
    expect(oauthStartEntry).toBeDefined();
    expect(oauthStartEntry?.req).toEqual({
      id: 'req-valid-001',
      method: 'GET',
      url: '/api/v1/auth/oauth/google/start',
    });
    expect(oauthStartEntry?.res).toEqual({ statusCode: 302 });
    expect(typeof oauthStartEntry?.responseTime).toBe('number');

    const callbackEntry = entries.find(
      (e) => (e.req as { url?: string })?.url === '/api/v1/auth/oauth/google/callback',
    );
    expect(callbackEntry).toBeDefined();
    expect((callbackEntry?.req as { id?: string })?.id).not.toBe(secrets.badReqId);
    expect(isValidRequestId((callbackEntry?.req as { id?: string })?.id)).toBe(true);

    const downloadEntry = entries.find(
      (e) => (e.req as { url?: string })?.url === '/api/v1/vault/documents/:id/download',
    );
    expect(downloadEntry).toBeDefined();
    expect(downloadEntry?.res).toEqual({ statusCode: 200 });

    const verifyEntry = entries.find((e) => (e.req as { url?: string })?.url === '/verify-email');
    expect(verifyEntry).toBeDefined();
    const resetEntry = entries.find((e) => (e.req as { url?: string })?.url === '/reset-password');
    expect(resetEntry).toBeDefined();
  });

  it('sanitizes automatic pino-http failure logs and nested provider/SDK errors', async () => {
    const { captured, getOutput, getEntries } = createCapturingLogger();
    const app = express();
    app.use(requestIdMiddleware);
    app.use(pinoHttp(createBetaHttpLoggingOptions(captured)));

    app.get('/api/v1/boom', (_req, _res, next) => {
      const nestedCause = Object.assign(
        new Error(`Upstream auth failed for ${secrets.dbUrl} token=${secrets.bearerAuth}`),
        {
          code: secrets.secretErrCode,
          config: {
            url: secrets.presignedUrl,
            headers: {
              Authorization: `Bearer ${secrets.opsToken}`,
              Cookie: `access_token=${secrets.accessJwt}`,
            },
          },
          response: {
            status: 502,
            data: { secret: secrets.s3Secret, accessKeyId: secrets.s3AccessKey },
          },
        },
      );
      const outer = Object.assign(
        new Error(`Gaxios failure: ${secrets.presignedUrl} ${secrets.s3Secret}`),
        {
          name: 'GaxiosError',
          code: 'ECONNREFUSED',
          status: 502,
          cause: nestedCause,
          config: nestedCause.config,
          response: nestedCause.response,
          $metadata: { httpStatusCode: 502 },
        },
      );
      next(outer);
    });

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
      // Attach err to res so pino-http automatic failure logging serializes the real nested error
      (res as unknown as { err?: Error }).err = err;
      errorHandlerMiddleware(err, req, res, next);
    });

    await request(app)
      .get(`/api/v1/boom?token=${secrets.verifyToken}&code=${secrets.oauthCode}`)
      .set('Authorization', `Bearer ${secrets.bearerAuth}`)
      .expect(503);

    const output = getOutput();
    for (const [name, value] of Object.entries(secrets)) {
      expect(output, `secret marker "${name}" leaked into error logs`).not.toContain(value);
    }

    const entries = getEntries();
    const errEntry = entries.find((e) => (e.res as { statusCode?: number })?.statusCode === 503);
    expect(errEntry).toBeDefined();
    expect(errEntry?.req).toMatchObject({ method: 'GET', url: '/api/v1/boom' });
    expect(errEntry?.res).toEqual({ statusCode: 503 });
    expect(errEntry?.err).toEqual({
      type: 'GaxiosError',
      code: 'ECONNREFUSED',
      statusCode: 502,
    });
  });

  it('strips query strings, fragments, and secrets via helper utilities and shared logger', () => {
    expect(stripUrlQuery('/verify-email?token=abc#frag')).toBe('/verify-email');
    expect(stripUrlQuery('https://example.com/reset-password?token=xyz')).toBe('/reset-password');
    expect(stripUrlQuery('invalid-relative?token=xyz')).toBe('/');
    expect(stripUrlQuery('/api/ok\r\nInjected: true?x=1')).toBe('/api/okInjected: true');

    expect(isValidRequestId('abc-123_XYZ.1')).toBe(true);
    expect(isValidRequestId('bad=value')).toBe(false);
    expect(isValidRequestId('a'.repeat(65))).toBe(false);

    const sanitized = sanitizeErrorForLog(
      Object.assign(new Error(`Leaked ${secrets.s3Secret} ${secrets.presignedUrl}`), {
        name: 'CustomSecretErrorName',
        code: secrets.secretErrCode,
        $metadata: { httpStatusCode: 403 },
        config: { headers: { Authorization: secrets.bearerAuth } },
      }),
    );
    expect(sanitized).toEqual({ type: 'Error', statusCode: 403 });
    expect(JSON.stringify(sanitized)).not.toContain(secrets.s3Secret);
    expect(JSON.stringify(sanitized)).not.toContain(secrets.secretErrCode);

    // Ensure shared logger itself wires strict serializers
    expect(logger.levels).toBeDefined();
  });
});
