import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import nodemailer from 'nodemailer';
import { envSchema } from '../../src/config/env.js';
import {
  APPROVED_BREVO_API_URL,
  EmailService,
  EmailProviderError,
  deriveBrevoIdempotencyUuid,
  isApprovedBrevoApiUrl,
  parseEmailAddress,
  sanitizeProviderDiagnostic,
  emailService as singletonEmailService,
  type EmailServiceConfig,
} from '../../src/services/email.service.js';
import { readinessController } from '../../src/api/controllers/health.controller.js';
import * as dbConfig from '../../src/config/db.js';
import * as redisConfig from '../../src/config/redis.js';
import { storageService } from '../../src/services/storage.service.js';
import { notificationService } from '../../src/services/notification.service.js';
import {
  evaluateProductionPreflight,
  type PreflightDependencies,
} from '../../src/ops/preflight.js';

const FAKE_KEY = 'fake-brevo-test-key-0123456789abcdef';

function createBrevoConfig(
  overrides: Partial<EmailServiceConfig['brevo']> = {},
): EmailServiceConfig {
  return {
    provider: 'brevo',
    smtp: {
      host: 'localhost',
      port: 1025,
      secure: false,
      user: '',
      pass: '',
      from: 'Agree2Met <sender@example.com>',
      rejectUnauthorized: true,
    },
    brevo: {
      apiKey: FAKE_KEY,
      apiUrl: 'https://api.brevo.com/v3/smtp/email',
      timeoutMs: 5000,
      from: 'Agree2Met <sender@example.com>',
      ...overrides,
    },
  };
}

function createSmtpConfig(): EmailServiceConfig {
  return {
    provider: 'smtp',
    smtp: {
      host: 'localhost',
      port: 1025,
      secure: false,
      user: '',
      pass: '',
      from: 'Agree2Met <no-reply@agree2met.local>',
      rejectUnauthorized: false,
    },
    brevo: {
      apiKey: '',
      apiUrl: 'https://api.brevo.com/v3/smtp/email',
      timeoutMs: 5000,
      from: 'Agree2Met <no-reply@agree2met.local>',
    },
  };
}

function createPassingPreflightDeps(
  overrides: Partial<PreflightDependencies> = {},
): PreflightDependencies {
  const migrations = ['20261126092610_init'];
  return {
    checkDatabase: async () => true,
    getLocalMigrations: () => migrations,
    getAppliedMigrations: async () => [...migrations],
    checkRedis: async () => true,
    verifyStorageBucket: async () => ({ aclStatus: 'private-verified', corsMatched: true }),
    verifySmtp: async () => true,
    ...overrides,
  };
}

function createBaseProdEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    NODE_ENV: 'production',
    CLIENT_URL: 'https://app.example.com',
    COOKIE_DOMAIN: '.example.com',
    TRUST_PROXY: '1',
    JWT_ACCESS_SECRET: 'a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f09988',
    JWT_REFRESH_SECRET: '11223344556677889900aabbccddeeff00112233445566778899aabbccddeeff',
    SCANNER_MODE: 'clamav',
    SCANNER_ALLOW_SKIPPED_IN_PROD: 'false',
    PDF_ALLOW_NO_SANDBOX: 'false',
    PDF_ALLOW_NO_SANDBOX_IN_PROD: 'false',
    AI_PROVIDER: 'off',
    REGISTRATION_MODE: 'invite-only',
    SMTP_FROM: 'Agree2Met <sender@example.com>',
    ...overrides,
  };
}

