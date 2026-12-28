import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { prisma } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { createBetaApp } from '../../src/beta-app.js';
import { storageService } from '../../src/services/storage.service.js';
import { emailService, EmailProviderError } from '../../src/services/email.service.js';
import { securityEmailOutboxService } from '../../src/services/security-email-outbox.service.js';
import {
  GoogleOAuthService,
  openOAuthTransaction,
  sealOAuthTransaction,
} from '../../src/services/google-oauth.service.js';
import { assertBetaEnrollmentAllowed } from '../../src/services/beta-enrollment.service.js';
import { vaultService } from '../../src/services/vault.service.js';
import { hashPassword } from '../../src/utils/password.util.js';
import { hashToken } from '../../src/utils/crypto.util.js';
import {
  scanBufferWithClamAv,
  processPendingItem,
} from '../../ops/vault-scan-worker.mjs';

const TEST_PREFIX = `beta-v1-test-${Date.now()}`;
const USER_A_EMAIL = `${TEST_PREFIX}-a@example.test`;
const USER_B_EMAIL = `${TEST_PREFIX}-b@example.test`;
const STRONG_PASS = 'BetaSecurePass!2026';

// Standard harmless antivirus test string (EICAR) — triggers ClamAV without real malware.
const EICAR_PART1 = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$';
const EICAR_PART2 = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const EICAR_BUF = Buffer.from(EICAR_PART1 + EICAR_PART2, 'ascii');

function extractCookieValue(setCookies: string[] | undefined, name: string): string {
  for (const c of setCookies ?? []) {
    if (c.startsWith(`${name}=`)) {
      return c.split(';')[0]!.slice(name.length + 1);
    }
  }
  return '';
}

function buildCookieHeader(setCookies: string[] | undefined): string {
  return (setCookies ?? []).map((c) => c.split(';')[0]!).join('; ');
}

function extractTokenFromEmail(text: string | undefined): string {
  const m = text?.match(/token=([A-Za-z0-9_-]+)/);
  return m?.[1] ?? '';
}

