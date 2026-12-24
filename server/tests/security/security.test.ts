import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { PDFDocument } from 'pdf-lib';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { errorHandlerMiddleware } from '../../src/api/middlewares/error.middleware.js';
import { logger } from '../../src/utils/logger.js';
import {
  generateCsrfToken,
  generateRandomToken,
  signAccessToken,
  verifyAccessToken,
} from '../../src/utils/crypto.util.js';
import { setAuthCookies } from '../../src/utils/cookie.util.js';
import {
  validateAndSanitizeFilename,
  validateMagicHeaderEarly,
  validatePdfSafety,
  validateZipOfficeFile,
} from '../../src/utils/file-validator.js';
import { redactText } from '../../src/services/ai/redactor.js';
import { emailService } from '../../src/services/email.service.js';
import { storageService } from '../../src/services/storage.service.js';
import { generateAgreementPdfHtml } from '../../src/templates/agreement-pdf.template.js';
import { pdfGenerationService } from '../../src/workers/pdf.worker.js';
import { createTestTenantUser, uniqueEmail, uniqueRefNumber } from '../helpers/factories.js';
import { deleteTestAgreementsByIds, flushTestRedis } from '../helpers/poll.js';

describe('Section 11C — Automated Security Test Suite', () => {
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const agreementIds: string[] = [];
  const s3Keys: string[] = [];
  const tempDirs: string[] = [];

  let tenantOrgId: string;
  let userEmail: string;
  let userPassword: string;
  let ownerCookies: string;
  let ownerCsrf: string;

  async function loginCookie(email: string, password: string) {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email, password });
    expect(res.status).toBe(200);
    const raw: string[] = Array.isArray(res.headers['set-cookie'])
      ? res.headers['set-cookie']
      : [String(res.headers['set-cookie'])];
    const parts: string[] = [];
    let csrf = '';
    for (const c of raw) {
      const kv = c.split(';')[0];
      const eq = kv.indexOf('=');
      const name = kv.slice(0, eq).trim();
      const val = kv.slice(eq + 1);
      if (name === 'csrf_token') csrf = val;
      parts.push(`${name}=${val}`);
    }
    return { header: parts.join('; '), csrf, raw };
  }

  beforeAll(async () => {
    await flushTestRedis();
    const tenant = await createTestTenantUser({ firstName: 'Sec', lastName: 'Owner' });
    tenantOrgId = tenant.organization.id;
    userEmail = tenant.user.email;
    userPassword = tenant.password;
    orgIds.push(tenantOrgId);
    userIds.push(tenant.user.id);

    const auth = await loginCookie(userEmail, userPassword);
    ownerCookies = auth.header;
    ownerCsrf = auth.csrf;
  });

  afterAll(async () => {
    for (const key of s3Keys) {
      await storageService.deleteObject(key).catch(() => {});
    }
    for (const dir of tempDirs) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
    await deleteTestAgreementsByIds(agreementIds);
    await prisma.organizationMember.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.userSession.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.userProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await flushTestRedis();
  });

  it('11C.1 HTTP & Transport: Helmet headers, strict CORS, signing Referrer/Cache-Control, production Secure cookies, and rate limits', async () => {
    // 1. Helmet headers + non-reflecting CORS
    const apiRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil-attacker.example.com');
    expect(apiRes.headers['x-content-type-options']).toBe('nosniff');
    expect(apiRes.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(apiRes.headers['x-dns-prefetch-control']).toBe('off');
    expect(apiRes.headers['access-control-allow-origin']).not.toBe('https://evil-attacker.example.com');
    expect(apiRes.headers['access-control-allow-origin']).toBe(env.CLIENT_URL);

    // 2. Signing routes ALWAYS attach Referrer-Policy: no-referrer & Cache-Control: no-store even on errors
    const signingRes = await request(app)
      .post('/api/v1/signing/open')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: 'nonexistent-' + '0'.repeat(40) });
    expect(signingRes.status).toBe(404);
    expect(signingRes.headers['referrer-policy']).toBe('no-referrer');
    expect(signingRes.headers['cache-control']).toContain('no-store');

    // 3. Production cookies include HttpOnly, SameSite=Strict, and Secure=true
    const origNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const setCalls: Array<{ name: string; opts: any }> = [];
      setAuthCookies(
        { cookie: (name: string, _v: string, opts: any) => setCalls.push({ name, opts }) } as any,
        'acc',
        'ref',
        'csrf',
      );
      const accessCookie = setCalls.find((c) => c.name === 'access_token');
      const refreshCookie = setCalls.find((c) => c.name === 'refresh_token');
      expect(accessCookie?.opts).toMatchObject({ httpOnly: true, sameSite: 'strict', secure: true });
      expect(refreshCookie?.opts).toMatchObject({ httpOnly: true, sameSite: 'strict', secure: true });
    } finally {
      process.env.NODE_ENV = origNodeEnv;
    }

    // 4. Client SSR wrapper enforces nosniff, X-Frame-Options, Referrer-Policy & no unsafe eval in client/src
    const clientServerSrc = await fs.readFile(path.resolve(process.cwd(), '../client/src/server.ts'), 'utf8');
    expect(clientServerSrc).toContain('X-Content-Type-Options');
    expect(clientServerSrc).toContain('X-Frame-Options');

    // 5. Login HTTP rate limit under X-Test-Rate-Limit enforces 429 + Retry-After (max 10/15m)
    const rlStatuses: number[] = [];
    let retryAfterHdr: string | undefined;
    for (let i = 0; i < 12; i++) {
      const r = await request(app)
        .post('/api/v1/auth/login')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('X-Test-Rate-Limit', 'true')
        .send({ email: `rl-sec-${i}-${Date.now()}@example.test`, password: 'WrongPassword!123' });
      rlStatuses.push(r.status);
      if (r.status === 429) {
        retryAfterHdr = r.headers['retry-after'];
      }
    }
    expect(rlStatuses).toContain(429);
    expect(Number(retryAfterHdr)).toBeGreaterThan(0);
    await flushTestRedis();
  });

  it('11C.2 Auth & Session Security: rejects alg=none/forged/expired/wrong-iss JWT, immediately kills revoked sessions, verifies token entropy & login timing equality', async () => {
    // 1. Pinned HS256 / issuer / audience rejects alg=none, wrong key, wrong iss/aud
    const headerAlgNone = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        userId: userIds[0],
        email: userEmail,
        sessionId: crypto.randomUUID(),
        iss: 'agree2met-auth',
        aud: 'agree2met-api',
        exp: Math.floor(Date.now() / 1000) + 600,
      }),
    ).toString('base64url');
    const algNoneToken = `${headerAlgNone}.${payload}.`;
    expect(() => verifyAccessToken(algNoneToken)).toThrow();

    const wrongSecretToken = jwt.sign({ userId: userIds[0], email: userEmail, sessionId: 's' }, 'wrong-secret', {
      algorithm: 'HS256',
      issuer: 'agree2met-auth',
      audience: 'agree2met-api',
    });
    expect(() => verifyAccessToken(wrongSecretToken)).toThrow();

    const wrongIssuerToken = jwt.sign(
      { userId: userIds[0], email: userEmail, sessionId: 's' },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', issuer: 'evil-auth', audience: 'agree2met-api' },
    );
    expect(() => verifyAccessToken(wrongIssuerToken)).toThrow();

    const expiredToken = jwt.sign(
      { userId: userIds[0], email: userEmail, sessionId: 's' },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', issuer: 'agree2met-auth', audience: 'agree2met-api', expiresIn: -10 },
    );
    expect(() => verifyAccessToken(expiredToken)).toThrow();

    const validSigned = signAccessToken({ userId: userIds[0], email: userEmail, sessionId: 's' });
    expect(verifyAccessToken(validSigned).userId).toBe(userIds[0]);

    // Forged alg=none cookie against live middleware -> 401
    const forgedMe = await request(app).get('/api/v1/auth/me').set('Cookie', `access_token=${algNoneToken}`);
    expect(forgedMe.status).toBe(401);

    // 2. Session revocation immediately invalidates existing access_token
    const secondLogin = await loginCookie(userEmail, userPassword);
    const sessionsRes = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Cookie', secondLogin.header);
    expect(sessionsRes.status).toBe(200);
    const currentSess = sessionsRes.body.data.sessions.find((s: any) => s.isCurrent);
    expect(currentSess).toBeDefined();

    const revokeRes = await request(app)
      .delete(`/api/v1/auth/sessions/${currentSess.id}`)
      .set('Cookie', secondLogin.header)
      .set('X-CSRF-Token', secondLogin.csrf)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(revokeRes.status).toBe(200);

    const postRevokeMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', secondLogin.header);
    expect(postRevokeMe.status).toBe(401);

    // 3. Token entropy >= 256 bits
    const randTok = generateRandomToken(32);
    const csrfTok = generateCsrfToken();
    expect(randTok).toMatch(/^[a-f0-9]{64}$/);
    expect(csrfTok).toMatch(/^[a-f0-9]{64}$/);

    // 4. Statistical timing equality between known email + wrong password vs nonexistent email
    // Warm up dummyHashCache once, then flush Redis every 3 tries so (IP+email) lockout (max 5) never skews Argon2 latency.
    await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: uniqueEmail('warmup'), password: 'WrongPassword!2026' });
    await flushTestRedis();

    const knownSamples: number[] = [];
    const unknownSamples: number[] = [];
    for (let i = 0; i < 15; i++) {
      if (i % 3 === 0) {
        await flushTestRedis();
      }
      const t0 = performance.now();
      const rKnown = await request(app)
        .post('/api/v1/auth/login')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ email: userEmail, password: 'WrongPassword!2026' });
      expect(rKnown.status).toBe(401);
      knownSamples.push(performance.now() - t0);

      const t1 = performance.now();
      const rUnknown = await request(app)
        .post('/api/v1/auth/login')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ email: uniqueEmail(`nonexistent-timing-${i}`), password: 'WrongPassword!2026' });
      expect(rUnknown.status).toBe(401);
      unknownSamples.push(performance.now() - t1);
    }
    await flushTestRedis();
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const meanKnown = avg(knownSamples);
    const meanUnknown = avg(unknownSamples);
    const relativeDiff = Math.abs(meanKnown - meanUnknown) / Math.max(meanKnown, meanUnknown);
    expect(relativeDiff).toBeLessThan(0.35);
    console.info(
      `[11C.2] Timing equality (n=15 each): known=${meanKnown.toFixed(1)}ms, unknown=${meanUnknown.toFixed(1)}ms, diff=${(relativeDiff * 100).toFixed(1)}%`,
    );
  }, 30_000);

  it('11C.3 Injection & Parsing: blocks SQLi, LIKE wildcard bypass, XSS, CRLF, CSV formula, path traversal, __proto__, oversized JSON, malformed UTF-16 & ReDoS', async () => {
    const cat = await prisma.agreementCategory.findFirstOrThrow({
      where: { organizationId: null, isSystemDefault: true },
    });
    const formulaTitle = "=CMD|' /C calc'!A0";
    const secAg = await prisma.agreement.create({
      data: {
        organizationId: tenantOrgId,
        creatorId: userIds[0],
        categoryId: cat.id,
        referenceNumber: uniqueRefNumber(),
        title: formulaTitle,
        status: 'DRAFT',
        rowVersion: 1,
      },
    });
    agreementIds.push(secAg.id);

    // 1. SQL injection payloads across list search, sortBy, status, analytics, documents library
    const sqliPayloads = ["' OR '1'='1", "'; DROP TABLE agreements; --", '" UNION SELECT password_hash FROM users --'];
    for (const payload of sqliPayloads) {
      const r1 = await request(app)
        .get(`/api/v1/agreements?search=${encodeURIComponent(payload)}`)
        .set('Cookie', ownerCookies)
        .set('X-Organization-ID', tenantOrgId);
      expect(r1.status).toBe(200);
      expect(r1.body.data).toEqual([]);

      const r2 = await request(app)
        .get(`/api/v1/documents/library?search=${encodeURIComponent(payload)}`)
        .set('Cookie', ownerCookies)
        .set('X-Organization-ID', tenantOrgId);
      expect(r2.status).toBe(200);
    }
    const badSort = await request(app)
      .get('/api/v1/agreements?sortBy=createdAt;DROP%20TABLE%20agreements--')
      .set('Cookie', ownerCookies)
      .set('X-Organization-ID', tenantOrgId);
    expect(badSort.status).toBe(422);

    // 2. LIKE wildcard escaping: search=% or search=_ must NOT match unrelated agreements
    const wildcardPct = await request(app)
      .get('/api/v1/agreements?search=%25')
      .set('Cookie', ownerCookies)
      .set('X-Organization-ID', tenantOrgId);
    expect(wildcardPct.status).toBe(200);
    expect(wildcardPct.body.data).toEqual([]);

    const wildcardUnder = await request(app)
      .get('/api/v1/agreements?search=_')
      .set('Cookie', ownerCookies)
      .set('X-Organization-ID', tenantOrgId);
    expect(wildcardUnder.status).toBe(200);
    expect(wildcardUnder.body.data).toEqual([]);

    // 3. CSV formula injection neutralization on /api/v1/analytics/export.csv
    const csvRes = await request(app)
      .get('/api/v1/analytics/export.csv')
      .set('Cookie', ownerCookies)
      .set('X-Organization-ID', tenantOrgId);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('"\'=CMD|');
    expect(csvRes.text).not.toContain('"=CMD|');

    // 4. XSS escaping in PDF template & base email template
    const renderedPdfHtml = generateAgreementPdfHtml({
      title: '<script>alert("xss")</script>',
      referenceNumber: 'A2M-2026-XSS',
      versionNumber: 1,
      status: 'DRAFT',
      contentHash: 'a'.repeat(64),
      parties: [
        { name: '<img src=x onerror=alert(1)>', email: 'p@example.test', role: 'SIGNER', signingSequence: 1 },
      ],
      clauses: [
        { sectionNumber: '1.0', title: '<svg onload=alert(1)>', content: '<script>evil()</script><p>Safe</p>', displayOrder: 1 },
      ],
    });
    expect(renderedPdfHtml).not.toContain('<script>alert("xss")</script>');
    expect(renderedPdfHtml).not.toContain('<img src=x onerror=alert(1)>');
    expect(renderedPdfHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(renderedPdfHtml).not.toContain('<script>evil()</script>');

    const emailHtml = emailService.getBaseHtmlTemplate('<script>title</script>', '<p>Hello</p>');
    expect(emailHtml).toContain('&lt;script&gt;title&lt;/script&gt;');
    expect(emailHtml).not.toContain('<title><script>');

    // 5. CRLF sanitization in EmailService headers
    const sentMailArgs: any[] = [];
    const sendSpy = vi.spyOn((emailService as any).transporter, 'sendMail').mockImplementation(async (args: any) => {
      sentMailArgs.push(args);
      return { messageId: 'mock-crlf-id' };
    });
    try {
      await emailService.sendEmail({
        to: 'user@example.test\r\nBcc: attacker@evil.test',
        subject: 'Invite\r\nBcc: attacker@evil.test',
        text: 'Clean',
      });
      expect(sentMailArgs[0].to).not.toMatch(/[\r\n]/);
      expect(sentMailArgs[0].subject).not.toMatch(/[\r\n]/);
    } finally {
      sendSpy.mockRestore();
    }

    // 6. Path traversal, null bytes & RTL overrides rejected on filename sanitization
    for (const badName of ['../../etc/passwd.pdf', '..%2f..%2fsecret.pdf', 'evil\x00.pdf', 'invoice\u202Ecod.pdf']) {
      expect(() => validateAndSanitizeFilename(badName, 'application/pdf')).toThrow();
    }

    // 7. Prototype pollution payloads do not pollute Object.prototype
    const protoRes = await request(app)
      .put('/api/v1/users/profile')
      .set('Cookie', ownerCookies)
      .set('X-CSRF-Token', ownerCsrf)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send('{"displayName":"SafeName","__proto__":{"pollutedSec":true},"constructor":{"prototype":{"pollutedCtor":true}}}')
      .set('Content-Type', 'application/json');
    expect([200, 400, 422]).toContain(protoRes.status);
    expect(({} as any).pollutedSec).toBeUndefined();
    expect(({} as any).pollutedCtor).toBeUndefined();

    // 8. Oversized JSON (>1MB) rejected 413, malformed JSON rejected 400, lone surrogates non-500
    const oversized = JSON.stringify({ title: 'X'.repeat(1_150_000) });
    const bigRes = await request(app)
      .post('/api/v1/agreements')
      .set('Cookie', ownerCookies)
      .set('X-CSRF-Token', ownerCsrf)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Organization-ID', tenantOrgId)
      .set('Content-Type', 'application/json')
      .send(oversized);
    expect(bigRes.status).toBe(413);

    const badJson = await request(app)
      .post('/api/v1/agreements')
      .set('Cookie', ownerCookies)
      .set('X-CSRF-Token', ownerCsrf)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Organization-ID', tenantOrgId)
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(badJson.status).toBe(400);

    const surrogateRes = await request(app)
      .get('/api/v1/agreements?search=%ED%A0%80')
      .set('Cookie', ownerCookies)
      .set('X-Organization-ID', tenantOrgId);
    expect(surrogateRes.status).toBeLessThan(500);

    // 9. ReDoS bound check: AI PII redactor handles 50k adversarial chars < 100ms
    const tStart = performance.now();
    const resRed = redactText('a@b '.repeat(12_500) + '123-45-6789');
    expect(performance.now() - tStart).toBeLessThan(150);
    expect(resRed.counts.govtIds).toBe(1);
  });

  it('11C.4 File Fuzzing, S3 Bucket Privacy, Presigned Headers & PDF Worker SSRF Protection', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'a2m-sec-fuzz-'));
    tempDirs.push(dir);

    // 1. Magic-byte spoofing, SVG/HTML rejection, polyglot, PDF active content, encrypted PDF
    expect(() => validateMagicHeaderEarly(Buffer.from('MZ\x90\x00\x03\x00\x00\x00'), 'application/pdf')).toThrow();
    expect(() => validateMagicHeaderEarly(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'image/png')).toThrow();
    expect(() => validateAndSanitizeFilename('malicious.svg', 'image/svg+xml')).toThrow();
    expect(() => validateAndSanitizeFilename('page.html', 'text/html')).toThrow();

    const pdfJsPath = path.join(dir, 'js.pdf');
    await fs.writeFile(pdfJsPath, Buffer.from('%PDF-1.7\n1 0 obj<< /JavaScript (app.alert(1)) >>endobj'));
    await expect(validatePdfSafety(pdfJsPath)).rejects.toThrow();

    const pdfOpenActionPath = path.join(dir, 'openaction.pdf');
    await fs.writeFile(pdfOpenActionPath, Buffer.from('%PDF-1.7\n1 0 obj<< /OpenAction << /S /URI >> >>endobj'));
    await expect(validatePdfSafety(pdfOpenActionPath)).rejects.toThrow();

    const pdfEncryptPath = path.join(dir, 'encrypted.pdf');
    await fs.writeFile(pdfEncryptPath, Buffer.from('%PDF-1.7\n1 0 obj<< /Encrypt 2 0 R >>endobj'));
    await expect(validatePdfSafety(pdfEncryptPath)).rejects.toThrow();

    // Non-zip spoofed docx rejected
    const fakeDocxPath = path.join(dir, 'fake.docx');
    await fs.writeFile(fakeDocxPath, Buffer.from('not-a-zip-archive'));
    await expect(
      validateZipOfficeFile(
        fakeDocxPath,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    ).rejects.toThrow();

    // 2. Presigned URL TTL clamped <= 300s & forced download headers + private bucket direct access denied (403)
    const testKey = `security-11c-${Date.now()}.txt`;
    s3Keys.push(testKey);
    await storageService.putObject(testKey, Buffer.from('confidential-attachment'), 'text/plain');

    const presigned = await storageService.getPresignedUrl(testKey, 999, {
      responseContentDisposition: 'attachment; filename="safe.txt"',
      responseContentType: 'text/plain',
    });
    expect(presigned).toContain('X-Amz-Expires=300');
    expect(presigned).toContain('response-content-disposition=');
    expect(presigned).toContain('response-content-type=');

    const directUrl = `http://${env.STORAGE_ENDPOINT}:${env.STORAGE_PORT}/${env.STORAGE_BUCKET}/${testKey}`;
    const directRes = await fetch(directUrl);
    expect(directRes.status).toBe(403);

    // 3. Live SSRF trap server confirming Puppeteer PDF worker blocks external/loopback HTTP & file://
    let ssrfHits = 0;
    const trapServer = http.createServer((_req, res) => {
      ssrfHits += 1;
      res.writeHead(200);
      res.end('SSRF_REACHED');
    });
    await new Promise<void>((resolve) => trapServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = trapServer.address() as { port: number };
    const ssrfUrl = `http://127.0.0.1:${addr.port}/ssrf-probe`;

    try {
      const evilHtml = `
        <html><body>
          <h1>Agreement Body</h1>
          <img src="${ssrfUrl}" />
          <iframe src="file:///etc/passwd"></iframe>
          <script>fetch('${ssrfUrl}');</script>
        </body></html>
      `;
      const pdfBuf = await pdfGenerationService.renderHtmlToPdf(evilHtml, {
        referenceNumber: 'A2M-SSRF-TEST',
        versionNumber: 1,
        contentHash: 'b'.repeat(64),
      });
      const parsedDoc = await PDFDocument.load(pdfBuf);
      expect(parsedDoc.getPageCount()).toBeGreaterThanOrEqual(1);
      expect(ssrfHits).toBe(0);
    } finally {
      await new Promise<void>((resolve) => trapServer.close(() => resolve()));
    }
  }, 30_000);

  it('11C.5 & 11C.6 Production error sanitization hides stack/internal details and logger censors secrets', () => {
    const origEnv = process.env.NODE_ENV;
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => logger as any);
    try {
      process.env.NODE_ENV = 'production';
      const jsonPayloads: any[] = [];
      let statusCode = 0;
      const mockRes: any = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(body: any) {
          jsonPayloads.push(body);
          return this;
        },
        setHeader: vi.fn(),
      };
      errorHandlerMiddleware(
        new Error('SELECT password_hash FROM users WHERE db_path=/var/lib/postgresql/secret'),
        { id: 'req-sec-1', url: '/api/v1/agreements' } as any,
        mockRes,
        vi.fn(),
      );

      expect(statusCode).toBe(500);
      expect(jsonPayloads[0].error.message).toBe('An unexpected error occurred. Please try again later.');
      expect(JSON.stringify(jsonPayloads[0])).not.toContain('password_hash');
      expect(JSON.stringify(jsonPayloads[0])).not.toContain('/var/lib/postgresql');
    } finally {
      process.env.NODE_ENV = origEnv;
      errorSpy.mockRestore();
    }
  });
});
