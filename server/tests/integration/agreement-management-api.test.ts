import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { storageService } from '../../src/services/storage.service.js';
import { auditService } from '../../src/services/audit.service.js';

describe('Phase 6 — Agreement Management, Search & Document APIs Integration Tests', () => {
  let acmeCookies: { header: string; csrfToken: string };
  let globexCookies: { header: string; csrfToken: string };
  let viewerCookies: { header: string; csrfToken: string };
  let acmeOrgId: string;
  let testAgreementId: string;
  let defaultCategoryId: string;
  let readyDocId: string;

  function extractCookies(res: request.Response) {
    const rawHeader = res.headers['set-cookie'];
    const rawCookies: string[] = Array.isArray(rawHeader) ? rawHeader : rawHeader ? [rawHeader] : [];
    const cookieMap: Record<string, string> = {};
    const cookieHeaderParts: string[] = [];

    rawCookies.forEach((cookieStr) => {
      const parts = cookieStr.split(';')[0].split('=');
      const name = parts[0].trim();
      const value = parts.slice(1).join('=');
      cookieMap[name] = value;
      cookieHeaderParts.push(`${name}=${value}`);
    });

    return {
      raw: rawCookies,
      map: cookieMap,
      header: cookieHeaderParts.join('; '),
      csrfToken: cookieMap['csrf_token'],
    };
  }

  beforeAll(async () => {
    // 1. Authenticate Acme Owner
    const acmeLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'alex@agree2met.com', password: 'Demo@1234' });
    expect(acmeLoginRes.status).toBe(200);
    acmeCookies = extractCookies(acmeLoginRes);

    const acmeOrg = await prisma.organization.findUnique({ where: { slug: 'acme-corp' } });
    acmeOrgId = acmeOrg!.id;

    // 2. Authenticate Globex Owner
    const globexLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'hank@globex.com', password: 'Demo@1234' });
    expect(globexLoginRes.status).toBe(200);
    globexCookies = extractCookies(globexLoginRes);

    // 3. Authenticate Viewer
    const viewerUser = await prisma.user.findFirst({ where: { email: 'viewer@acme.com' } });
    if (viewerUser) {
      const viewerLoginRes = await request(app)
        .post('/api/v1/auth/login')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ email: 'viewer@acme.com', password: 'Demo@1234' });
      viewerCookies = extractCookies(viewerLoginRes);
    }

    const cat = await prisma.agreementCategory.findFirst({
      where: {
        OR: [{ organizationId: null, isSystemDefault: true }, { organizationId: acmeOrgId }],
      },
    });
    defaultCategoryId = cat!.id;

    // 4. Create an agreement with a version snapshot
    const createRes = await request(app)
      .post('/api/v1/agreements')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Management Suite Master Agreement',
        description: 'Test agreement for Phase 6 management suite',
        categoryId: defaultCategoryId,
        parties: [
          { name: 'Diana Prince', companyName: 'Themyscira Logistics', email: 'diana@amazon.corp', role: 'SIGNER' },
          { name: 'Bruce Wayne', companyName: 'Wayne Enterprises', email: 'bruce@wayne.corp', role: 'SIGNER' },
        ],
        clauses: [
          { sectionNumber: '1.0', title: 'Scope', content: '<p>Logistics and transport services</p>', isMandatory: true },
        ],
      });
    expect(createRes.status).toBe(201);
    testAgreementId = createRes.body.data.id;

    // 5. Seed a mock READY document for download tests
    const v1 = await prisma.agreementVersion.findFirst({
      where: { agreementId: testAgreementId, versionNumber: 1 },
    });

    const mockStorageKey = `documents/${acmeOrgId}/${testAgreementId}/v1-pdf-v1.pdf`;
    await storageService.putObject(mockStorageKey, Buffer.from('%PDF-1.4 Mock PDF Content'), 'application/pdf');

    const readyDoc = await prisma.agreementDocument.create({
      data: {
        organizationId: acmeOrgId,
        agreementId: testAgreementId,
        agreementVersionId: v1!.id,
        documentType: 'GENERATED_PDF',
        status: 'READY',
        storageKey: mockStorageKey,
        fileSizeBytes: 26,
        sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        pageCount: 1,
        requestedBy: (await prisma.user.findFirst({ where: { email: 'alex@agree2met.com' } }))!.id,
        templateVersion: 'v1',
        generatedAt: new Date(),
      },
    });
    readyDocId = readyDoc.id;
  });

  afterAll(async () => {
    if (readyDocId) {
      await prisma.agreementDocument.deleteMany({ where: { agreementId: testAgreementId } });
      const mockKey = `documents/${acmeOrgId}/${testAgreementId}/v1-pdf-v1.pdf`;
      await storageService.deleteObject(mockKey).catch(() => {});
    }
    if (testAgreementId) {
      await prisma.auditEvent.deleteMany({ where: { agreementId: testAgreementId } });
      await prisma.agreementVersion.deleteMany({ where: { agreementId: testAgreementId } });
      await prisma.agreementClause.deleteMany({ where: { agreementId: testAgreementId } });
      await prisma.agreementParty.deleteMany({ where: { agreementId: testAgreementId } });
      await prisma.agreement.deleteMany({ where: { id: testAgreementId } });
    }
  });

  describe('1. PDF Generation Endpoints', () => {
    it('returns existing READY document idempotently (200 OK)', async () => {
      const res = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/documents/pdf`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ versionNumber: 1 });

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(readyDocId);
      expect(res.body.data.status).toBe('READY');
    });

    it('replays identical response when Idempotency-Key is provided', async () => {
      const idemKey = `pdf-idem-${Date.now()}`;
      const res1 = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/documents/pdf`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Idempotency-Key', idemKey)
        .send({ versionNumber: 1 });

      expect(res1.status).toBe(200);

      const res2 = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/documents/pdf`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Idempotency-Key', idemKey)
        .send({ versionNumber: 1 });

      expect(res2.status).toBe(200);
      expect(res2.headers['idempotent-replay']).toBe('true');
    });

    it('lists all documents for an agreement', async () => {
      const res = await request(app)
        .get(`/api/v1/agreements/${testAgreementId}/documents`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].id).toBe(readyDocId);
    });

    it('retrieves single document metadata and status', async () => {
      const res = await request(app)
        .get(`/api/v1/documents/${readyDocId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(readyDocId);
      expect(res.body.data.status).toBe('READY');
      expect(res.body.data.pageCount).toBe(1);
    });

    it('generates presigned download URL with <=300s expiry and logs DOCUMENT_DOWNLOADED audit event', async () => {
      const res = await request(app)
        .get(`/api/v1/documents/${readyDocId}/download`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.downloadUrl).toContain('http');
      expect(res.body.data.filename).toContain('.pdf');

      // Verify URL expiry <= 300 seconds and served from private bucket
      const parsedUrl = new URL(res.body.data.downloadUrl);
      const expiresParam = parsedUrl.searchParams.get('X-Amz-Expires');
      if (expiresParam) {
        expect(parseInt(expiresParam, 10)).toBeLessThanOrEqual(300);
      }
      expect(parsedUrl.pathname).toContain('/documents/');

      // Verify audit event
      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'DOCUMENT_DOWNLOADED' },
      });
      expect(audit).not.toBeNull();
      expect(audit?.actorName).toBe('Alex Morgan');
    });

    it('preserves snapshot immutability across edits (modifying clauses creates v2 without altering v1 document or its hash)', async () => {
      // 1. Capture v1 document state before agreement modification
      const v1DocBefore = await prisma.agreementDocument.findUnique({
        where: { id: readyDocId },
      });
      expect(v1DocBefore).not.toBeNull();
      const v1StorageKey = v1DocBefore!.storageKey!;
      const v1Sha256 = v1DocBefore!.sha256!;

      // 2. Fetch current agreement rowVersion
      const ag = await prisma.agreement.findUnique({ where: { id: testAgreementId } });

      // 3. Update agreement content to trigger v2 creation
      const updateRes = await request(app)
        .put(`/api/v1/agreements/${testAgreementId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Management Suite Master Agreement — Amended',
          description: 'Updated clauses for immutability verification',
          categoryId: defaultCategoryId,
          expectedRowVersion: ag!.rowVersion,
          parties: [
            { name: 'Diana Prince', companyName: 'Themyscira Logistics', email: 'diana@amazon.corp', role: 'SIGNER' },
            { name: 'Bruce Wayne', companyName: 'Wayne Enterprises', email: 'bruce@wayne.corp', role: 'SIGNER' },
          ],
          clauses: [
            { sectionNumber: '1.0', title: 'Scope', content: '<p>Amended logistics terms v2</p>', isMandatory: true },
            { sectionNumber: '2.0', title: 'Data Privacy', content: '<p>GDPR compliance clause</p>', isMandatory: false },
          ],
        });
      expect(updateRes.status).toBe(200);

      // 4. Assert v1 document in database remains unchanged
      const v1DocAfter = await prisma.agreementDocument.findUnique({
        where: { id: readyDocId },
      });
      expect(v1DocAfter?.storageKey).toBe(v1StorageKey);
      expect(v1DocAfter?.sha256).toBe(v1Sha256);
      expect(v1DocAfter?.status).toBe('READY');

      // 5. Assert S3 content remains unchanged
      const s3Buf = await storageService.getObject(v1StorageKey);
      expect(s3Buf.slice(0, 5).toString('utf-8')).toBe('%PDF-');
    });

    it('enforces PDF generation rate limit of 10 requests/min per org (11th request receives 429 with Retry-After)', async () => {
      let hitRateLimit = false;
      let rateLimitRes: request.Response | null = null;

      for (let i = 0; i < 12; i++) {
        const res = await request(app)
          .post(`/api/v1/agreements/${testAgreementId}/documents/pdf`)
          .set('Cookie', acmeCookies.header)
          .set('X-CSRF-Token', acmeCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({ versionNumber: 1 });

        if (res.status === 429) {
          hitRateLimit = true;
          rateLimitRes = res;
          break;
        }
      }

      expect(hitRateLimit).toBe(true);
      expect(rateLimitRes?.status).toBe(429);
      expect(rateLimitRes?.headers['retry-after']).toBeDefined();
      expect(rateLimitRes?.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });

    it('enforces multi-tenant isolation on document access (Globex gets 404)', async () => {
      const res = await request(app)
        .get(`/api/v1/documents/${readyDocId}`)
        .set('Cookie', globexCookies.header)
        .set('X-CSRF-Token', globexCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(404);
    });
  });

  describe('2. Organization Documents Library', () => {
    it('returns paginated documents for the caller organization', async () => {
      const res = await request(app)
        .get('/api/v1/documents?page=1&limit=10')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.meta).toBeDefined();
      expect(res.body.meta.total).toBeGreaterThanOrEqual(1);
    });
  });

  describe('3. Trigram Search & Ordering (GET /api/v1/agreements)', () => {
    it('searches agreements using q parameter matching party company name', async () => {
      const res = await request(app)
        .get('/api/v1/agreements?q=Themyscira')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      const found = res.body.data.find((a: any) => a.id === testAgreementId);
      expect(found).toBeDefined();
      expect(found.title).toContain('Management Suite Master Agreement');
    });

    it('handles SQL wildcards safely without regex or SQL errors', async () => {
      const res = await request(app)
        .get('/api/v1/agreements?q=%_\\test')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('supports relevance sorting parameter (sortBy=relevance)', async () => {
      const res = await request(app)
        .get('/api/v1/agreements?q=Master&sortBy=relevance')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('4. Bulk Operations (POST /api/v1/agreements/bulk)', () => {
    let bulkDraft1: string;
    let bulkDraft2: string;

    beforeAll(async () => {
      const d1 = await prisma.agreement.create({
        data: {
          referenceNumber: `BULK-1-${Date.now()}`,
          organizationId: acmeOrgId,
          creatorId: (await prisma.user.findFirst({ where: { email: 'alex@agree2met.com' } }))!.id,
          categoryId: defaultCategoryId,
          title: 'Bulk Action Draft 1',
          status: 'DRAFT',
        },
      });
      bulkDraft1 = d1.id;

      const d2 = await prisma.agreement.create({
        data: {
          referenceNumber: `BULK-2-${Date.now()}`,
          organizationId: acmeOrgId,
          creatorId: (await prisma.user.findFirst({ where: { email: 'alex@agree2met.com' } }))!.id,
          categoryId: defaultCategoryId,
          title: 'Bulk Action Draft 2',
          status: 'DRAFT',
        },
      });
      bulkDraft2 = d2.id;
    });

    afterAll(async () => {
      await prisma.agreement.deleteMany({ where: { id: { in: [bulkDraft1, bulkDraft2] } } });
    });

    it('bulk archives multiple agreements', async () => {
      const res = await request(app)
        .post('/api/v1/agreements/bulk')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          action: 'archive',
          agreementIds: [bulkDraft1, bulkDraft2],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.successCount).toBe(2);
      expect(res.body.data.failureCount).toBe(0);
      expect(res.body.data.successful).toContain(bulkDraft1);
      expect(res.body.data.successful).toContain(bulkDraft2);

      const a1 = await prisma.agreement.findUnique({ where: { id: bulkDraft1 } });
      expect(a1?.isArchived).toBe(true);
    });

    it('bulk unarchives multiple agreements', async () => {
      const res = await request(app)
        .post('/api/v1/agreements/bulk')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          action: 'unarchive',
          agreementIds: [bulkDraft1, bulkDraft2],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.successCount).toBe(2);
      const a1 = await prisma.agreement.findUnique({ where: { id: bulkDraft1 } });
      expect(a1?.isArchived).toBe(false);
    });

    it('reports partial failures gracefully when an ID is not found', async () => {
      const nonExistentId = '00000000-0000-0000-0000-000000000000';
      const res = await request(app)
        .post('/api/v1/agreements/bulk')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          action: 'archive',
          agreementIds: [bulkDraft1, nonExistentId],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.successCount).toBe(1);
      expect(res.body.data.failureCount).toBe(1);
      expect(res.body.data.failed[0].id).toBe(nonExistentId);
    });

    it('rejects VIEWER role from executing bulk operations (403)', async () => {
      if (viewerCookies) {
        const res = await request(app)
          .post('/api/v1/agreements/bulk')
          .set('Cookie', viewerCookies.header)
          .set('X-CSRF-Token', viewerCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({
            action: 'archive',
            agreementIds: [bulkDraft1],
          });

        expect(res.status).toBe(403);
      }
    });

    it('bulk deletes draft agreements', async () => {
      const res = await request(app)
        .post('/api/v1/agreements/bulk')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          action: 'delete-draft',
          agreementIds: [bulkDraft1, bulkDraft2],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.successCount).toBe(2);

      const d1 = await prisma.agreement.findUnique({ where: { id: bulkDraft1 } });
      expect(d1?.deletedAt).not.toBeNull();
    });

    it('enforces per-item multi-tenant authorization during bulk operations (cross-tenant partial failure)', async () => {
      // 1. Create a Globex agreement
      const globexOrg = await prisma.organization.findUnique({ where: { slug: 'globex-corp' } });
      const globexUser = await prisma.user.findFirst({ where: { email: 'hank@globex.com' } });
      const globexAgreement = await prisma.agreement.create({
        data: {
          referenceNumber: `GLOBEX-BULK-${Date.now()}`,
          organizationId: globexOrg!.id,
          creatorId: globexUser!.id,
          categoryId: defaultCategoryId,
          title: 'Globex Private Agreement',
          status: 'DRAFT',
        },
      });

      // 2. Create an Acme agreement
      const acmeAgreement = await prisma.agreement.create({
        data: {
          referenceNumber: `ACME-BULK-${Date.now()}`,
          organizationId: acmeOrgId,
          creatorId: (await prisma.user.findFirst({ where: { email: 'alex@agree2met.com' } }))!.id,
          categoryId: defaultCategoryId,
          title: 'Acme Bulk Candidate',
          status: 'DRAFT',
        },
      });

      // 3. Acme calls bulk archive with both agreement IDs
      const res = await request(app)
        .post('/api/v1/agreements/bulk')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          action: 'archive',
          agreementIds: [acmeAgreement.id, globexAgreement.id],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.successCount).toBe(1);
      expect(res.body.data.failureCount).toBe(1);
      expect(res.body.data.successful).toContain(acmeAgreement.id);
      expect(res.body.data.failed[0].id).toBe(globexAgreement.id);
      expect(res.body.data.failed[0].reason).toContain('not found');

      // Verify DB state: Acme is archived, Globex is untouched
      const acmeCheck = await prisma.agreement.findUnique({ where: { id: acmeAgreement.id } });
      expect(acmeCheck?.isArchived).toBe(true);

      const globexCheck = await prisma.agreement.findUnique({ where: { id: globexAgreement.id } });
      expect(globexCheck?.isArchived).toBe(false);

      // Cleanup
      await prisma.auditEvent.deleteMany({ where: { agreementId: acmeAgreement.id } });
      await prisma.agreement.delete({ where: { id: acmeAgreement.id } });
      await prisma.agreement.delete({ where: { id: globexAgreement.id } });
    });

    it('verifies cryptographic audit trail integrity (seq continuity and hash chain validation via verifyChain)', async () => {
      const chainVerification = await auditService.verifyChain(testAgreementId);
      expect(chainVerification.isValid).toBe(true);
      expect(chainVerification.eventCount).toBeGreaterThanOrEqual(1);

      // Verify sequence continuity in DB
      const events = await prisma.auditEvent.findMany({
        where: { agreementId: testAgreementId },
        orderBy: { seq: 'asc' },
      });
      events.forEach((ev, idx) => {
        expect(ev.seq).toBe(idx + 1);
        expect(ev.eventHash).toMatch(/^[a-f0-9]{64}$/);
      });
    });
  });
});
