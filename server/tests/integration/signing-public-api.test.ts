import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { storageService } from '../../src/services/storage.service.js';
import { auditService } from '../../src/services/audit.service.js';
import { STANDARD_CONSENT_TEXT } from '../../src/services/signing.service.js';

describe('Phase 7C — Public Electronic Signing & Review API Integration Tests', () => {
  let acmeOrgId: string;
  let creatorId: string;
  let defaultCategoryId: string;
  let testAgreementId: string;
  let testVersionId: string;
  let accessCodeAgreementId: string;
  let party1Id: string;
  let party2Id: string;
  let reviewerPartyId: string;
  let party1Token: string;
  let party2Token: string;
  let reviewerToken: string;
  let accessCodeToken: string;
  let accessCodePartyId: string;
  const ACCESS_CODE_RAW = 'Secr3t!23';

  const SAMPLE_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  beforeAll(async () => {
    const acmeOrg = await prisma.organization.findUnique({ where: { slug: 'acme-corp' } });
    acmeOrgId = acmeOrg!.id;

    const user = await prisma.user.findFirst({ where: { email: 'alex@agree2met.com' } });
    creatorId = user!.id;

    const cat = await prisma.agreementCategory.findFirst({
      where: { organizationId: null, isSystemDefault: true },
    });
    defaultCategoryId = cat!.id;

    const agreement = await prisma.agreement.create({
      data: {
        referenceNumber: `SIGN-TEST-${Date.now()}`,
        organizationId: acmeOrgId,
        creatorId,
        categoryId: defaultCategoryId,
        title: 'Enterprise Cloud SLA & Partnership Agreement',
        status: 'DRAFT',
        signingOrder: 'PARALLEL',
        totalSignersCount: 2,
        completedSignersCount: 0,
      },
    });
    testAgreementId = agreement.id;

    const version = await prisma.agreementVersion.create({
      data: {
        agreementId: testAgreementId,
        versionNumber: 1,
        content: {
          title: agreement.title,
          effectiveDate: '2026-12-01',
          expirationDate: '2027-12-01',
          parties: [
            { name: 'Diana Prince', email: 'diana@amazon.corp', role: 'SIGNER', signingSequence: 1 },
            { name: 'Bruce Wayne', email: 'bruce@wayne.corp', role: 'SIGNER', signingSequence: 1 },
            { name: 'Clark Kent', email: 'clark@dailyplanet.corp', role: 'REVIEWER', signingSequence: 1 },
          ],
          clauses: [
            { sectionNumber: '1.0', title: 'Scope', content: '<p>Standard electronic cloud services.</p>', displayOrder: 1 },
          ],
        },
        contentHash: 'f4b3c2d1e0a987654321fedcba0987654321fedcba0987654321fedcba098765',
        createdBy: creatorId,
      },
    });
    testVersionId = version.id;

    const p1 = await prisma.agreementParty.create({
      data: { agreementId: testAgreementId, name: 'Diana Prince', email: 'diana@amazon.corp', role: 'SIGNER', signingSequence: 1 },
    });
    party1Id = p1.id;

    const p2 = await prisma.agreementParty.create({
      data: { agreementId: testAgreementId, name: 'Bruce Wayne', email: 'bruce@wayne.corp', role: 'SIGNER', signingSequence: 1 },
    });
    party2Id = p2.id;

    const pRev = await prisma.agreementParty.create({
      data: { agreementId: testAgreementId, name: 'Clark Kent', email: 'clark@dailyplanet.corp', role: 'REVIEWER', signingSequence: 1 },
    });
    reviewerPartyId = pRev.id;

    party1Token = crypto.randomBytes(32).toString('hex');
    await prisma.signatureRequest.create({
      data: {
        organizationId: acmeOrgId,
        agreementId: testAgreementId,
        agreementPartyId: party1Id,
        agreementVersionId: testVersionId,
        role: 'SIGNER',
        status: 'SENT',
        invitationTokenHash: crypto.createHash('sha256').update(party1Token).digest('hex'),
        tokenExpiresAt: new Date(Date.now() + 30 * 86400000),
        sentAt: new Date(),
      },
    });

    party2Token = crypto.randomBytes(32).toString('hex');
    await prisma.signatureRequest.create({
      data: {
        organizationId: acmeOrgId,
        agreementId: testAgreementId,
        agreementPartyId: party2Id,
        agreementVersionId: testVersionId,
        role: 'SIGNER',
        status: 'SENT',
        invitationTokenHash: crypto.createHash('sha256').update(party2Token).digest('hex'),
        tokenExpiresAt: new Date(Date.now() + 30 * 86400000),
        sentAt: new Date(),
      },
    });

    reviewerToken = crypto.randomBytes(32).toString('hex');
    await prisma.signatureRequest.create({
      data: {
        organizationId: acmeOrgId,
        agreementId: testAgreementId,
        agreementPartyId: reviewerPartyId,
        agreementVersionId: testVersionId,
        role: 'REVIEWER',
        status: 'SENT',
        invitationTokenHash: crypto.createHash('sha256').update(reviewerToken).digest('hex'),
        tokenExpiresAt: new Date(Date.now() + 30 * 86400000),
        sentAt: new Date(),
      },
    });

    await prisma.agreement.update({
      where: { id: testAgreementId },
      data: { status: 'AWAITING_SIGNATURES' },
    });

    const acAgreement = await prisma.agreement.create({
      data: {
        referenceNumber: `AC-TEST-${Date.now()}`,
        organizationId: acmeOrgId,
        creatorId,
        categoryId: defaultCategoryId,
        title: 'Access Code Protected Agreement',
        status: 'AWAITING_SIGNATURES',
      },
    });
    accessCodeAgreementId = acAgreement.id;

    const acVersion = await prisma.agreementVersion.create({
      data: {
        agreementId: accessCodeAgreementId,
        versionNumber: 1,
        content: { title: acAgreement.title },
        contentHash: 'aaaabbbbccccdddd1111222233334444555566667777888899990000ffffffff',
        createdBy: creatorId,
      },
    });

    const pCode = await prisma.agreementParty.create({
      data: { agreementId: accessCodeAgreementId, name: 'Arthur Curry', email: 'arthur@atlantis.corp', role: 'SIGNER', signingSequence: 1 },
    });
    accessCodePartyId = pCode.id;

    accessCodeToken = crypto.randomBytes(32).toString('hex');
    await prisma.signatureRequest.create({
      data: {
        organizationId: acmeOrgId,
        agreementId: accessCodeAgreementId,
        agreementPartyId: accessCodePartyId,
        agreementVersionId: acVersion.id,
        role: 'SIGNER',
        status: 'SENT',
        invitationTokenHash: crypto.createHash('sha256').update(accessCodeToken).digest('hex'),
        accessCodeHash: crypto.createHash('sha256').update(ACCESS_CODE_RAW).digest('hex'),
        tokenExpiresAt: new Date(Date.now() + 30 * 86400000),
        sentAt: new Date(),
      },
    });
  });

  afterAll(async () => {
    for (const agId of [testAgreementId, accessCodeAgreementId]) {
      if (agId) {
        await prisma.signature.deleteMany({ where: { agreementId: agId } });
        await prisma.reviewResponse.deleteMany({ where: { agreementId: agId } });
        await prisma.signatureRequest.deleteMany({ where: { agreementId: agId } });
        await prisma.agreementDocument.deleteMany({ where: { agreementId: agId } });
        await prisma.auditEvent.deleteMany({ where: { agreementId: agId } });
        await prisma.agreementParty.deleteMany({ where: { agreementId: agId } });
        await prisma.agreementVersion.deleteMany({ where: { agreementId: agId } });
        await prisma.agreement.delete({ where: { id: agId } });
      }
    }
  });

  describe('1. Open Signing Session (POST /api/v1/signing/open)', () => {
    it('requires X-Requested-With header on public signing endpoints (403 Forbidden when missing)', async () => {
      const res = await request(app)
        .post('/api/v1/signing/open')
        .send({ token: party1Token });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('opens document with valid unauthenticated token, returns consent text + notices and sets security headers', async () => {
      const res = await request(app)
        .post('/api/v1/signing/open')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: party1Token });

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.headers['referrer-policy']).toBe('no-referrer');

      expect(res.body.data.agreementId).toBe(testAgreementId);
      expect(res.body.data.title).toBe('Enterprise Cloud SLA & Partnership Agreement');
      expect(res.body.data.contentHash).toBeDefined();
      expect(res.body.data.consentText).toBe(STANDARD_CONSENT_TEXT);
      expect(res.body.data.identityNotice).toContain('Agree2Met does not independently verify identity.');
      expect(res.body.data.signatureRecordNotice).toContain('not a certificate-based digital signature');
      expect(res.body.data.participant.name).toBe('Diana Prince');
      expect(res.body.data.participant.status).toBe('VIEWED');

      const reqRecord = await prisma.signatureRequest.findFirst({
        where: { agreementPartyId: party1Id },
      });
      expect(reqRecord?.status).toBe('VIEWED');
      expect(reqRecord?.firstViewedAt).not.toBeNull();

      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'INVITATION_VIEWED' },
      });
      expect(audit).not.toBeNull();
      expect(audit?.actorType).toBe('PARTY');
    });

    it('enforces access code gate: prompts when code missing, locks out after 5 invalid attempts', async () => {
      const promptRes = await request(app)
        .post('/api/v1/signing/open')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: accessCodeToken });

      expect(promptRes.status).toBe(200);
      expect(promptRes.body.data.requiresAccessCode).toBe(true);
      expect(promptRes.body.data.partyName).toBe('Arthur Curry');

      const wrongCodeRes = await request(app)
        .post('/api/v1/signing/open')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: accessCodeToken, accessCode: 'WrongPass!' });

      expect(wrongCodeRes.status).toBe(401);
      expect(wrongCodeRes.body.error.code).toBe('UNAUTHORIZED');

      for (let i = 0; i < 4; i++) {
        await request(app)
          .post('/api/v1/signing/open')
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({ token: accessCodeToken, accessCode: 'WrongPass!' });
      }

      const lockedRes = await request(app)
        .post('/api/v1/signing/open')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: accessCodeToken, accessCode: ACCESS_CODE_RAW });

      expect(lockedRes.status).toBe(429);
      expect(lockedRes.body.error.code).toBe('ACCESS_CODE_LOCKED');
    });

    it('returns generic message for invalid or non-existent token (anti-enumeration)', async () => {
      const res = await request(app)
        .post('/api/v1/signing/open')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: '0000000000000000000000000000000000000000000000000000000000000000' });

      expect(res.status).toBe(404);
      expect(res.body.error.message).toBe(
        'This link is no longer valid. Check your latest email from Agree2Met or ask the sender to resend.'
      );
      expect(res.headers['cache-control']).toContain('no-store');
    });
  });

  describe('2. Affirmative Electronic Consent (POST /api/v1/signing/consent)', () => {
    it('records electronic consent and logs ELECTRONIC_CONSENT_GIVEN audit event with actorType PARTY', async () => {
      const res = await request(app)
        .post('/api/v1/signing/consent')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: party1Token, consentTextVersion: 'v1' });

      expect(res.status).toBe(200);
      expect(res.body.data.success).toBe(true);
      expect(res.body.data.consentedAt).toBeDefined();

      const reqRecord = await prisma.signatureRequest.findFirst({
        where: { agreementPartyId: party1Id },
      });
      expect(reqRecord?.status).toBe('CONSENTED');
      expect(reqRecord?.consentedAt).not.toBeNull();

      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'ELECTRONIC_CONSENT_GIVEN' },
      });
      expect(audit).not.toBeNull();
      expect(audit?.actorType).toBe('PARTY');
    });
  });

  describe('3. Electronic Signing (POST /api/v1/signing/sign)', () => {
    it('signs document with drawn signature, persists image to S3 with unguessable key, and transitions to PARTIALLY_SIGNED', async () => {
      const res = await request(app)
        .post('/api/v1/signing/sign')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          token: party1Token,
          signatureType: 'DRAWN',
          signatureData: SAMPLE_PNG_DATA_URL,
          documentHash: 'f4b3c2d1e0a987654321fedcba0987654321fedcba0987654321fedcba098765',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('PARTIALLY_SIGNED');
      expect(res.body.data.partyId).toBe(party1Id);

      const sig = await prisma.signature.findFirst({
        where: { agreementId: testAgreementId },
      });
      expect(sig).not.toBeNull();
      expect(sig?.signatureType).toBe('DRAWN');
      expect(sig?.storageKey).toMatch(new RegExp(`^signatures/${acmeOrgId}/${testAgreementId}/${party1Id}-[a-f0-9]{32}\\.png$`));
      expect(sig?.imageSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(sig?.documentSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(sig?.consentTextVersion).toBe('v1');

      const imgBuffer = await storageService.getObject(sig!.storageKey!);
      expect(imgBuffer).not.toBeNull();
      expect(imgBuffer.length).toBeGreaterThan(0);

      const ag = await prisma.agreement.findUnique({ where: { id: testAgreementId } });
      expect(ag?.status).toBe('PARTIALLY_SIGNED');
      expect(ag?.completedSignersCount).toBe(1);

      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'AGREEMENT_SIGNED' },
      });
      expect(audit).not.toBeNull();
      expect(audit?.actorType).toBe('PARTY');
      expect(audit?.actorName).toBe('Diana Prince');
    });

    it('rejects duplicate signing attempt by the same participant (409 ALREADY_SIGNED)', async () => {
      const res = await request(app)
        .post('/api/v1/signing/sign')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          token: party1Token,
          signatureType: 'DRAWN',
          signatureData: SAMPLE_PNG_DATA_URL,
        });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ALREADY_SIGNED');
    });

    it('rejects signing without prior consent (422 CONSENT_REQUIRED) then completes after consent', async () => {
      const noConsentRes = await request(app)
        .post('/api/v1/signing/sign')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          token: party2Token,
          signatureType: 'TYPED',
          typedName: 'Bruce Wayne',
          fontId: 'font-great-vibes',
        });

      expect(noConsentRes.status).toBe(422);
      expect(noConsentRes.body.error.code).toBe('CONSENT_REQUIRED');

      const consentRes = await request(app)
        .post('/api/v1/signing/consent')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: party2Token, consentTextVersion: 'v1' });
      expect(consentRes.status).toBe(200);

      const res = await request(app)
        .post('/api/v1/signing/sign')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          token: party2Token,
          signatureType: 'TYPED',
          typedName: 'Bruce Wayne',
          fontId: 'font-great-vibes',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('COMPLETED');

      const ag = await prisma.agreement.findUnique({ where: { id: testAgreementId } });
      expect(ag?.status).toBe('COMPLETED');
      expect(ag?.completedAt).not.toBeNull();

      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'AGREEMENT_COMPLETED' },
      });
      expect(audit).not.toBeNull();

      const chain = await auditService.verifyChain(testAgreementId);
      expect(chain.isValid).toBe(true);
    });
  });

  describe('4. Reviewer Decisions (POST /api/v1/signing/review)', () => {
    it('records reviewer approval with comment and logs REVIEW_APPROVED audit event', async () => {
      const res = await request(app)
        .post('/api/v1/signing/review')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          token: reviewerToken,
          decision: 'APPROVED',
          comment: 'All clauses conform with company policy.',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.success).toBe(true);
      expect(res.body.data.decision).toBe('APPROVED');

      const reviewRecord = await prisma.reviewResponse.findFirst({
        where: { agreementId: testAgreementId },
      });
      expect(reviewRecord).not.toBeNull();
      expect(reviewRecord?.decision).toBe('APPROVED');
      expect(reviewRecord?.comment).toBe('All clauses conform with company policy.');

      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: testAgreementId, eventType: 'REVIEW_APPROVED' },
      });
      expect(audit).not.toBeNull();
      expect(audit?.actorType).toBe('PARTY');
    });
  });

  describe('5. Decline Signing (POST /api/v1/signing/decline)', () => {
    let declineAgreementId: string;
    let declineToken: string;

    beforeAll(async () => {
      const dAg = await prisma.agreement.create({
        data: {
          referenceNumber: `DEC-TEST-${Date.now()}`,
          organizationId: acmeOrgId,
          creatorId,
          categoryId: defaultCategoryId,
          title: 'Agreement Slated for Decline',
          status: 'AWAITING_SIGNATURES',
        },
      });
      declineAgreementId = dAg.id;

      const dVer = await prisma.agreementVersion.create({
        data: {
          agreementId: declineAgreementId,
          versionNumber: 1,
          content: { title: dAg.title },
          contentHash: '1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff',
          createdBy: creatorId,
        },
      });

      const dParty = await prisma.agreementParty.create({
        data: {
          agreementId: declineAgreementId,
          name: 'Declining Signer',
          email: 'decline@test.com',
          role: 'SIGNER',
          status: 'SENT',
        },
      });

      declineToken = crypto.randomBytes(32).toString('hex');
      await prisma.signatureRequest.create({
        data: {
          organizationId: acmeOrgId,
          agreementId: declineAgreementId,
          agreementPartyId: dParty.id,
          agreementVersionId: dVer.id,
          role: 'SIGNER',
          status: 'SENT',
          invitationTokenHash: crypto.createHash('sha256').update(declineToken).digest('hex'),
          tokenExpiresAt: new Date(Date.now() + 30 * 86400000),
        },
      });
    });

    afterAll(async () => {
      if (declineAgreementId) {
        await prisma.signatureRequest.deleteMany({ where: { agreementId: declineAgreementId } });
        await prisma.auditEvent.deleteMany({ where: { agreementId: declineAgreementId } });
        await prisma.agreementParty.deleteMany({ where: { agreementId: declineAgreementId } });
        await prisma.agreementVersion.deleteMany({ where: { agreementId: declineAgreementId } });
        await prisma.agreement.delete({ where: { id: declineAgreementId } });
      }
    });

    it('requires a decline reason and transitions agreement to REJECTED with actorType PARTY', async () => {
      const missingReasonRes = await request(app)
        .post('/api/v1/signing/decline')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: declineToken, reason: 'no' });
      expect(missingReasonRes.status).toBe(400);

      const res = await request(app)
        .post('/api/v1/signing/decline')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: declineToken, reason: 'Payment terms are unacceptable.' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('REJECTED');

      const ag = await prisma.agreement.findUnique({ where: { id: declineAgreementId } });
      expect(ag?.status).toBe('REJECTED');
      expect(ag?.rejectionReason).toBe('Payment terms are unacceptable.');

      const audit = await prisma.auditEvent.findFirst({
        where: { agreementId: declineAgreementId, eventType: 'AGREEMENT_DECLINED' },
      });
      expect(audit).not.toBeNull();
      expect(audit?.actorType).toBe('PARTY');
    });
  });

  describe('6. Download Executed Document (POST /api/v1/signing/download)', () => {
    it('generates a 5-minute presigned download URL for completed agreement', async () => {
      const mockKey = `documents/${acmeOrgId}/${testAgreementId}/v1-executed.pdf`;
      await storageService.putObject(mockKey, Buffer.from('%PDF-1.4 Executed Document'), 'application/pdf');

      await prisma.agreementDocument.upsert({
        where: {
          uq_agreement_version_doc: {
            agreementVersionId: testVersionId,
            documentType: 'EXECUTED_PDF',
            templateVersion: 'v1',
          },
        },
        update: {
          status: 'READY',
          storageKey: mockKey,
          fileSizeBytes: 30,
          sha256: '9876543210abcdef9876543210abcdef9876543210abcdef9876543210abcdef',
          pageCount: 2,
        },
        create: {
          organizationId: acmeOrgId,
          agreementId: testAgreementId,
          agreementVersionId: testVersionId,
          documentType: 'EXECUTED_PDF',
          status: 'READY',
          storageKey: mockKey,
          fileSizeBytes: 30,
          sha256: '9876543210abcdef9876543210abcdef9876543210abcdef9876543210abcdef',
          pageCount: 2,
          requestedBy: creatorId,
          templateVersion: 'v1',
        },
      });

      const res = await request(app)
        .post('/api/v1/signing/download')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: party1Token });

      expect(res.status).toBe(200);
      expect(res.body.data.downloadUrl).toContain('http');
      expect(res.body.data.filename).toContain('executed.pdf');

      await storageService.deleteObject(mockKey).catch(() => {});
    });
  });
});
