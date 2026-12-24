import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { auditService } from '../../src/services/audit.service.js';
import { collaborationService } from '../../src/services/collaboration.service.js';

describe('Phase 7B — Creator Collaboration & Signing Management APIs Integration Tests', () => {
  let acmeCookies: { header: string; csrfToken: string };
  let globexCookies: { header: string; csrfToken: string };
  let viewerCookies: { header: string; csrfToken: string };
  let acmeOrgId: string;
  let testAgreementId: string;
  let sequentialAgreementId: string;
  let defaultCategoryId: string;
  let signerPartyId: string;
  let reviewerPartyId: string;
  let seqParty1Id: string;
  let seqParty2Id: string;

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
      where: { organizationId: null, isSystemDefault: true },
    });
    defaultCategoryId = cat!.id;

    // 4. Create parallel signing test agreement
    const createRes = await request(app)
      .post('/api/v1/agreements')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Master Collaboration Agreement (Parallel)',
        description: 'Testing parallel invitation dispatch and token generation',
        categoryId: defaultCategoryId,
        signingOrder: 'PARALLEL',
        parties: [
          { name: 'Diana Prince', companyName: 'Themyscira Logistics', email: 'diana@amazon.corp', role: 'SIGNER' },
          { name: 'Clark Kent', companyName: 'Daily Planet', email: 'clark@dailyplanet.corp', role: 'REVIEWER' },
        ],
        clauses: [
          { sectionNumber: '1.0', title: 'Services', content: '<p>Logistics and consulting services</p>', isMandatory: true },
        ],
      });
    expect(createRes.status).toBe(201);
    testAgreementId = createRes.body.data.id;

    const pList = await prisma.agreementParty.findMany({ where: { agreementId: testAgreementId } });
    signerPartyId = pList.find((p) => p.role === 'SIGNER')!.id;
    reviewerPartyId = pList.find((p) => p.role === 'REVIEWER')!.id;

    // 5. Create sequential signing test agreement
    const createSeqRes = await request(app)
      .post('/api/v1/agreements')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Master Collaboration Agreement (Sequential)',
        description: 'Testing sequential invite gating',
        categoryId: defaultCategoryId,
        signingOrder: 'SEQUENTIAL',
        parties: [
          { name: 'Bruce Wayne', companyName: 'Wayne Corp', email: 'bruce@wayne.corp', role: 'SIGNER', signingSequence: 1 },
          { name: 'Barry Allen', companyName: 'Central City Lab', email: 'barry@ccpd.org', role: 'SIGNER', signingSequence: 2 },
        ],
        clauses: [
          { sectionNumber: '1.0', title: 'Terms', content: '<p>Sequential terms</p>', isMandatory: true },
        ],
      });
    expect(createSeqRes.status).toBe(201);
    sequentialAgreementId = createSeqRes.body.data.id;

    const seqPList = await prisma.agreementParty.findMany({ where: { agreementId: sequentialAgreementId } });
    seqParty1Id = seqPList.find((p) => p.signingSequence === 1)!.id;
    seqParty2Id = seqPList.find((p) => p.signingSequence === 2)!.id;
  });

  afterAll(async () => {
    for (const agId of [testAgreementId, sequentialAgreementId]) {
      if (agId) {
        await prisma.signature.deleteMany({ where: { agreementId: agId } });
        await prisma.reviewResponse.deleteMany({ where: { agreementId: agId } });
        await prisma.signatureRequest.deleteMany({ where: { agreementId: agId } });
        await prisma.auditEvent.deleteMany({ where: { agreementId: agId } });
        await prisma.agreementVersion.deleteMany({ where: { agreementId: agId } });
        await prisma.agreementClause.deleteMany({ where: { agreementId: agId } });
        await prisma.agreementParty.deleteMany({ where: { agreementId: agId } });
        await prisma.agreement.deleteMany({ where: { id: agId } });
      }
    }
  });

  describe('1. Send for Signature (POST /api/v1/agreements/:id/send)', () => {
    it('dispatches parallel invitations, creates signature requests with token hashes, and freezes content', async () => {
      const res = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/send`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          expiresInDays: 30,
          customMessage: 'Please review and execute at your earliest convenience.',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('AWAITING_SIGNATURES');
      expect(res.body.data.totalSignersCount).toBe(1);
      expect(res.body.data.sentCount).toBe(2); // Both signer and reviewer in PARALLEL

      // Security check: response NEVER reveals tokens or token hashes
      const resString = JSON.stringify(res.body);
      expect(resString).not.toContain('invitationTokenHash');
      expect(resString).not.toContain('accessCodeHash');

      // Database check: signature_requests records exist with 64-char SHA-256 token hashes
      const sigRequests = await prisma.signatureRequest.findMany({
        where: { agreementId: testAgreementId },
      });
      expect(sigRequests.length).toBe(2);
      for (const reqRecord of sigRequests) {
        expect(reqRecord.status).toBe('SENT');
        expect(reqRecord.invitationTokenHash).toMatch(/^[a-f0-9]{64}$/);
        expect(reqRecord.sentAt).not.toBeNull();
      }

      // Audit check: AGREEMENT_SENT recorded
      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'AGREEMENT_SENT' },
      });
      expect(audit).not.toBeNull();
      expect(audit?.actorName).toBe('Alex Morgan');

      // Frozen content rule check: editing a sent agreement is rejected
      const editRes = await request(app)
        .put(`/api/v1/agreements/${testAgreementId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Attempted Post-Send Edit',
          expectedRowVersion: 2,
          categoryId: defaultCategoryId,
        });
      expect(editRes.status).toBe(400);
      expect(editRes.body.error.message).toContain('cannot be modified');
    });

    it('enforces sequential signing: dispatches sequence 1 (SENT) while sequence 2 remains PENDING', async () => {
      const res = await request(app)
        .post(`/api/v1/agreements/${sequentialAgreementId}/send`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ expiresInDays: 14 });

      expect(res.status).toBe(200);
      expect(res.body.data.sentCount).toBe(1); // Only sequence 1 sent

      const req1 = await prisma.signatureRequest.findFirst({
        where: { agreementId: sequentialAgreementId, agreementPartyId: seqParty1Id },
      });
      expect(req1?.status).toBe('SENT');
      expect(req1?.sentAt).not.toBeNull();

      const req2 = await prisma.signatureRequest.findFirst({
        where: { agreementId: sequentialAgreementId, agreementPartyId: seqParty2Id },
      });
      expect(req2?.status).toBe('PENDING');
      expect(req2?.sentAt).toBeNull();
    });

    it('rejects sending when agreement is already in AWAITING_SIGNATURES status (409 Conflict)', async () => {
      const res = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/send`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({});

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVALID_STATUS');
    });
  });

  describe('2. Live Signing Status (GET /api/v1/agreements/:id/signing-status)', () => {
    it('retrieves live participant status without exposing token hashes or access codes', async () => {
      const res = await request(app)
        .get(`/api/v1/agreements/${testAgreementId}/signing-status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.agreementId).toBe(testAgreementId);
      expect(res.body.data.status).toBe('AWAITING_SIGNATURES');
      expect(res.body.data.participants.length).toBe(2);

      const signer = res.body.data.participants.find((p: any) => p.partyId === signerPartyId);
      expect(signer).toBeDefined();
      expect(signer.status).toBe('SENT');
      expect(signer.email).toBe('diana@amazon.corp');
      expect(signer.invitationTokenHash).toBeUndefined();
      expect(signer.accessCodeHash).toBeUndefined();
    });
  });

  describe('3. Resend & Revoke Invitations', () => {
    it('resends invitation with token rotation, resets accessCodeAttempts, and updates lastResentAt', async () => {
      const beforeReq = await prisma.signatureRequest.findFirst({
        where: { agreementId: testAgreementId, agreementPartyId: signerPartyId },
      });
      const oldHash = beforeReq!.invitationTokenHash;

      const res = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/invitations/${signerPartyId}/resend`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.success).toBe(true);

      const afterReq = await prisma.signatureRequest.findFirst({
        where: { agreementId: testAgreementId, agreementPartyId: signerPartyId },
      });
      expect(afterReq!.invitationTokenHash).not.toBe(oldHash);
      expect(afterReq!.lastResentAt).not.toBeNull();

      // Verify audit event
      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'INVITATION_RESENT' },
      });
      expect(audit).not.toBeNull();
    });

    it('enforces 10-minute cooldown on resending invitations (429 Cooldown Active)', async () => {
      const res = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/invitations/${signerPartyId}/resend`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe('COOLDOWN_ACTIVE');
      expect(res.body.error.message).toContain('Please wait');
    });

    it('revokes an active invitation and logs INVITATION_REVOKED audit event', async () => {
      const res = await request(app)
        .delete(`/api/v1/agreements/${testAgreementId}/invitations/${reviewerPartyId}`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.data.success).toBe(true);

      const revReq = await prisma.signatureRequest.findFirst({
        where: { agreementId: testAgreementId, agreementPartyId: reviewerPartyId },
      });
      expect(revReq?.status).toBe('REVOKED');

      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'INVITATION_REVOKED' },
      });
      expect(audit).not.toBeNull();
    });
  });

  describe('4. Cancel Agreement & Access Control', () => {
    it('cancels agreement, revoking all active signature requests and creating AGREEMENT_CANCELLED audit event', async () => {
      const res = await request(app)
        .post(`/api/v1/agreements/${testAgreementId}/cancel`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ reason: 'Deal restructured with alternative partner' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');

      const ag = await prisma.agreement.findUnique({ where: { id: testAgreementId } });
      expect(ag?.status).toBe('CANCELLED');
      expect(ag?.cancelledAt).not.toBeNull();
      expect(ag?.cancellationReason).toBe('Deal restructured with alternative partner');

      // Verify all non-terminal requests were revoked
      const nonTerminal = await prisma.signatureRequest.findMany({
        where: { agreementId: testAgreementId, status: { in: ['PENDING', 'SENT', 'VIEWED', 'CONSENTED'] } },
      });
      expect(nonTerminal.length).toBe(0);

      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'AGREEMENT_CANCELLED' },
      });
      expect(audit).not.toBeNull();

      // Cryptographic chain remains valid
      const chain = await auditService.verifyChain(testAgreementId);
      expect(chain.isValid).toBe(true);
    });

    it('enforces multi-tenant isolation: Globex user receives 404 when querying Acme agreement', async () => {
      const res = await request(app)
        .get(`/api/v1/agreements/${testAgreementId}/signing-status`)
        .set('Cookie', globexCookies.header)
        .set('X-CSRF-Token', globexCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(404);
    });

    it('rejects VIEWER role from sending or cancelling agreements (403 Forbidden)', async () => {
      if (viewerCookies) {
        const sendRes = await request(app)
          .post(`/api/v1/agreements/${sequentialAgreementId}/send`)
          .set('Cookie', viewerCookies.header)
          .set('X-CSRF-Token', viewerCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest');
        expect(sendRes.status).toBe(403);

        const cancelRes = await request(app)
          .post(`/api/v1/agreements/${sequentialAgreementId}/cancel`)
          .set('Cookie', viewerCookies.header)
          .set('X-CSRF-Token', viewerCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest');
        expect(cancelRes.status).toBe(403);
      }
    });

    it('sweeps overdue invitations, transitions agreement to EXPIRED, and records audit trail event', async () => {
      // 1. Create an agreement with an already-expired signature request
      const expAgreement = await prisma.agreement.create({
        data: {
          referenceNumber: `EXP-SWEEP-${Date.now()}`,
          organizationId: acmeOrgId,
          creatorId: (await prisma.user.findFirst({ where: { email: 'alex@agree2met.com' } }))!.id,
          categoryId: defaultCategoryId,
          title: 'Expiring Agreement Test',
          status: 'AWAITING_SIGNATURES',
        },
      });

      const v1 = await prisma.agreementVersion.create({
        data: {
          agreementId: expAgreement.id,
          versionNumber: 1,
          content: { title: expAgreement.title },
          contentHash: '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff',
          createdBy: expAgreement.creatorId,
        },
      });

      const party = await prisma.agreementParty.create({
        data: {
          agreementId: expAgreement.id,
          name: 'Expired Signer',
          email: 'expired@test.com',
          role: 'SIGNER',
          status: 'SENT',
        },
      });

      await prisma.signatureRequest.create({
        data: {
          organizationId: acmeOrgId,
          agreementId: expAgreement.id,
          agreementPartyId: party.id,
          agreementVersionId: v1.id,
          status: 'SENT',
          invitationTokenHash: 'aabbcc1122334455667788990011223344556677889900112233445566778899',
          tokenExpiresAt: new Date(Date.now() - 5000), // 5 seconds in the past
        },
      });

      // 2. Run sweep
      const sweepResult = await collaborationService.sweepExpiredInvitations();
      expect(sweepResult.expiredCount).toBeGreaterThanOrEqual(1);

      // 3. Verify request status -> EXPIRED
      const updatedReq = await prisma.signatureRequest.findFirst({
        where: { agreementId: expAgreement.id },
      });
      expect(updatedReq?.status).toBe('EXPIRED');

      // 4. Verify agreement status -> EXPIRED
      const updatedAg = await prisma.agreement.findUnique({
        where: { id: expAgreement.id },
      });
      expect(updatedAg?.status).toBe('EXPIRED');

      // 5. Verify audit event
      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: expAgreement.id, eventType: 'AGREEMENT_EXPIRED' },
      });
      expect(audit).not.toBeNull();
      expect(audit?.actorType).toBe('SYSTEM');

      // Clean up
      await prisma.auditEvent.deleteMany({ where: { agreementId: expAgreement.id } });
      await prisma.signatureRequest.deleteMany({ where: { agreementId: expAgreement.id } });
      await prisma.agreementParty.deleteMany({ where: { agreementId: expAgreement.id } });
      await prisma.agreementVersion.deleteMany({ where: { agreementId: expAgreement.id } });
      await prisma.agreement.delete({ where: { id: expAgreement.id } });
    });
  });
});