describe('Public Beta v1.0 — End-to-End Security, Isolation, OAuth, Outbox & Quarantine', () => {
  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];
  const originalRegMode = env.REGISTRATION_MODE;
  const originalBetaEnroll = env.BETA_ENROLLMENT_ENABLED;
  const originalMaxUsers = env.BETA_MAX_USERS;
  const originalMaxPerHour = env.BETA_MAX_SIGNUPS_PER_HOUR;
  const originalPerUserBytes = env.BETA_MAX_STORAGE_BYTES_PER_USER;
  const originalGlobalBytes = env.BETA_GLOBAL_STORAGE_BYTES;
  const originalScannerToken = env.SCANNER_WORKER_TOKEN;
  const originalGoogleEnabled = env.GOOGLE_OAUTH_ENABLED;

  beforeAll(async () => {
    (env as any).REGISTRATION_MODE = 'open';
    (env as any).BETA_ENROLLMENT_ENABLED = true;
    (env as any).BETA_MAX_USERS = 1000;
    (env as any).BETA_MAX_SIGNUPS_PER_HOUR = 1000;
    (env as any).BETA_MAX_STORAGE_BYTES_PER_USER = 25 * 1024 * 1024;
    (env as any).BETA_GLOBAL_STORAGE_BYTES = 2684354560;
    (env as any).SCANNER_WORKER_TOKEN = 'beta-test-scanner-worker-token-0123456789abcdef';
    (env as any).GOOGLE_OAUTH_ENABLED = true;
    await storageService.ensureBucket();
  });

  afterAll(async () => {
    (env as any).REGISTRATION_MODE = originalRegMode;
    (env as any).BETA_ENROLLMENT_ENABLED = originalBetaEnroll;
    (env as any).BETA_MAX_USERS = originalMaxUsers;
    (env as any).BETA_MAX_SIGNUPS_PER_HOUR = originalMaxPerHour;
    (env as any).BETA_MAX_STORAGE_BYTES_PER_USER = originalPerUserBytes;
    (env as any).BETA_GLOBAL_STORAGE_BYTES = originalGlobalBytes;
    (env as any).SCANNER_WORKER_TOKEN = originalScannerToken;
    (env as any).GOOGLE_OAUTH_ENABLED = originalGoogleEnabled;

    // Clean up test users, orgs, outbox rows
    for (const email of [USER_A_EMAIL, USER_B_EMAIL, `${TEST_PREFIX}-oauth@example.test`, `${TEST_PREFIX}-del@example.test`]) {
      const u = await prisma.user.findUnique({ where: { email }, include: { memberships: true } });
      if (u) {
        await vaultService.deleteAllForUser(u.id).catch(() => {});
        const orgIds = u.memberships.map((m) => m.organizationId);
        await prisma.user.delete({ where: { id: u.id } }).catch(() => {});
        for (const oid of orgIds) {
          const rem = await prisma.organizationMember.count({ where: { organizationId: oid } });
          if (rem === 0) {
            await prisma.organization.delete({ where: { id: oid } }).catch(() => {});
          }
        }
      }
      await prisma.securityEmailOutbox.deleteMany({ where: { recipientEmail: email } }).catch(() => {});
    }
    for (const id of createdUserIds) {
      await prisma.user.delete({ where: { id } }).catch(() => {});
    }
    for (const oid of createdOrgIds) {
      await prisma.organization.delete({ where: { id: oid } }).catch(() => {});
    }
    vi.restoreAllMocks();
  });

  it('excludes unsupported signing, execution, AI, reminder, and agreement routes on beta app', async () => {
    const app = createBetaApp();
    for (const route of ['/api/v1/agreements', '/api/v1/signing', '/api/v1/ai', '/api/v1/reminders', '/api/v1/organizations']) {
      const res = await request(app).get(route);
      expect(res.status).toBe(404);
    }
    const live = await request(app).get('/health/live');
    expect(live.status).toBe(200);
    expect(live.headers['x-agree2met-profile']).toBe('public-beta-v1');
  });

  it('enforces real two-account lifecycle, email verification, persistent sessions across restart, password reset revocation, and strict isolation', async () => {
    const sentEmails: Array<{ to: string; text?: string }> = [];
    const sendSpy = vi.spyOn(emailService, 'sendEmail').mockImplementation(async (opts) => {
      sentEmails.push({ to: String(opts.to), text: opts.text });
      return { messageId: `<mock-${Date.now()}>` } as any;
    });

    const app1 = createBetaApp();

    // 1. Register User A & duplicate anti-enumeration
    const regA = await request(app1)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ firstName: 'Alice', lastName: 'Beta', email: USER_A_EMAIL, password: STRONG_PASS });
    expect(regA.status).toBe(201);

    const dupA = await request(app1)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ firstName: 'Alice', lastName: 'Beta', email: USER_A_EMAIL, password: STRONG_PASS });
    expect(dupA.status).toBe(202);
    expect(dupA.body.message).toBe(regA.body.message);

    // Outbox payload scrubbed after SENT
    const outboxA = await prisma.securityEmailOutbox.findFirst({
      where: { recipientEmail: USER_A_EMAIL, purpose: 'VERIFY_EMAIL' },
    });
    expect(outboxA?.status).toBe('SENT');
    expect(outboxA?.payloadJson).toEqual({});

    const verifyTokenA = extractTokenFromEmail(sentEmails.find((e) => e.to === USER_A_EMAIL)?.text);
    expect(verifyTokenA.length).toBeGreaterThan(20);

    // Verify User A
    const verA = await request(app1)
      .post('/api/v1/auth/verify-email')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: verifyTokenA });
    expect(verA.status).toBe(200);

    // Register & verify User B
    const regB = await request(app1)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ firstName: 'Bob', lastName: 'Beta', email: USER_B_EMAIL, password: STRONG_PASS });
    expect(regB.status).toBe(201);
    const verifyTokenB = extractTokenFromEmail(sentEmails.find((e) => e.to === USER_B_EMAIL)?.text);
    expect(
      (await request(app1).post('/api/v1/auth/verify-email').set('X-Requested-With', 'XMLHttpRequest').send({ token: verifyTokenB })).status,
    ).toBe(200);

    // 2. Login A & B
    const loginA = await request(app1)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: USER_A_EMAIL, password: STRONG_PASS });
    expect(loginA.status).toBe(200);
    const cookiesA = loginA.headers['set-cookie'] as unknown as string[];
    const cookieHeaderA = buildCookieHeader(cookiesA);
    const csrfA = extractCookieValue(cookiesA, 'csrf_token');

    const loginB = await request(app1)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: USER_B_EMAIL, password: STRONG_PASS });
    expect(loginB.status).toBe(200);
    const cookiesB = loginB.headers['set-cookie'] as unknown as string[];
    const cookieHeaderB = buildCookieHeader(cookiesB);
    const csrfB = extractCookieValue(cookiesB, 'csrf_token');

    // 3. Session persists across fresh app instance (simulates Render restart)
    const app2 = createBetaApp();
    const meA = await request(app2).get('/api/v1/auth/me').set('Cookie', cookieHeaderA);
    expect(meA.status).toBe(200);

    // Empty personal workspace (zero mock data)
    const usageA = await request(app2).get('/api/v1/vault/usage').set('Cookie', cookieHeaderA);
    expect(usageA.status).toBe(200);
    expect(usageA.body.data.documentCount).toBe(0);
    expect(usageA.body.data.usedBytes).toBe(0);

    // 4. Upload document as User A -> PENDING_SCAN -> fail-closed 403
    const validText = Buffer.from('Agree2Met clean synthetic beta document.\n', 'utf8');
    const upA = await request(app2)
      .post('/api/v1/vault/documents')
      .set('Cookie', cookieHeaderA)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-CSRF-Token', csrfA)
      .attach('file', validText, { filename: 'contract-notes.txt', contentType: 'text/plain' });
    expect(upA.status).toBe(201);
    const docIdA = upA.body.data.document.id as string;
    expect(upA.body.data.document.scanStatus).toBe('PENDING_SCAN');
    expect(JSON.stringify(upA.body)).not.toContain('storageKey');
    expect(JSON.stringify(upA.body)).not.toContain('beta-quarantine');

    // Unscanned download MUST return 403
    const dlBlocked = await request(app2)
      .get(`/api/v1/vault/documents/${docIdA}/download`)
      .set('Cookie', cookieHeaderA);
    expect(dlBlocked.status).toBe(403);
    expect(dlBlocked.body.error.code).toBe('DOCUMENT_SCAN_PENDING');

    // Cross-user isolation: User B MUST receive 404 on A's document
    expect(
      (await request(app2).get(`/api/v1/vault/documents/${docIdA}`).set('Cookie', cookieHeaderB)).status,
    ).toBe(404);
    expect(
      (await request(app2).get(`/api/v1/vault/documents/${docIdA}/download`).set('Cookie', cookieHeaderB)).status,
    ).toBe(404);
    expect(
      (
        await request(app2)
          .delete(`/api/v1/vault/documents/${docIdA}`)
          .set('Cookie', cookieHeaderB)
          .set('X-Requested-With', 'XMLHttpRequest')
          .set('X-CSRF-Token', csrfB)
      ).status,
    ).toBe(404);

    // 5. Run real local Docker ClamAV scan worker logic -> CLEAN -> download unlocked!
    const pendingRes = await request(app2)
      .get('/api/v1/ops/vault/pending-scans')
      .set('Authorization', `Bearer ${env.SCANNER_WORKER_TOKEN}`);
    expect(pendingRes.status).toBe(200);
    const pendingItem = pendingRes.body.data.items.find((i: any) => i.id === docIdA);
    expect(pendingItem).toBeDefined();

    const cleanScanResult = await scanBufferWithClamAv(validText, { host: '127.0.0.1', port: 3310 });
    expect(cleanScanResult.status).toBe('CLEAN');

    const promoted = await processPendingItem(pendingItem, {
      s3: (storageService as any).client,
      bucket: env.STORAGE_BUCKET,
      scanFn: async (buf: Buffer) => scanBufferWithClamAv(buf, { host: '127.0.0.1', port: 3310 }),
      reportFn: async (id: string, payload: any) => {
        const rep = await request(app2)
          .post(`/api/v1/ops/vault/${id}/scan-result`)
          .set('Authorization', `Bearer ${env.SCANNER_WORKER_TOKEN}`)
          .set('X-Requested-With', 'XMLHttpRequest')
          .send(payload);
        expect(rep.status).toBe(200);
      },
    });
    expect(promoted.status).toBe('CLEAN');

    const dlClean = await request(app2)
      .get(`/api/v1/vault/documents/${docIdA}/download`)
      .set('Cookie', cookieHeaderA);
    expect(dlClean.status).toBe(200);
    expect(dlClean.body.data.downloadUrl).toBeDefined();

    // 6. Real local ClamAV blocks EICAR test string (INFECTED)
    const eicarScan = await scanBufferWithClamAv(EICAR_BUF, { host: '127.0.0.1', port: 3310 });
    expect(eicarScan.status).toBe('INFECTED');

    // Scanner daemon unreachable -> fail-closed SCAN_ERROR
    const errScan = await scanBufferWithClamAv(validText, { host: '127.0.0.1', port: 65531, timeoutMs: 500 });
    expect(errScan.status).toBe('SCAN_ERROR');

    // 7. Password reset revokes all prior sessions
    const forgot = await request(app2)
      .post('/api/v1/auth/forgot-password')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: USER_A_EMAIL });
    expect(forgot.status).toBe(200);
    const resetEmails = sentEmails.filter((e) => e.to === USER_A_EMAIL);
    const resetToken = extractTokenFromEmail(resetEmails[resetEmails.length - 1]?.text);
    expect(resetToken.length).toBeGreaterThan(20);

    const reset = await request(app2)
      .post('/api/v1/auth/reset-password')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: resetToken, password: 'NewBetaSecurePass!2027' });
    expect(reset.status).toBe(200);

    const afterResetMe = await request(app2).get('/api/v1/auth/me').set('Cookie', cookieHeaderA);
    expect(afterResetMe.status).toBe(401);

    // User B remains completely unaffected
    const meB = await request(app2).get('/api/v1/auth/me').set('Cookie', cookieHeaderB);
    expect(meB.status).toBe(200);

    // 8. Delete User A's doc via User A fails after session revoke; restore login & delete
    const reloginA = await request(app2)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: USER_A_EMAIL, password: 'NewBetaSecurePass!2027' });
    expect(reloginA.status).toBe(200);
    const newCookiesA = reloginA.headers['set-cookie'] as unknown as string[];
    const delDoc = await request(app2)
      .delete(`/api/v1/vault/documents/${docIdA}`)
      .set('Cookie', buildCookieHeader(newCookiesA))
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-CSRF-Token', extractCookieValue(newCookiesA, 'csrf_token'));
    expect(delDoc.status).toBe(200);

    sendSpy.mockRestore();
  });

  it('enforces Google OAuth PKCE/state/nonce, refuses auto-linking matching email, and prevents duplicate identity binding', async () => {
    const oauthEmail = `${TEST_PREFIX}-oauth@example.test`;
    const mockGoogleSub = `google-sub-${Date.now()}`;
    let mockClaims = {
      sub: mockGoogleSub,
      email: USER_B_EMAIL, // matches existing LOCAL User B!
      emailVerified: true,
      givenName: 'Bob',
      familyName: 'Beta',
      name: 'Bob Beta',
      iss: 'https://accounts.google.com',
      aud: 'test-client-id',
      exp: Math.floor(Date.now() / 1000) + 3600,
    };

    const oauthSvc = new GoogleOAuthService(() => ({
      generateAuthUrl: ({ state, nonce, codeChallenge }) =>
        `https://accounts.google.com/o/oauth2/v2/auth?state=${state}&nonce=${nonce}&code_challenge=${codeChallenge}&code_challenge_method=S256`,
      exchangeCodeAndVerifyIdToken: async () => mockClaims,
    }));

    // PKCE + state + signed cookie survive restart
    const started = oauthSvc.startFlow();
    expect(started.authUrl).toContain('code_challenge_method=S256');
    const opened = openOAuthTransaction(started.cookieValue);
    expect(opened?.state).toBeTruthy();

    // Tampered cookie rejected
    expect(openOAuthTransaction(`${started.cookieValue}tamper`)).toBeNull();

    // Mismatched state rejected
    await expect(
      oauthSvc.handleCallback({
        code: 'fake-code',
        state: 'wrong-state',
        rawTxCookie: started.cookieValue,
      }),
    ).rejects.toThrow(/state/i);

    // Unlinked matching LOCAL email MUST return link_required (NO auto-link!)
    const noAutoLink = await oauthSvc.handleCallback({
      code: 'fake-code',
      state: opened!.state,
      rawTxCookie: started.cookieValue,
    });
    expect(noAutoLink.outcome).toBe('link_required');

    // Unverified Google email rejected (use a fresh transaction since prior txId is consumed!)
    const startedUnverified = oauthSvc.startFlow();
    const openedUnverified = openOAuthTransaction(startedUnverified.cookieValue)!;
    mockClaims = { ...mockClaims, emailVerified: false };
    await expect(
      oauthSvc.handleCallback({
        code: 'fake-code',
        state: openedUnverified.state,
        rawTxCookie: startedUnverified.cookieValue,
      }),
    ).rejects.toThrow(/verified/i);

    // Server-side replay of an already-consumed OAuth transaction MUST fail even across a fresh service instance
    const oauthSvcAfterRestart = new GoogleOAuthService(() => ({
      generateAuthUrl: ({ state, nonce, codeChallenge }) =>
        `https://accounts.google.com/o/oauth2/v2/auth?state=${state}&nonce=${nonce}&code_challenge=${codeChallenge}&code_challenge_method=S256`,
      exchangeCodeAndVerifyIdToken: async () => ({ ...mockClaims, emailVerified: true }),
    }));
    await expect(
      oauthSvcAfterRestart.handleCallback({
        code: 'fake-code',
        state: opened!.state,
        rawTxCookie: started.cookieValue,
      }),
    ).rejects.toMatchObject({ code: 'OAUTH_TX_REPLAYED' });

    // New Google-only user creation works
    mockClaims = {
      ...mockClaims,
      email: oauthEmail,
      emailVerified: true,
    };
    const startedNew = oauthSvc.startFlow();
    const openedNew = openOAuthTransaction(startedNew.cookieValue)!;
    const createdOauth = await oauthSvc.handleCallback({
      code: 'fake-code',
      state: openedNew.state,
      rawTxCookie: startedNew.cookieValue,
    });
    expect(createdOauth.outcome).toBe('authenticated');

    // Cannot unlink Google when no local password is set
    if (createdOauth.outcome === 'authenticated') {
      await expect(oauthSvc.unlinkGoogle(createdOauth.userId)).rejects.toMatchObject({
        code: 'LAST_LOGIN_METHOD',
      });
    }

    // Cannot link same Google sub to another user (409 conflict)
    const userB = await prisma.user.findUniqueOrThrow({ where: { email: USER_B_EMAIL } });
    const linkTx = sealOAuthTransaction({
      state: 'link-state-1',
      nonce: 'link-nonce-1',
      codeVerifier: 'v',
      linkUserId: userB.id,
      exp: Date.now() + 60_000,
      txId: crypto.randomUUID(),
    });
    await expect(
      oauthSvc.handleCallback({
        code: 'fake-code',
        state: 'link-state-1',
        rawTxCookie: linkTx,
      }),
    ).rejects.toMatchObject({ code: 'OAUTH_IDENTITY_CONFLICT' });
  });

  it('enforces SecurityEmailOutbox state transitions and payload scrubbing on mocked Brevo errors', async () => {
    const keyBase = `${TEST_PREFIX}-outbox-${Date.now()}`;
    const sendSpy = vi.spyOn(emailService, 'sendEmail');

    // 1. Retryable 503 -> RETRYABLE_FAILED with nextRetryAt
    sendSpy.mockRejectedValueOnce(
      new EmailProviderError({
        message: 'Brevo 503',
        code: 'EMAIL_PROVIDER_ERROR',
        provider: 'brevo',
        statusCode: 503,
        retryable: true,
      }),
    );
    const r1 = await securityEmailOutboxService.enqueueAndDispatch({
      purpose: 'VERIFY_EMAIL',
      recipientEmail: `${keyBase}-1@example.test`,
      subject: 'Verify',
      html: '<p>secret-link</p>',
      text: 'secret-link',
      deliveryKey: `${keyBase}-1`,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    expect(r1.status).toBe('RETRYABLE_FAILED');

    // 2. Duplicate suppressed -> DUPLICATE_SUPPRESSED & payload scrubbed
    sendSpy.mockRejectedValueOnce(
      new EmailProviderError({
        message: 'Duplicate suppressed',
        code: 'EMAIL_DUPLICATE_SUPPRESSED',
        provider: 'brevo',
        statusCode: 400,
        retryable: false,
      }),
    );
    const r2 = await securityEmailOutboxService.enqueueAndDispatch({
      purpose: 'VERIFY_EMAIL',
      recipientEmail: `${keyBase}-2@example.test`,
      subject: 'Verify',
      html: '<p>secret-link</p>',
      text: 'secret-link',
      deliveryKey: `${keyBase}-2`,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    expect(r2.status).toBe('DUPLICATE_SUPPRESSED');
    const row2 = await prisma.securityEmailOutbox.findUnique({ where: { id: r2.outboxId } });
    expect(row2?.payloadJson).toEqual({});

    // 3. Auth failure 401 -> PERMANENT_FAILED & payload scrubbed
    sendSpy.mockRejectedValueOnce(
      new EmailProviderError({
        message: 'Auth failed',
        code: 'EMAIL_AUTH_FAILED',
        provider: 'brevo',
        statusCode: 401,
        retryable: false,
      }),
    );
    const r3 = await securityEmailOutboxService.enqueueAndDispatch({
      purpose: 'PASSWORD_RESET',
      recipientEmail: `${keyBase}-3@example.test`,
      subject: 'Reset',
      html: '<p>secret-reset</p>',
      text: 'secret-reset',
      deliveryKey: `${keyBase}-3`,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    expect(r3.status).toBe('PERMANENT_FAILED');
    const row3 = await prisma.securityEmailOutbox.findUnique({ where: { id: r3.outboxId } });
    expect(row3?.payloadJson).toEqual({});

    await prisma.securityEmailOutbox.deleteMany({
      where: { deliveryKey: { in: [`${keyBase}-1`, `${keyBase}-2`, `${keyBase}-3`] } },
    });
    sendSpy.mockRestore();
  });

  it('enforces atomic BETA_MAX_USERS enrollment cap under concurrent requests', async () => {
    const existingCount = await prisma.user.count();
    (env as any).BETA_MAX_USERS = existingCount + 1;
    (env as any).BETA_MAX_SIGNUPS_PER_HOUR = 100;

    const attempts = await Promise.all(
      [1, 2, 3, 4].map((n) =>
        prisma.$transaction(async (tx) => {
          const ok = await assertBetaEnrollmentAllowed(tx, {
            email: `${TEST_PREFIX}-cap-${n}@example.test`,
          });
          if (!ok) return false;
          const u = await tx.user.create({
            data: {
              email: `${TEST_PREFIX}-cap-${n}@example.test`,
              passwordHash: await hashPassword(STRONG_PASS),
              authProvider: 'LOCAL',
              isEmailVerified: false,
            },
          });
          createdUserIds.push(u.id);
          return true;
        }),
      ),
    );

    expect(attempts.filter(Boolean).length).toBe(1);
    (env as any).BETA_MAX_USERS = 1000;
  });

  it('verifies built client/dist-beta bundle contains zero demo/mock identifiers', async () => {
    const distDir = path.resolve(process.cwd(), '../client/dist-beta/assets');
    const files = await fs.readdir(distDir);
    const jsFiles = files.filter((f) => f.endsWith('.js'));
    expect(jsFiles.length).toBeGreaterThan(0);

    for (const file of jsFiles) {
      const content = await fs.readFile(path.join(distDir, file), 'utf8');
      expect(content).not.toContain('agree2met-public-demo');
      expect(content).not.toContain('demo-token');
      expect(content).not.toContain('VITE_PUBLIC_DEMO_BUILD');
      expect(content).not.toContain('BREVO_API_KEY');
      expect(content).not.toContain('SCANNER_WORKER_TOKEN');
      expect(content).not.toContain('STORAGE_SECRET_KEY');
    }

    // Confirm unused hashToken import stays exercised
    expect(hashToken('ok')).toHaveLength(64);
  });
});
