import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { prisma } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { createBetaApp } from '../../src/beta-app.js';
import { storageService } from '../../src/services/storage.service.js';
import { hashPassword } from '../../src/utils/password.util.js';
import { vaultService } from '../../src/services/vault.service.js';

const TEST_PREFIX = `beta-v2-${Date.now()}`;
const USER_A_EMAIL = `${TEST_PREFIX}-a@example.test`;
const USER_B_EMAIL = `${TEST_PREFIX}-b@example.test`;
const PASSWORD = 'BetaV2StrongPass!2026';

function toCookieArray(setCookies: string | string[] | undefined): string[] {
  if (!setCookies) return [];
  return Array.isArray(setCookies) ? setCookies : [setCookies];
}

function extractCookieValue(setCookies: string | string[] | undefined, name: string): string {
  for (const c of toCookieArray(setCookies)) {
    if (c.startsWith(`${name}=`)) {
      return c.split(';')[0]!.slice(name.length + 1);
    }
  }
  return '';
}

function buildCookieHeader(setCookies: string | string[] | undefined): string {
  return toCookieArray(setCookies).map((c) => c.split(';')[0]!).join('; ');
}

describe('Public Beta v2.0 — Full Functional Restoration & Free-Tier Adapters', () => {
  const originalBetaProfile = env.BETA_PROFILE;
  const originalEmailMode = env.EMAIL_DISPATCH_MODE;
  const originalPdfEngine = env.PDF_ENGINE;
  const originalScannerMode = env.SCANNER_MODE;
  const originalScannerToken = env.SCANNER_WORKER_TOKEN;
  const originalOpsToken = env.OPS_TOKEN;
  const originalAiProvider = env.AI_PROVIDER;

  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];
  let cookieA = '';
  let csrfA = '';
  let orgA = '';
  let cookieB = '';
  let csrfB = '';
  let orgB = '';

  const app = createBetaApp();
  const scannerToken = 'beta-v2-scanner-worker-token-0123456789abcdef';
  const opsToken = 'beta-v2-ops-drain-token-0123456789abcdef1234';

  beforeAll(async () => {
    (env as any).BETA_PROFILE = true;
    (env as any).EMAIL_DISPATCH_MODE = 'outbox_inline';
    (env as any).PDF_ENGINE = 'pdf-lib';
    (env as any).SCANNER_MODE = 'skipped'; // triggers fail-closed PENDING_SCAN quarantine when BETA_PROFILE=true
    (env as any).SCANNER_WORKER_TOKEN = scannerToken;
    (env as any).OPS_TOKEN = opsToken;
    (env as any).AI_PROVIDER = 'off';
    await storageService.ensureBucket();

    const pwHash = await hashPassword(PASSWORD);
    for (const [email, label, out] of [
      [USER_A_EMAIL, 'Alice', 'A'],
      [USER_B_EMAIL, 'Bob', 'B'],
    ] as const) {
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: pwHash,
          isEmailVerified: true,
          authProvider: 'LOCAL',
        },
      });
      await prisma.userProfile.create({
        data: { userId: user.id, firstName: label, lastName: 'Beta', displayName: `${label} Beta` },
      });
      const org = await prisma.organization.create({
        data: {
          name: `${label} Workspace`,
          slug: `v2-${out.toLowerCase()}-${user.id.slice(0, 8)}-${crypto.randomBytes(2).toString('hex')}`,
          billingEmail: email,
        },
      });
      await prisma.organizationMember.create({
        data: { organizationId: org.id, userId: user.id, role: 'OWNER' },
      });
      createdUserIds.push(user.id);
      createdOrgIds.push(org.id);
      if (out === 'A') orgA = org.id;
      else orgB = org.id;
    }

    const loginA = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: USER_A_EMAIL, password: PASSWORD })
      .expect(200);
    cookieA = buildCookieHeader(loginA.headers['set-cookie']);
    csrfA = extractCookieValue(loginA.headers['set-cookie'], 'csrf_token');

    const loginB = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: USER_B_EMAIL, password: PASSWORD })
      .expect(200);
    cookieB = buildCookieHeader(loginB.headers['set-cookie']);
    csrfB = extractCookieValue(loginB.headers['set-cookie'], 'csrf_token');
  });

  afterAll(async () => {
    (env as any).BETA_PROFILE = originalBetaProfile;
    (env as any).EMAIL_DISPATCH_MODE = originalEmailMode;
    (env as any).PDF_ENGINE = originalPdfEngine;
    (env as any).SCANNER_MODE = originalScannerMode;
    (env as any).SCANNER_WORKER_TOKEN = originalScannerToken;
    (env as any).OPS_TOKEN = originalOpsToken;
    (env as any).AI_PROVIDER = originalAiProvider;

    for (const uid of createdUserIds) {
      await vaultService.deleteAllForUser(uid).catch(() => {});
    }
    for (const oid of createdOrgIds) {
      await prisma.auditEvent.deleteMany({ where: { agreement: { organizationId: oid } } }).catch(() => {});
      await prisma.agreement.deleteMany({ where: { organizationId: oid } }).catch(() => {});
      await prisma.organization.delete({ where: { id: oid } }).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await prisma.user.delete({ where: { id: uid } }).catch(() => {});
    }
  });

  it('restores real Dashboard, Analytics, Categories/Templates, Agreements, pure-Node pdf-lib PDFs, Attachments quarantine, AI honest off-state, and Ops drains with strict tenant isolation', async () => {
    // 1. Real Dashboard starts clean at 0 agreements
    const dashEmpty = await request(app)
      .get('/api/v1/dashboard/stats')
      .set('Cookie', cookieA)
      .set('X-Organization-ID', orgA)
      .expect(200);
    expect(dashEmpty.body.data.total).toBe(0);

    // 2. Categories / Templates CRUD + RC-1 cross-tenant isolation
    const catCreate = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', cookieA)
      .set('X-CSRF-Token', csrfA)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Organization-ID', orgA)
      .send({
        name: `${TEST_PREFIX} Consulting`,
        slug: `v2-consulting-${Date.now().toString(36)}`,
        description: 'Real v2 template category',
      })
      .expect(201);
    const categoryId = catCreate.body.data.id;

    // Org B cannot read or mutate Org A's category
    await request(app)
      .delete(`/api/v1/categories/${categoryId}`)
      .set('Cookie', cookieB)
      .set('X-CSRF-Token', csrfB)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Organization-ID', orgB)
      .expect(404);

    // 3. Create Agreement + clauses + parties
    const createAg = await request(app)
      .post('/api/v1/agreements')
      .set('Cookie', cookieA)
      .set('X-CSRF-Token', csrfA)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Organization-ID', orgA)
      .send({
        title: `${TEST_PREFIX} Master Services Agreement`,
        description: 'End-to-end Public Beta v2.0 verification',
        categoryId,
        parties: [
          { name: 'Alice Beta', email: USER_A_EMAIL, role: 'VIEWER', partyType: 'INTERNAL', signingSequence: 1 },
          { name: 'Client Signer', email: `${TEST_PREFIX}-signer@example.test`, role: 'SIGNER', partyType: 'COUNTERPARTY', signingSequence: 1 },
        ],
        clauses: [
          { sectionNumber: '1.0', title: 'Scope of Work', content: 'Services delivered per milestone schedule.', displayOrder: 1 },
          { sectionNumber: '2.0', title: 'Confidentiality', content: 'Both parties protect non-public information.', displayOrder: 2 },
        ],
      })
      .expect(201);
    const agreementId = createAg.body.data.id;

    // Org B cannot view Org A's agreement
    await request(app)
      .get(`/api/v1/agreements/${agreementId}`)
      .set('Cookie', cookieB)
      .set('X-Organization-ID', orgB)
      .expect(404);

    // 4. Real pure-Node pdf-lib PDF generation (zero Chromium, zero BullMQ!)
    const genRes = await request(app)
      .post(`/api/v1/agreements/${agreementId}/documents/pdf`)
      .set('Cookie', cookieA)
      .set('X-CSRF-Token', csrfA)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Organization-ID', orgA)
      .send({})
      .expect((r) => {
        if (r.status !== 200 && r.status !== 201 && r.status !== 202) {
          throw new Error(`Unexpected PDF generate status ${r.status}: ${JSON.stringify(r.body)}`);
        }
      });
    const docId = genRes.body.data?.id ?? genRes.body.data?.document?.id;
    expect(docId).toBeTruthy();

    const dbDoc = await prisma.agreementDocument.findUnique({ where: { id: docId } });
    expect(dbDoc?.status).toBe('READY');
    expect(dbDoc?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((dbDoc?.pageCount ?? 0)).toBeGreaterThanOrEqual(1);
    expect(Number(dbDoc?.fileSizeBytes ?? 0)).toBeGreaterThan(500);

    // 5. Real Agreement Attachment upload -> FAIL-CLOSED PENDING_SCAN quarantine
    const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
    const attUpload = await request(app)
      .post(`/api/v1/agreements/${agreementId}/attachments`)
      .set('Cookie', cookieA)
      .set('X-CSRF-Token', csrfA)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Organization-ID', orgA)
      .attach('file', pdfBuf, { filename: 'exhibit-a.pdf', contentType: 'application/pdf' })
      .expect(201);
    const attachmentId = attUpload.body.data.id;
    expect(attUpload.body.data.scanStatus).toBe('PENDING_SCAN');

    // Download MUST be blocked while quarantined (403)
    await request(app)
      .get(`/api/v1/agreements/${agreementId}/attachments/${attachmentId}/download`)
      .set('Cookie', cookieA)
      .set('X-Organization-ID', orgA)
      .expect(403);

    // Scanner worker sees the pending attachment
    const pendingRes = await request(app)
      .get('/api/v1/ops/attachments/pending-scans?limit=10')
      .set('Authorization', `Bearer ${scannerToken}`)
      .expect(200);
    const pendingItem = pendingRes.body.data.items.find((i: any) => i.id === attachmentId);
    expect(pendingItem).toBeTruthy();
    expect(pendingItem.quarantineKey).toMatch(/^quarantine\/attachments\//);

    // Promote CLEAN (copy object in storage just like vault-scan-worker.mjs)
    const stream = await storageService.getObjectStream(pendingItem.quarantineKey);
    const chunks: Buffer[] = [];
    for await (const c of stream) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    await storageService.putObject(pendingItem.cleanKey, Buffer.concat(chunks), 'application/pdf');
    await request(app)
      .post(`/api/v1/ops/attachments/${attachmentId}/scan-result`)
      .set('Authorization', `Bearer ${scannerToken}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ status: 'CLEAN', sha256: pendingItem.sha256, cleanKey: pendingItem.cleanKey })
      .expect(200);

    // Now download succeeds with presigned URL!
    const dlRes = await request(app)
      .get(`/api/v1/agreements/${agreementId}/attachments/${attachmentId}/download`)
      .set('Cookie', cookieA)
      .set('X-Organization-ID', orgA)
      .expect(200);
    expect(dlRes.body.data.downloadUrl).toContain('exhibit-a.pdf');

    // 6. AI Assistant remains honestly unavailable when AI_PROVIDER=off (never fabricates responses)
    const aiRes = await request(app)
      .post('/api/v1/ai/summarize')
      .set('Cookie', cookieA)
      .set('X-CSRF-Token', csrfA)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Organization-ID', orgA)
      .send({ prompt: 'Summarize this agreement.', agreementId });
    expect([403, 503]).toContain(aiRes.status);

    // 6b. Team, Analytics, Deadlines/Reminders & Notifications APIs are all live and org-scoped
    const orgsRes = await request(app)
      .get('/api/v1/organizations')
      .set('Cookie', cookieA)
      .expect(200);
    expect((orgsRes.body.data.organizations ?? orgsRes.body.data).length).toBeGreaterThanOrEqual(1);

    await request(app)
      .get('/api/v1/analytics/overview')
      .set('Cookie', cookieA)
      .set('X-Organization-ID', orgA)
      .expect(200);

    await request(app)
      .get('/api/v1/reminders')
      .set('Cookie', cookieA)
      .set('X-Organization-ID', orgA)
      .expect(200);

    await request(app)
      .get('/api/v1/notifications')
      .set('Cookie', cookieA)
      .set('X-Organization-ID', orgA)
      .expect(200);

    // 7. Ops drains (reminders + notification outbox) execute cleanly under OPS_TOKEN
    await request(app)
      .post('/api/v1/ops/reminders/process-due')
      .set('Authorization', `Bearer ${opsToken}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ batchSize: 10 })
      .expect(200);

    await request(app)
      .post('/api/v1/ops/notifications/drain-outbox')
      .set('Authorization', `Bearer ${opsToken}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    // 8. Unauthorized ops calls fail closed (401)
    await request(app).post('/api/v1/ops/reminders/process-due').set('X-Requested-With', 'XMLHttpRequest').expect(401);
    await request(app).get('/api/v1/ops/attachments/pending-scans').expect(401);

    // 9. Dashboard reflects real created agreement count (1)
    const dashAfter = await request(app)
      .get('/api/v1/dashboard/stats')
      .set('Cookie', cookieA)
      .set('X-Organization-ID', orgA)
      .expect(200);
    expect(dashAfter.body.data.total).toBe(1);
  });
});