describe('Phase 5 — Brevo HTTPS transactional email transport', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('environment schema validation', () => {
    const baseEnv = {
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      REDIS_URL: 'redis://localhost:6379',
    };

    it('defaults EMAIL_PROVIDER to smtp without requiring BREVO_API_KEY', () => {
      const parsed = envSchema.parse(baseEnv);
      expect(parsed.EMAIL_PROVIDER).toBe('smtp');
      expect(parsed.BREVO_API_KEY).toBe('');
    });

    it('accepts valid EMAIL_PROVIDER=brevo configuration over HTTPS', () => {
      const parsed = envSchema.parse({
        ...baseEnv,
        EMAIL_PROVIDER: 'brevo',
        BREVO_API_KEY: FAKE_KEY,
        BREVO_API_URL: 'https://api.brevo.com/v3/smtp/email',
        SMTP_FROM: 'Agree2Met <sender@example.com>',
      });
      expect(parsed.EMAIL_PROVIDER).toBe('brevo');
      expect(parsed.BREVO_TIMEOUT_MS).toBe(10000);
    });

    it('rejects missing, blank, or placeholder BREVO_API_KEY when EMAIL_PROVIDER=brevo', () => {
      for (const badKey of ['', '   ', 'REPLACE_WITH_BREVO_KEY']) {
        const res = envSchema.safeParse({
          ...baseEnv,
          EMAIL_PROVIDER: 'brevo',
          BREVO_API_KEY: badKey,
          SMTP_FROM: 'Agree2Met <sender@example.com>',
        });
        expect(res.success).toBe(false);
      }
    });

    it('rejects arbitrary HTTPS hosts, wrong paths, queries, userinfo, and custom ports in BREVO_API_URL', () => {
      const disallowedUrls = [
        'http://api.brevo.com/v3/smtp/email',
        'https://evil.example.com/v3/smtp/email',
        'https://api.brevo.com/v3/other',
        'https://api.brevo.com/v3/smtp/email?redirect=1',
        'https://api.brevo.com/v3/smtp/email#frag',
        'https://user:pass@api.brevo.com/v3/smtp/email',
        'https://api.brevo.com:8443/v3/smtp/email',
        'https://api.brevo.com.attacker.example/v3/smtp/email',
      ];

      expect(isApprovedBrevoApiUrl(APPROVED_BREVO_API_URL)).toBe(true);
      for (const badUrl of disallowedUrls) {
        expect(isApprovedBrevoApiUrl(badUrl)).toBe(false);
        const res = envSchema.safeParse({
          ...baseEnv,
          EMAIL_PROVIDER: 'brevo',
          BREVO_API_KEY: FAKE_KEY,
          BREVO_API_URL: badUrl,
          SMTP_FROM: 'Agree2Met <sender@example.com>',
        });
        expect(res.success).toBe(false);
      }

      const badFrom = envSchema.safeParse({
        ...baseEnv,
        EMAIL_PROVIDER: 'brevo',
        BREVO_API_KEY: FAKE_KEY,
        SMTP_FROM: 'invalid-sender',
      });
      expect(badFrom.success).toBe(false);
    });

    it('rejects unsupported EMAIL_PROVIDER values', () => {
      const res = envSchema.safeParse({
        ...baseEnv,
        EMAIL_PROVIDER: 'sendgrid',
      });
      expect(res.success).toBe(false);
    });
  });

  describe('address parsing and diagnostic redaction', () => {
    it('parses display-name and bare email addresses and strips CRLF', () => {
      expect(parseEmailAddress('Agree2Met <sender@example.com>')).toEqual({
        email: 'sender@example.com',
        name: 'Agree2Met',
      });
      expect(parseEmailAddress('"Agree2Met Team" <sender@example.com>')).toEqual({
        email: 'sender@example.com',
        name: 'Agree2Met Team',
      });
      expect(parseEmailAddress('recipient@example.com')).toEqual({
        email: 'recipient@example.com',
      });
    });

    it('rejects malformed addresses and CRLF header injection', () => {
      expect(() => parseEmailAddress('not-an-email')).toThrowError(EmailProviderError);
      expect(() => parseEmailAddress('victim@example.com\r\nBcc: attacker@evil.com')).toThrowError(
        EmailProviderError,
      );
    });

    it('redacts API keys, xkeysib prefixes, URLs, and tokens from diagnostics', () => {
      const raw = `Error for ${FAKE_KEY} and xkeysib-abcd1234567890 at https://app.example.com/reset?token=supersecret123`;
      const sanitized = sanitizeProviderDiagnostic(raw, FAKE_KEY);
      expect(sanitized).not.toContain(FAKE_KEY);
      expect(sanitized).not.toContain('xkeysib-abcd1234567890');
      expect(sanitized).not.toContain('supersecret123');
      expect(sanitized).not.toContain('https://app.example.com');
      expect(sanitized).toContain('[REDACTED]');
    });
  });

  describe('Brevo HTTPS API dispatch', () => {
    it('dispatches valid HTTPS POST with sender, recipients, HTML/text, delivery header, and redirect:error', async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ messageId: '<brevo-msg-001@smtp-relay.mailin.fr>' }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        }),
      );

      const service = new EmailService(createBrevoConfig(), fetchMock as unknown as typeof fetch);
      const info = await service.sendEmail({
        to: ['alice@example.com', 'Bob <bob@example.com>'],
        subject: 'Agreement invitation\r\nInjected: nope',
        html: '<p>Hello world</p>',
        text: 'Hello world',
        deliveryId: 'del-12345',
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.brevo.com/v3/smtp/email');
      expect(init.method).toBe('POST');
      expect(init.redirect).toBe('error');
      expect(init.signal).toBeInstanceOf(AbortSignal);

      const headers = init.headers as Record<string, string>;
      expect(headers['api-key']).toBe(FAKE_KEY);
      expect(headers['content-type']).toBe('application/json');

      const body = JSON.parse(String(init.body));
      expect(body).toEqual({
        sender: { name: 'Agree2Met', email: 'sender@example.com' },
        to: [
          { email: 'alice@example.com' },
          { name: 'Bob', email: 'bob@example.com' },
        ],
        subject: 'Agreement invitation Injected: nope',
        htmlContent: '<p>Hello world</p>',
        textContent: 'Hello world',
        headers: {
          'X-Agree2Met-Delivery-Id': 'del-12345',
          idempotencyKey: deriveBrevoIdempotencyUuid('del-12345'),
        },
      });

      expect(info.messageId).toBe('<brevo-msg-001@smtp-relay.mailin.fr>');
      expect(info.accepted).toEqual(['alice@example.com', 'bob@example.com']);
    });

    it('derives deterministic UUID idempotencyKey, reuses it on retry, and classifies duplicate_parameter as non-retryable', async () => {
      const uuid1 = deriveBrevoIdempotencyUuid('del-same-1');
      const uuid2 = deriveBrevoIdempotencyUuid('del-same-1');
      const uuid3 = deriveBrevoIdempotencyUuid('del-different-2');
      expect(uuid1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(uuid1).toBe(uuid2);
      expect(uuid1).not.toBe(uuid3);

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ message: 'Upstream temporarily unavailable' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ code: 'duplicate_parameter', message: 'Duplicate idempotencyKey' }), {
            status: 400,
            headers: { 'content-type': 'application/json' },
          }),
        );

      const service = new EmailService(createBrevoConfig(), fetchMock as unknown as typeof fetch);

      // Attempt 1: ambiguous 503 (retryable)
      await expect(
        service.sendEmail({
          to: 'alice@example.com',
          subject: 'Verify email',
          text: 'Hello',
          deliveryId: 'del-same-1',
        }),
      ).rejects.toMatchObject({ code: 'EMAIL_PROVIDER_ERROR', retryable: true });

      // Attempt 2: retry reuses exact same UUID and receives duplicate_parameter (non-retryable)
      await expect(
        service.sendEmail({
          to: 'alice@example.com',
          subject: 'Verify email',
          text: 'Hello',
          deliveryId: 'del-same-1',
        }),
      ).rejects.toMatchObject({ code: 'EMAIL_DUPLICATE_SUPPRESSED', retryable: false });

      const body1 = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
      const body2 = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
      expect(body1.headers.idempotencyKey).toBe(uuid1);
      expect(body2.headers.idempotencyKey).toBe(uuid1);

      // Without deliveryId, duplicate_parameter stays EMAIL_INVALID_REQUEST
      const fetchNoKey = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 'duplicate_parameter', message: 'Duplicate email in to' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }),
      );
      const serviceNoKey = new EmailService(createBrevoConfig(), fetchNoKey as unknown as typeof fetch);
      await expect(
        serviceNoKey.sendEmail({ to: 'alice@example.com', subject: 'Test', text: 'Hi' }),
      ).rejects.toMatchObject({ code: 'EMAIL_INVALID_REQUEST', retryable: false });
      const bodyNoKey = JSON.parse(String((fetchNoKey.mock.calls[0] as [string, RequestInit])[1].body));
      expect(bodyNoKey.headers).toBeUndefined();
    });

    it('fails closed with EMAIL_CONFIG_ERROR when API key is missing or endpoint is not allowlisted', async () => {
      const fetchMock = vi.fn();
      const missingKeyService = new EmailService(
        createBrevoConfig({ apiKey: '' }),
        fetchMock as unknown as typeof fetch,
      );
      await expect(
        missingKeyService.sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'Hi' }),
      ).rejects.toMatchObject({ code: 'EMAIL_CONFIG_ERROR', retryable: false });

      for (const badUrl of [
        'http://api.brevo.com/v3/smtp/email',
        'https://evil.example.com/v3/smtp/email',
      ]) {
        const badUrlService = new EmailService(
          createBrevoConfig({ apiUrl: badUrl }),
          fetchMock as unknown as typeof fetch,
        );
        await expect(
          badUrlService.sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'Hi' }),
        ).rejects.toMatchObject({ code: 'EMAIL_CONFIG_ERROR', retryable: false });
      }

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
      [400, 'EMAIL_INVALID_REQUEST', false],
      [401, 'EMAIL_AUTH_FAILED', false],
      [403, 'EMAIL_FORBIDDEN', false],
      [429, 'EMAIL_RATE_LIMITED', true],
      [500, 'EMAIL_PROVIDER_ERROR', true],
      [503, 'EMAIL_PROVIDER_ERROR', true],
      [302, 'EMAIL_REDIRECT_BLOCKED', false],
    ])('classifies HTTP %i as %s (retryable=%s) without leaking secrets or falling back to SMTP', async (status, expectedCode, expectedRetryable) => {
      const smtpSpy = vi.spyOn(nodemailer, 'createTransport');
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 'error_code',
            message: `Rejected for key ${FAKE_KEY} at https://app.example.com/verify?token=topsecret`,
          }),
          { status, headers: { 'content-type': 'application/json' } },
        ),
      );

      const service = new EmailService(createBrevoConfig(), fetchMock as unknown as typeof fetch);

      try {
        await service.sendEmail({
          to: 'user@example.com',
          subject: 'Verify account',
          html: '<p>Sensitive link</p>',
        });
        expect.unreachable('Expected sendEmail to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(EmailProviderError);
        const e = err as EmailProviderError;
        expect(e.code).toBe(expectedCode);
        expect(e.statusCode).toBe(status);
        expect(e.retryable).toBe(expectedRetryable);
        expect(e.message).not.toContain(FAKE_KEY);
        expect(e.message).not.toContain('topsecret');
        expect(smtpSpy).not.toHaveBeenCalled();
      }
    });

    it('classifies request timeouts as retryable EMAIL_TIMEOUT', async () => {
      const fetchMock = vi.fn().mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => {
              const abortErr = new Error('The operation was aborted.');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          }),
      );

      const service = new EmailService(
        createBrevoConfig({ timeoutMs: 25 }),
        fetchMock as unknown as typeof fetch,
      );

      await expect(
        service.sendEmail({ to: 'user@example.com', subject: 'Timeout test', text: 'Hi' }),
      ).rejects.toMatchObject({
        code: 'EMAIL_TIMEOUT',
        retryable: true,
        provider: 'brevo',
      });
    });

    it('classifies generic network failures as retryable EMAIL_NETWORK_ERROR', async () => {
      const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
      const service = new EmailService(createBrevoConfig(), fetchMock as unknown as typeof fetch);

      await expect(
        service.sendEmail({ to: 'user@example.com', subject: 'Net test', text: 'Hi' }),
      ).rejects.toMatchObject({
        code: 'EMAIL_NETWORK_ERROR',
        retryable: true,
        provider: 'brevo',
      });
    });

    it('checks Brevo health locally as config_only with connectivityVerified=false without calling fetch', async () => {
      const fetchMock = vi.fn();
      const healthyService = new EmailService(
        createBrevoConfig(),
        fetchMock as unknown as typeof fetch,
      );
      expect(await healthyService.getEmailHealthStatus()).toEqual({
        healthy: true,
        provider: 'brevo',
        checkMode: 'config_only',
        connectivityVerified: false,
      });
      expect(await healthyService.checkEmailHealth()).toBe(true);
      expect(await healthyService.checkSmtpHealth()).toBe(true);

      const badService = new EmailService(
        createBrevoConfig({ apiKey: 'REPLACE_WITH_KEY' }),
        fetchMock as unknown as typeof fetch,
      );
      expect(await badService.getEmailHealthStatus()).toEqual({
        healthy: false,
        provider: 'brevo',
        checkMode: 'config_only',
        connectivityVerified: false,
      });
      expect(await badService.checkEmailHealth()).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('surfaces config_only / connectivityVerified=false explicitly on OPS-authenticated /health/ready in Brevo mode', async () => {
      const origOpsToken = process.env.OPS_TOKEN;
      process.env.OPS_TOKEN = 'unit-test-ops-token-brevo-health-check';
      vi.spyOn(dbConfig, 'checkDatabaseHealth').mockResolvedValue(true);
      vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue(true);
      vi.spyOn(storageService, 'checkStorageHealth').mockResolvedValue(true);
      vi.spyOn(singletonEmailService, 'getProvider').mockReturnValue('brevo');
      vi.spyOn(singletonEmailService, 'checkSmtpHealth').mockResolvedValue(true);

      let body: any = null;
      let statusCode = 0;
      const res = {
        setHeader() { return this; },
        status(code: number) { statusCode = code; return this; },
        json(payload: any) { body = payload; return this; },
      } as unknown as Response;

      try {
        await readinessController(
          { headers: { authorization: `Bearer ${process.env.OPS_TOKEN}` } } as unknown as Request,
          res,
        );
        expect(statusCode).toBe(200);
        expect(body.data.email).toEqual({
          provider: 'brevo',
          checkMode: 'config_only',
          configValid: true,
          connectivityVerified: false,
        });
      } finally {
        if (origOpsToken === undefined) delete process.env.OPS_TOKEN;
        else process.env.OPS_TOKEN = origOpsToken;
      }
    });
  });

  describe('existing SMTP transport preservation', () => {
    it('uses nodemailer sendMail and verify when EMAIL_PROVIDER=smtp', async () => {
      const sendMailMock = vi.fn().mockResolvedValue({ messageId: '<smtp-001@agree2met.local>' });
      const verifyMock = vi.fn().mockResolvedValue(true);
      vi.spyOn(nodemailer, 'createTransport').mockReturnValue({
        sendMail: sendMailMock,
        verify: verifyMock,
      } as any);

      const fetchMock = vi.fn();
      const service = new EmailService(createSmtpConfig(), fetchMock as unknown as typeof fetch);
      expect(service.getProvider()).toBe('smtp');

      const info = await service.sendEmail({
        to: 'catcher@agree2met.local',
        subject: 'SMTP test',
        text: 'Hello via Mailpit',
      });

      expect(sendMailMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(info.messageId).toBe('<smtp-001@agree2met.local>');
      expect(await service.checkSmtpHealth()).toBe(true);
      expect(verifyMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('production preflight email_configured check', () => {
    it('passes when EMAIL_PROVIDER=brevo is properly configured over HTTPS without calling verifySmtp', async () => {
      const verifySmtp = vi.fn().mockResolvedValue(true);
      const report = await evaluateProductionPreflight(
        createBaseProdEnv({
          EMAIL_PROVIDER: 'brevo',
          BREVO_API_KEY: FAKE_KEY,
          BREVO_API_URL: 'https://api.brevo.com/v3/smtp/email',
        }),
        createPassingPreflightDeps({ verifySmtp }),
      );
      expect(report.passed).toBe(true);
      expect(report.checks.find((c) => c.name === 'email_configured')?.status).toBe('PASS');
      expect(verifySmtp).not.toHaveBeenCalled();
    });

    it('records EMAIL_DUPLICATE_SUPPRESSED as terminal DUPLICATE_SUPPRESSED in outbox without marking FAILED or retrying', async () => {
      const deliveryRow = {
        id: 'del-dup-1',
        recipientEmail: 'alice@example.com',
        subject: 'Agreement notification',
        payload: { html: '<p>Hello</p>', text: 'Hello' },
        status: 'PENDING',
        sendAfter: new Date(Date.now() - 5000),
        attemptCount: 2,
      };
      const findUniqueSpy = vi
        .spyOn(dbConfig.prisma.notificationDelivery, 'findUnique')
        .mockResolvedValueOnce(deliveryRow as any)
        .mockResolvedValueOnce({ ...deliveryRow, status: 'DUPLICATE_SUPPRESSED' } as any);
      const updateSpy = vi
        .spyOn(dbConfig.prisma.notificationDelivery, 'update')
        .mockResolvedValue({ ...deliveryRow, status: 'DUPLICATE_SUPPRESSED' } as any);
      const sendSpy = vi.spyOn(singletonEmailService, 'sendEmail').mockRejectedValue(
        new EmailProviderError({
          message: 'Brevo suppressed duplicate request (HTTP 400 duplicate_parameter)',
          code: 'EMAIL_DUPLICATE_SUPPRESSED',
          provider: 'brevo',
          statusCode: 400,
          retryable: false,
        }),
      );

      // First call catches EMAIL_DUPLICATE_SUPPRESSED, sets DUPLICATE_SUPPRESSED (NOT FAILED), returns skipped without throwing
      const firstResult = await notificationService.executeDeliveryById('del-dup-1');
      expect(firstResult).toEqual({ delivered: false, skipped: true });
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(updateSpy).toHaveBeenCalledWith({
        where: { id: 'del-dup-1' },
        data: {
          status: 'DUPLICATE_SUPPRESSED',
          attemptCount: { increment: 1 },
          lastError:
            'Duplicate retry suppressed by provider idempotencyKey (prior request accepted within 30m window)',
        },
      });

      // Subsequent recovery/retry invocation skips cleanly without calling sendEmail again
      const secondResult = await notificationService.executeDeliveryById('del-dup-1');
      expect(secondResult).toEqual({ delivered: false, skipped: true });
      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(findUniqueSpy).toHaveBeenCalledTimes(2);
    });

    it('fails preflight when EMAIL_PROVIDER=brevo has missing key, unapproved URL, or unknown provider', async () => {
      const noKey = await evaluateProductionPreflight(
        createBaseProdEnv({ EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: '' }),
        createPassingPreflightDeps(),
      );
      expect(noKey.checks.find((c) => c.name === 'email_configured')?.status).toBe('FAIL');

      for (const badUrl of [
        'http://api.brevo.com/v3/smtp/email',
        'https://evil.example.com/v3/smtp/email',
      ]) {
        const badUrlReport = await evaluateProductionPreflight(
          createBaseProdEnv({
            EMAIL_PROVIDER: 'brevo',
            BREVO_API_KEY: FAKE_KEY,
            BREVO_API_URL: badUrl,
          }),
          createPassingPreflightDeps(),
        );
        expect(badUrlReport.checks.find((c) => c.name === 'email_configured')?.status).toBe('FAIL');
      }

      const unknownProvider = await evaluateProductionPreflight(
        createBaseProdEnv({ EMAIL_PROVIDER: 'mailgun' }),
        createPassingPreflightDeps(),
      );
      expect(unknownProvider.checks.find((c) => c.name === 'email_configured')?.status).toBe('FAIL');
    });
  });
});
