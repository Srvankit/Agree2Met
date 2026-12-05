import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { auditService } from '../../src/services/audit.service.js';

describe('Phase 5 — Agreement Creation Engine Integration Tests', () => {
  let acmeCookies: { header: string; csrfToken: string };
  let globexCookies: { header: string; csrfToken: string };
  let viewerCookies: { header: string; csrfToken: string };
  let member1Cookies: { header: string; csrfToken: string };
  let member2Cookies: { header: string; csrfToken: string };
  let member1User: any;
  let acmeOrgId: string;
  let testAgreementId: string;
  let defaultCategoryId: string;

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
    // 1. Authenticate Acme Owner (alex@agree2met.com)
    const acmeLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'alex@agree2met.com', password: 'Demo@1234' });
    expect(acmeLoginRes.status).toBe(200);
    acmeCookies = extractCookies(acmeLoginRes);

    const acmeOrg = await prisma.organization.findUnique({ where: { slug: 'acme-corp' } });
    acmeOrgId = acmeOrg!.id;

    // 2. Authenticate Globex Owner (hank@globex.com)
    const globexLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'hank@globex.com', password: 'Demo@1234' });
    expect(globexLoginRes.status).toBe(200);
    globexCookies = extractCookies(globexLoginRes);

    // Get an existing category
    const cat = await prisma.agreementCategory.findFirst({
      where: { slug: 'nda' },
    });
    defaultCategoryId = cat!.id;

    // 3. Setup test role matrix users (VIEWER, MEMBER 1, MEMBER 2)
    const pwdHash = await argon2.hash('Demo@1234', {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    async function setupTestUser(email: string, role: 'VIEWER' | 'MEMBER' | 'ADMIN' | 'OWNER', firstName: string, lastName: string) {
      const u = await prisma.user.upsert({
        where: { email },
        update: { passwordHash: pwdHash, isEmailVerified: true },
        create: { email, passwordHash: pwdHash, isEmailVerified: true, authProvider: 'LOCAL' },
      });
      await prisma.userProfile.upsert({
        where: { userId: u.id },
        update: { firstName, lastName, displayName: `${firstName} ${lastName}` },
        create: { userId: u.id, firstName, lastName, displayName: `${firstName} ${lastName}` },
      });
      await prisma.organizationMember.upsert({
        where: { uq_org_user: { organizationId: acmeOrgId, userId: u.id } },
        update: { role, isActive: true },
        create: { organizationId: acmeOrgId, userId: u.id, role, isActive: true },
      });
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ email, password: 'Demo@1234' });
      return { user: u, cookies: extractCookies(loginRes) };
    }

    const vSetup = await setupTestUser('viewer@acme.com', 'VIEWER', 'Victoria', 'Viewer');
    viewerCookies = vSetup.cookies;

    const m1Setup = await setupTestUser('member1@acme.com', 'MEMBER', 'Michael', 'MemberOne');
    member1Cookies = m1Setup.cookies;
    member1User = m1Setup.user;

    const m2Setup = await setupTestUser('member2@acme.com', 'MEMBER', 'Mary', 'MemberTwo');
    member2Cookies = m2Setup.cookies;
  });

  async function cleanupAgreement(id: string) {
    if (!id) return;
    await prisma.notification.deleteMany({ where: { agreementId: id } });
    await prisma.reminder.deleteMany({ where: { agreementId: id } });
    await prisma.integrityCheck.deleteMany({ where: { agreementId: id } });
    await prisma.agreementAttachment.deleteMany({ where: { agreementId: id } });
    await prisma.agreementDocument.deleteMany({ where: { agreementId: id } });
    await prisma.reviewResponse.deleteMany({ where: { agreementId: id } });
    await prisma.signature.deleteMany({ where: { agreementId: id } });
    await prisma.signatureRequest.deleteMany({ where: { agreementId: id } });
    await prisma.auditEvent.deleteMany({ where: { agreementId: id } });
    await prisma.agreementVersion.deleteMany({ where: { agreementId: id } });
    await prisma.agreementClause.deleteMany({ where: { agreementId: id } });
    await prisma.agreementParty.deleteMany({ where: { agreementId: id } });
    await prisma.agreementPaymentTerm.deleteMany({ where: { agreementId: id } });
    await prisma.agreement.deleteMany({ where: { id } });
  }

  afterAll(async () => {
    // Clean up created test agreement if present
    if (testAgreementId) {
      await cleanupAgreement(testAgreementId);
    }
    const lingering = await prisma.agreement.findMany({
      where: { organizationId: acmeOrgId, referenceNumber: { startsWith: 'A2M-' } },
      select: { id: true },
    });
    for (const a of lingering) {
      await cleanupAgreement(a.id);
    }

    // Clean up test role users
    const testEmails = ['viewer@acme.com', 'member1@acme.com', 'member2@acme.com'];
    await prisma.organizationMember.deleteMany({ where: { user: { email: { in: testEmails } } } });
    await prisma.userSession.deleteMany({ where: { user: { email: { in: testEmails } } } });
    await prisma.userProfile.deleteMany({ where: { user: { email: { in: testEmails } } } });
    await prisma.user.deleteMany({ where: { email: { in: testEmails } } });
  });

  describe('1. Agreement Creation (POST /api/v1/agreements)', () => {
    it('creates a new draft with sequential reference number, row_version=1, and v1 snapshot', async () => {
      const year = new Date().getFullYear();
      const payload = {
        title: 'Integration Test Master Services Agreement',
        description: 'Test MSA created during integration suite execution',
        categoryId: defaultCategoryId,
        signingOrder: 'PARALLEL',
        effectiveDate: '2026-12-01',
        expirationDate: '2027-12-01',
        parties: [
          {
            name: 'Alex Morgan',
            companyName: 'Acme Corporation',
            email: 'alex@agree2met.com',
            role: 'SIGNER',
            partyType: 'INTERNAL',
            signingSequence: 1,
          },
          {
            name: 'Clark Kent',
            companyName: 'Daily Planet Inc.',
            email: 'clark@dailyplanet.com',
            role: 'SIGNER',
            partyType: 'COUNTERPARTY',
            signingSequence: 2,
          },
        ],
        clauses: [
          {
            sectionNumber: '1.0',
            title: 'Scope of Services',
            content: '<p>The Provider agrees to deliver software engineering services.</p>',
            isMandatory: true,
            displayOrder: 1,
          },
          {
            sectionNumber: '2.0',
            title: 'Confidentiality',
            content: '<p>Standard strict non-disclosure obligations apply.</p>',
            isMandatory: true,
            displayOrder: 2,
          },
        ],
        paymentTerms: {
          totalAmount: 15000,
          currency: 'USD',
          paymentSchedule: 'MILESTONE',
          billingNotes: 'Net 30 terms upon milestone completion',
        },
      };

      const res = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      testAgreementId = res.body.data.id;

      expect(res.body.data.referenceNumber).toMatch(new RegExp(`^A2M-${year}-\\d{4}$`));
      expect(res.body.data.status).toBe('DRAFT');
      expect(res.body.data.rowVersion).toBe(1);
      expect(res.body.data.parties).toHaveLength(2);
      expect(res.body.data.clauses).toHaveLength(2);
      expect(Number(res.body.data.paymentTerms.totalAmount)).toBe(15000);

      // Verify v1 snapshot was stored
      const versions = await prisma.agreementVersion.findMany({
        where: { agreementId: testAgreementId },
      });
      expect(versions).toHaveLength(1);
      expect(versions[0].versionNumber).toBe(1);
      expect(versions[0].contentHash).toHaveLength(64);

      // Verify audit event was created
      const auditEvents = await prisma.auditEvent.findMany({
        where: { agreementId: testAgreementId },
      });
      expect(auditEvents).toHaveLength(1);
      expect(auditEvents[0].eventType).toBe('AGREEMENT_CREATED');
      expect(auditEvents[0].seq).toBe(1);
    });

    it('sanitizes malicious script and event handler tags from clause contents', async () => {
      const payload = {
        title: 'XSS Test Agreement',
        categoryId: defaultCategoryId,
        clauses: [
          {
            sectionNumber: '1.0',
            title: 'Malicious Clause',
            content: '<p>Legitimate text</p><script>alert("hacked")</script><img src="x" onerror="steal()" />',
            displayOrder: 1,
          },
        ],
      };

      const res = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send(payload);

      expect(res.status).toBe(201);
      const createdId = res.body.data.id;
      const clause = res.body.data.clauses[0];
      expect(clause.content).not.toContain('<script>');
      expect(clause.content).not.toContain('alert');
      expect(clause.content).not.toContain('onerror');
      expect(clause.content).toContain('<p>Legitimate text</p>');

      // Cleanup
      await cleanupAgreement(createdId);
    });

    it('rejects creation when expiration date is not after effective date', async () => {
      const payload = {
        title: 'Date Order Test Agreement',
        categoryId: defaultCategoryId,
        effectiveDate: '2026-12-01',
        expirationDate: '2026-11-01', // Before effective date
      };

      const res = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send(payload);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(JSON.stringify(res.body.error.details)).toContain('Expiration date must be strictly after the effective date');
    });

    it('handles Idempotency-Key: replays on identical payload, rejects 422 on payload mismatch', async () => {
      const idempotencyKey = `test-key-${Date.now()}`;
      const payload = {
        title: 'Idempotent Draft Test',
        categoryId: defaultCategoryId,
      };

      // 1. First execution
      const res1 = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Idempotency-Key', idempotencyKey)
        .send(payload);

      expect(res1.status).toBe(201);
      const createdId = res1.body.data.id;
      expect(res1.headers['idempotent-replay']).toBeUndefined();

      // 2. Replay with identical payload -> 201 with Idempotent-Replay: true
      const res2 = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Idempotency-Key', idempotencyKey)
        .send(payload);

      expect(res2.status).toBe(201);
      expect(res2.headers['idempotent-replay']).toBe('true');
      expect(res2.body.data.id).toBe(createdId);

      // 3. Same idempotency key with DIFFERENT payload -> 422 Conflict
      const res3 = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Idempotency-Key', idempotencyKey)
        .send({ ...payload, title: 'Completely Different Title' });

      expect(res3.status).toBe(422);
      expect(res3.body.error.code).toBe('IDEMPOTENCY_CONFLICT');

      // Cleanup
      await prisma.idempotencyKey.deleteMany({ where: { key: idempotencyKey } });
      await cleanupAgreement(createdId);
    });
  });

  describe('2. Agreement Updates & Optimistic Locking (PUT /api/v1/agreements/:id)', () => {
    it('updates agreement successfully when expectedRowVersion matches', async () => {
      const updatePayload = {
        expectedRowVersion: 1,
        title: 'Updated Master Services Agreement',
        categoryId: defaultCategoryId,
        signingOrder: 'PARALLEL',
        clauses: [
          {
            sectionNumber: '1.0',
            title: 'Scope of Services Updated',
            content: '<p>Updated services scope with enhanced deliverables.</p>',
            displayOrder: 1,
          },
        ],
        changeSummary: 'Updated scope clause and title',
      };

      const res = await request(app)
        .put(`/api/v1/agreements/${testAgreementId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send(updatePayload);

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('Updated Master Services Agreement');
      expect(res.body.data.rowVersion).toBe(2);

      // Verify v2 snapshot was created
      const versions = await prisma.agreementVersion.findMany({
        where: { agreementId: testAgreementId },
        orderBy: { versionNumber: 'asc' },
      });
      expect(versions).toHaveLength(2);
      expect(versions[1].versionNumber).toBe(2);
      expect(versions[1].changeSummary).toBe('Updated scope clause and title');
    });

    it('returns 409 VERSION_CONFLICT when expectedRowVersion is stale', async () => {
      // Trying to update with rowVersion: 1 when the DB is now at rowVersion: 2
      const stalePayload = {
        expectedRowVersion: 1,
        title: 'Conflicting Title Update',
        categoryId: defaultCategoryId,
      };

      const res = await request(app)
        .put(`/api/v1/agreements/${testAgreementId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send(stalePayload);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('VERSION_CONFLICT');
      expect(res.body.error.details[0].currentVersion).toBe(2);
    });
  });

  describe('3. Lightweight Autosave (PATCH /api/v1/agreements/:id/autosave)', () => {
    it('autosaves draft fields and increments rowVersion WITHOUT creating a version snapshot', async () => {
      const autosavePayload = {
        expectedRowVersion: 2,
        title: 'Autosaved In-Progress Title',
      };

      const res = await request(app)
        .patch(`/api/v1/agreements/${testAgreementId}/autosave`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send(autosavePayload);

      expect(res.status).toBe(200);
      expect(res.body.data.rowVersion).toBe(3);

      // Verify version count remained 2 (autosave does NOT pollute version history)
      const versionCount = await prisma.agreementVersion.count({
        where: { agreementId: testAgreementId },
      });
      expect(versionCount).toBe(2);
    });

    it('returns 409 on version conflict during autosave', async () => {
      const res = await request(app)
        .patch(`/api/v1/agreements/${testAgreementId}/autosave`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ expectedRowVersion: 2, title: 'Stale Autosave' }); // current is 3

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('VERSION_CONFLICT');
    });
  });

  describe('4. Lifecycle State Machine Transitions (PATCH /api/v1/agreements/:id/status)', () => {
    it('rejects transition to PENDING_REVIEW if agreement is missing signers or clauses', async () => {
      // Create empty draft with no parties
      const emptyDraft = await prisma.agreement.create({
        data: {
          referenceNumber: `A2M-TEST-${Date.now()}`,
          organizationId: acmeOrgId,
          creatorId: (await prisma.user.findUnique({ where: { email: 'alex@agree2met.com' } }))!.id,
          categoryId: defaultCategoryId,
          title: 'Empty Draft',
          status: 'DRAFT',
          rowVersion: 1,
        },
      });

      const res = await request(app)
        .patch(`/api/v1/agreements/${emptyDraft.id}/status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'PENDING_REVIEW' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('AGREEMENT_NOT_FINALIZABLE');

      // Cleanup
      await prisma.agreement.delete({ where: { id: emptyDraft.id } });
    });

    it('successfully transitions DRAFT -> PENDING_REVIEW when legal criteria are met', async () => {
      // Add a signer party and clause to testAgreementId so it is finalizable
      await prisma.agreementParty.create({
        data: {
          agreementId: testAgreementId,
          name: 'Authorized Signer',
          email: 'signer@counterparty.com',
          role: 'SIGNER',
          partyType: 'COUNTERPARTY',
        },
      });

      const res = await request(app)
        .patch(`/api/v1/agreements/${testAgreementId}/status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'PENDING_REVIEW' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('PENDING_REVIEW');
      expect(res.body.data.rowVersion).toBe(4);

      // Verify status transition snapshot was recorded
      const versions = await prisma.agreementVersion.findMany({
        where: { agreementId: testAgreementId },
        orderBy: { versionNumber: 'desc' },
      });
      expect(versions[0].versionNumber).toBe(3);
      expect(versions[0].changeSummary).toContain('PENDING_REVIEW');
    });

    it('transitions PENDING_REVIEW back to DRAFT', async () => {
      const res = await request(app)
        .patch(`/api/v1/agreements/${testAgreementId}/status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'DRAFT', reason: 'Reopened for edits' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('DRAFT');
    });

    it('returns 409 TRANSITION_NOT_AVAILABLE_YET when attempting to send for signature (deferred to Phase 6)', async () => {
      // Transition to PENDING_REVIEW first so transition to SENT is blueprint-valid
      await request(app)
        .patch(`/api/v1/agreements/${testAgreementId}/status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'PENDING_REVIEW' });

      const res = await request(app)
        .patch(`/api/v1/agreements/${testAgreementId}/status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'SENT' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('TRANSITION_NOT_AVAILABLE_YET');
      expect(res.body.error.message).toContain('Phase 6');
    });

    it('transitions DRAFT -> CANCELLED with audit logging', async () => {
      const res = await request(app)
        .patch(`/api/v1/agreements/${testAgreementId}/status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'CANCELLED', reason: 'Project abandoned by mutual agreement' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');
      expect(res.body.data.cancellationReason).toBe('Project abandoned by mutual agreement');
      expect(res.body.data.cancelledAt).toBeDefined();
    });
  });

  describe('5. Agreement Duplication (POST /api/v1/agreements/:id/duplicate)', () => {
    it('creates a fresh DRAFT copy with new reference number and resets rowVersion', async () => {
      const res = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/duplicate`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(201);
      expect(res.body.data.id).not.toBe(testAgreementId);
      expect(res.body.data.title).toContain('Copy of');
      expect(res.body.data.status).toBe('DRAFT');
      expect(res.body.data.rowVersion).toBe(1);
      expect(res.body.data.parties).toHaveLength(1); // Signer copied with reset status
      expect(res.body.data.clauses).toHaveLength(1);

      // Cleanup duplicated agreement
      await cleanupAgreement(res.body.data.id);
    });
  });

  describe('6. Archiving & Soft Delete', () => {
    it('archives CANCELLED agreement successfully (POST /archive)', async () => {
      const res = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/archive`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.isArchived).toBe(true);
      expect(res.body.data.archivedAt).toBeDefined();

      // Unarchive
      const unarchiveRes = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/unarchive`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(unarchiveRes.status).toBe(200);
      expect(unarchiveRes.body.data.isArchived).toBe(false);
    });

    it('soft-deletes a DRAFT agreement (DELETE /:id)', async () => {
      // Create temporary draft to delete
      const tempDraft = await prisma.agreement.create({
        data: {
          referenceNumber: `A2M-DEL-${Date.now()}`,
          organizationId: acmeOrgId,
          creatorId: (await prisma.user.findUnique({ where: { email: 'alex@agree2met.com' } }))!.id,
          categoryId: defaultCategoryId,
          title: 'Draft To Be Deleted',
          status: 'DRAFT',
          rowVersion: 1,
        },
      });

      const res = await request(app)
        .delete(`/api/v1/agreements/${tempDraft.id}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);

      // Check that it no longer appears in GET list
      const listRes = await request(app)
        .get(`/api/v1/agreements`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');
      const found = listRes.body.data.find((a: any) => a.id === tempDraft.id);
      expect(found).toBeUndefined();

      // Check in DB that deleted_at is set
      const dbRecord = await prisma.agreement.findUnique({ where: { id: tempDraft.id } });
      expect(dbRecord?.deletedAt).not.toBeNull();

      // Cleanup
      await prisma.agreement.delete({ where: { id: tempDraft.id } });
    });

    it('rejects soft deletion of non-draft agreement (returns 400)', async () => {
      // testAgreementId is currently CANCELLED
      const res = await request(app)
        .delete(`/api/v1/agreements/${testAgreementId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('Use Archive instead');
    });
  });

  describe('7. Agreement Versions History (GET /:id/versions)', () => {
    it('lists all historical version snapshots with creator information', async () => {
      const res = await request(app)
        .get(`/api/v1/agreements/${testAgreementId}/versions`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(3); // v1 create, v2 update, v3 status
      expect(res.body.data[0].versionNumber).toBeGreaterThan(res.body.data[1].versionNumber); // ordered desc
      expect(res.body.data[0].creator.email).toBe('alex@agree2met.com');
    });

    it('retrieves full snapshot content of version 1', async () => {
      const res = await request(app)
        .get(`/api/v1/agreements/${testAgreementId}/versions/1`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.versionNumber).toBe(1);
      expect(res.body.data.content.title).toBe('Integration Test Master Services Agreement');
      expect(res.body.data.content.parties).toHaveLength(2);
    });
  });

  describe('8. Agreement Categories & Template Clauses CRUD', () => {
    let customCatId: string;

    it('admin can create an organization-scoped category', async () => {
      const slug = `custom-cat-${Date.now()}`;
      const res = await request(app)
        .post('/api/v1/categories')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          name: 'Custom Enterprise NDA',
          slug,
          description: 'Customized NDA for enterprise clients',
          iconName: 'Shield',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe('Custom Enterprise NDA');
      expect(res.body.data.isSystemDefault).toBe(false);
      customCatId = res.body.data.id;
    });

    it('can retrieve template clauses for system category', async () => {
      const res = await request(app)
        .get(`/api/v1/categories/${defaultCategoryId}/template-clauses`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].sectionNumber).toBe('1.0');
    });

    it('forbids modifying or deleting system default categories', async () => {
      const updateRes = await request(app)
        .put(`/api/v1/categories/${defaultCategoryId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ name: 'Hacked Category' });

      expect(updateRes.status).toBe(403);

      const deleteRes = await request(app)
        .delete(`/api/v1/categories/${defaultCategoryId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(deleteRes.status).toBe(403);
    });

    it('deletes custom category when not in use', async () => {
      const res = await request(app)
        .delete(`/api/v1/categories/${customCatId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
    });
  });

  describe('9. Multi-Tenant Isolation for Agreement Writes', () => {
    it('forbids Globex user from modifying or viewing Acme agreement', async () => {
      // Globex user trying to update Acme agreement
      const res = await request(app)
        .put(`/api/v1/agreements/${testAgreementId}`)
        .set('Cookie', globexCookies.header)
        .set('X-CSRF-Token', globexCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 1,
          title: 'Unauthorized Cross-Tenant Update',
        });

      expect(res.status).toBe(404); // Returns 404 to avoid leaking existence
    });
  });

  describe('10. Role Matrix & Permissions Enforcement', () => {
    let member1DraftId: string;

    it('rejects VIEWER from creating agreements (403)', async () => {
      const res = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', viewerCookies.header)
        .set('X-CSRF-Token', viewerCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Viewer Attempt Agreement',
          categoryId: defaultCategoryId,
          parties: [{ name: 'Test', email: 'test@example.com', role: 'SIGNER' }],
        });

      expect(res.status).toBe(403);
    });

    it('allows MEMBER to create their own draft agreement', async () => {
      const res = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', member1Cookies.header)
        .set('X-CSRF-Token', member1Cookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Member 1 Draft Agreement',
          categoryId: defaultCategoryId,
          parties: [{ name: 'Test Party', email: 'party@example.com', role: 'SIGNER' }],
        });

      expect(res.status).toBe(201);
      member1DraftId = res.body.data.id;
      expect(res.body.data.creatorId).toBe(member1User.id);
    });

    it('rejects VIEWER from updating agreements (403)', async () => {
      const res = await request(app)
        .put(`/api/v1/agreements/${member1DraftId}`)
        .set('Cookie', viewerCookies.header)
        .set('X-CSRF-Token', viewerCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 1,
          title: 'Viewer Update Attempt',
        });

      expect(res.status).toBe(403);
    });

    it('rejects VIEWER from autosaving agreements (403)', async () => {
      const res = await request(app)
        .patch(`/api/v1/agreements/${member1DraftId}/autosave`)
        .set('Cookie', viewerCookies.header)
        .set('X-CSRF-Token', viewerCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 1,
          title: 'Viewer Autosave Attempt',
        });

      expect(res.status).toBe(403);
    });

    it('rejects a different MEMBER from modifying another member draft (403)', async () => {
      const res = await request(app)
        .put(`/api/v1/agreements/${member1DraftId}`)
        .set('Cookie', member2Cookies.header)
        .set('X-CSRF-Token', member2Cookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 1,
          title: 'Member 2 Hijack Attempt',
        });

      expect(res.status).toBe(403);
      expect(res.body.error.message).toContain('Members can only edit their own draft agreements');
    });

    it('allows the creator MEMBER to update their own draft (200)', async () => {
      const res = await request(app)
        .put(`/api/v1/agreements/${member1DraftId}`)
        .set('Cookie', member1Cookies.header)
        .set('X-CSRF-Token', member1Cookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 1,
          title: 'Member 1 Updated Title',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('Member 1 Updated Title');
      expect(res.body.data.rowVersion).toBe(2);
    });

    it('allows OWNER/ADMIN to edit any member draft (200)', async () => {
      const res = await request(app)
        .put(`/api/v1/agreements/${member1DraftId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 2,
          title: 'Owner Supervised Title',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('Owner Supervised Title');
      expect(res.body.data.rowVersion).toBe(3);

      // Cleanup
      await cleanupAgreement(member1DraftId);
    });
  });

  describe('11. Agreement Snapshot Policy & Immutability', () => {
    let snapshotAgreementId: string;

    it('creates v1 snapshot on initial draft creation', async () => {
      const res = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Snapshot Policy Agreement',
          categoryId: defaultCategoryId,
          parties: [{ name: 'Test Party', email: 'snap@example.com', role: 'SIGNER' }],
        });

      expect(res.status).toBe(201);
      snapshotAgreementId = res.body.data.id;

      const v1 = await prisma.agreementVersion.findFirst({
        where: { agreementId: snapshotAgreementId, versionNumber: 1 },
      });
      expect(v1).not.toBeNull();
    });

    it('autosaves draft fields and increments rowVersion', async () => {
      const res = await request(app)
        .patch(`/api/v1/agreements/${snapshotAgreementId}/autosave`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 1,
          title: 'Snapshot Policy Agreement (Autosaved)',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.rowVersion).toBe(2);
    });

    it('creates snapshot on explicit update of DRAFT', async () => {
      const res = await request(app)
        .put(`/api/v1/agreements/${snapshotAgreementId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 2,
          title: 'Snapshot Policy Agreement (Explicit Save)',
        });

      expect(res.status).toBe(200);

      const v2 = await prisma.agreementVersion.findFirst({
        where: { agreementId: snapshotAgreementId, versionNumber: 2 },
      });
      expect(v2).not.toBeNull();
      expect(v2?.changeSummary).toBeTruthy();
    });

    it('creates snapshot on state transition to PENDING_REVIEW', async () => {
      // Add mandatory clause and required dates so legal completeness check passes
      const updateRes = await request(app)
        .put(`/api/v1/agreements/${snapshotAgreementId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 3,
          title: 'Snapshot Policy Agreement Ready for Review',
          effectiveDate: '2026-12-01',
          expirationDate: '2027-12-01',
          parties: [{ name: 'Test Party', email: 'snap@example.com', role: 'SIGNER' }],
          clauses: [{ sectionNumber: '1.0', title: 'Scope', content: 'Valid clause content', isMandatory: true }],
        });
      expect(updateRes.status).toBe(200);

      const res = await request(app)
        .patch(`/api/v1/agreements/${snapshotAgreementId}/status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'PENDING_REVIEW' });

      expect(res.status).toBe(200);

      const v4 = await prisma.agreementVersion.findFirst({
        where: { agreementId: snapshotAgreementId, versionNumber: 4 },
      });
      expect(v4).not.toBeNull();
      expect(v4?.changeSummary).toContain('Status transitioned');
    });

    it('strictly forbids modifications or new snapshots once COMPLETED (terminal immutability)', async () => {
      // Simulate completed agreement directly in database
      await prisma.agreement.update({
        where: { id: snapshotAgreementId },
        data: { status: 'COMPLETED' },
      });

      const versionsBefore = await prisma.agreementVersion.count({
        where: { agreementId: snapshotAgreementId },
      });

      // 1. Attempt PUT
      const putRes = await request(app)
        .put(`/api/v1/agreements/${snapshotAgreementId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 5,
          title: 'Hacked Completed Agreement',
        });
      expect(putRes.status).toBe(400);

      // 2. Attempt Autosave
      const autoRes = await request(app)
        .patch(`/api/v1/agreements/${snapshotAgreementId}/autosave`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 5,
          title: 'Hacked Completed Autosave',
        });
      expect(autoRes.status).toBe(400);

      // 3. Attempt Status Transition
      const statusRes = await request(app)
        .patch(`/api/v1/agreements/${snapshotAgreementId}/status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'DRAFT' });
      expect(statusRes.status).toBe(400);

      // Verify no snapshots were created
      const versionsAfter = await prisma.agreementVersion.count({
        where: { agreementId: snapshotAgreementId },
      });
      expect(versionsAfter).toBe(versionsBefore);

      await cleanupAgreement(snapshotAgreementId);
    });
  });

  describe('12. Atomic Transaction Snapshot & Audit Rollback', () => {
    it('rolls back both agreement_versions snapshot and audit_events when transaction aborts', async () => {
      const agreement = await prisma.agreement.create({
        data: {
          referenceNumber: `ROLLBACK-TEST-${Date.now()}`,
          organizationId: acmeOrgId,
          creatorId: member1User.id,
          categoryId: defaultCategoryId,
          title: 'Rollback Atomicity Test',
          status: 'DRAFT',
          rowVersion: 1,
        },
      });

      const versionsBefore = await prisma.agreementVersion.count({ where: { agreementId: agreement.id } });
      const auditBefore = await prisma.auditEvent.count({ where: { agreementId: agreement.id } });

      // Execute transaction that creates snapshot and audit event, then throws
      await expect(
        prisma.$transaction(async (tx) => {
          await tx.agreementVersion.create({
            data: {
              agreementId: agreement.id,
              versionNumber: 1,
              content: { title: agreement.title },
              contentHash: 'dummyhash',
              createdBy: member1User.id,
              changeSummary: 'Testing atomicity',
            },
          });

          await auditService.createEvent(
            {
              agreementId: agreement.id,
              eventType: 'AGREEMENT_UPDATED',
              actorType: 'USER',
              actorId: member1User.id,
              actorName: 'Michael MemberOne',
              actorEmail: 'member1@acme.com',
              payload: { test: true },
            },
            tx
          );

          // Force failure
          throw new Error('SIMULATED_TRANSACTION_FAILURE');
        })
      ).rejects.toThrow('SIMULATED_TRANSACTION_FAILURE');

      // Verify both snapshot and audit event were rolled back
      const versionsAfter = await prisma.agreementVersion.count({ where: { agreementId: agreement.id } });
      const auditAfter = await prisma.auditEvent.count({ where: { agreementId: agreement.id } });

      expect(versionsAfter).toBe(versionsBefore);
      expect(auditAfter).toBe(auditBefore);

      await cleanupAgreement(agreement.id);
    });
  });

  describe('13. Concurrent Parallel Updates with Optimistic Locking', () => {
    it('guarantees exactly one of two concurrent updates with expectedRowVersion: 1 wins, and one receives 409', async () => {
      // Create initial draft
      const createRes = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Concurrency Benchmark Draft',
          categoryId: defaultCategoryId,
          parties: [{ name: 'Test Party', email: 'party@example.com', role: 'SIGNER' }],
        });

      expect(createRes.status).toBe(201);
      const concId = createRes.body.data.id;
      expect(createRes.body.data.rowVersion).toBe(1);

      // Fire two concurrent updates with expectedRowVersion: 1
      const update1 = request(app)
        .put(`/api/v1/agreements/${concId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 1,
          title: 'Concurrent Winner Update 1',
        });

      const update2 = request(app)
        .put(`/api/v1/agreements/${concId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expectedRowVersion: 1,
          title: 'Concurrent Winner Update 2',
        });

      const [res1, res2] = await Promise.all([update1, update2]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([200, 409]);

      const conflictRes = res1.status === 409 ? res1 : res2;
      expect(conflictRes.body.error.code).toBe('VERSION_CONFLICT');

      // Check rowVersion in database is 2
      const updated = await prisma.agreement.findUnique({ where: { id: concId } });
      expect(updated?.rowVersion).toBe(2);

      await cleanupAgreement(concId);
    });
  });

  describe('14. Soft-Delete Cryptographic Integrity Verification', () => {
    it('hides draft from list and detail (404), while auditService.verifyChain passes 100%', async () => {
      // 1. Create draft
      const createRes = await request(app)
        .post('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Audit Integrity Soft Delete Draft',
          categoryId: defaultCategoryId,
          parties: [{ name: 'Party A', email: 'a@example.com', role: 'SIGNER' }],
        });
      expect(createRes.status).toBe(201);
      const delId = createRes.body.data.id;

      // 2. Perform soft-delete
      const delRes = await request(app)
        .delete(`/api/v1/agreements/${delId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(delRes.status).toBe(200);

      // 3. Verify GET by ID returns 404
      const getRes = await request(app)
        .get(`/api/v1/agreements/${delId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(getRes.status).toBe(404);

      // 4. Verify list does not include soft-deleted agreement
      const listRes = await request(app)
        .get('/api/v1/agreements')
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');
      const found = listRes.body.data.find((a: any) => a.id === delId);
      expect(found).toBeUndefined();

      // 5. Verify cryptographic hash chain remains 100% valid
      const chainVerification = await auditService.verifyChain(delId);
      expect(chainVerification.isValid).toBe(true);
      expect(chainVerification.tamperedEventId).toBeUndefined();

      // Cleanup
      await cleanupAgreement(delId);
    });
  });
});
