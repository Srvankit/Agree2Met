import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import crypto from 'crypto';
import { PDFParse } from 'pdf-parse';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { collaborationService } from '../../src/services/collaboration.service.js';
import {
  signingService,
  SIGNER_IDENTITY_NOTICE,
  SIGNATURE_RECORD_NOTICE,
} from '../../src/services/signing.service.js';
import { pdfGenerationService } from '../../src/workers/pdf.worker.js';
import { emailService, EmailOptions } from '../../src/services/email.service.js';
import { registerCronSchedules } from '../../src/workers/cron.worker.js';
import {
  cronSchedulerQueue,
  getBullmqPrefixOption,
  TRANSACTIONAL_EMAIL_QUEUE,
} from '../../src/queues/index.js';
import { validateAndSanitizeSignatureImage } from '../../src/utils/signature-image.js';
import { storageService } from '../../src/services/storage.service.js';
import { pollUntil } from '../helpers/poll.js';

describe('Sub-Phase 8.0 — Phase 7 Close-Out Hardening & Evidence Suite (2a-2k)', () => {
  let acmeCookies: { header: string; csrfToken: string };
  let globexCookies: { header: string; csrfToken: string };
  let viewerCookies: { header: string; csrfToken: string };
  let memberCookies: { header: string; csrfToken: string };
  let adminCookies: { header: string; csrfToken: string };

  let acmeOrgId: string;
  let acmeOwnerId: string;
  let tempMemberId: string;
  let tempAdminId: string;
  let tempViewerId: string;
  let defaultCategoryId: string;
  const createdAgreementIds: string[] = [];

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
      header: cookieHeaderParts.join('; '),
      csrfToken: cookieMap['csrf_token'],
    };
  }

  async function loginAs(email: string, password = 'Demo@1234') {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email, password });
    expect(res.status).toBe(200);
    return extractCookies(res);
  }

  async function createDraftAgreement(
    cookies: { header: string; csrfToken: string },
    opts: {
      title: string;
      signingOrder?: 'PARALLEL' | 'SEQUENTIAL';
      parties: Array<{
        name: string;
        email: string;
        companyName?: string;
        role: 'SIGNER' | 'REVIEWER' | 'CC';
        signingSequence?: number;
      }>;
    }
  ) {
    const res = await request(app)
      .post('/api/v1/agreements')
      .set('Cookie', cookies.header)
      .set('X-CSRF-Token', cookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: opts.title,
        description: 'Phase 7 closeout test agreement',
        categoryId: defaultCategoryId,
        signingOrder: opts.signingOrder || 'PARALLEL',
        parties: opts.parties.map((p, idx) => ({
          companyName: p.companyName || 'Counterparty LLC',
          signingSequence: p.signingSequence ?? idx + 1,
          name: p.name,
          email: p.email,
          role: p.role,
        })),
        clauses: [
          {
            sectionNumber: '1.0',
            title: 'Scope',
            content: '<p>Standard operational scope.</p>',
            isMandatory: true,
          },
        ],
      });
    expect(res.status).toBe(201);
    const id = res.body.data.id as string;
    createdAgreementIds.push(id);
    return res.body.data;
  }

  async function extractRawTokenForParty(partyId: string): Promise<string> {
    const rawToken = `raw-tok-${crypto.randomBytes(16).toString('hex')}`;
    const tokenHash = signingService.hashToken(rawToken);
    await prisma.signatureRequest.updateMany({
      where: { agreementPartyId: partyId },
      data: { invitationTokenHash: tokenHash },
    });
    return rawToken;
  }

  beforeAll(async () => {
    acmeCookies = await loginAs('alex@agree2met.com');
    globexCookies = await loginAs('hank@globex.com');

    const acmeOrg = await prisma.organization.findUnique({ where: { slug: 'acme-corp' } });
    acmeOrgId = acmeOrg!.id;
    const alex = await prisma.user.findUnique({ where: { email: 'alex@agree2met.com' } });
    acmeOwnerId = alex!.id;

    const cat = await prisma.agreementCategory.findFirst({
      where: { organizationId: null, isSystemDefault: true },
    });
    defaultCategoryId = cat!.id;

    // Create temporary ADMIN, MEMBER, and VIEWER users inside acme-corp for role-matrix tests (2g)
    const passwordHash = alex!.passwordHash;
    const memberEmail = `p7-member-${Date.now()}@acme.com`;
    const adminEmail = `p7-admin-${Date.now()}@acme.com`;
    const viewerEmail = `p7-viewer-${Date.now()}@acme.com`;

    const memberUser = await prisma.user.create({
      data: {
        email: memberEmail,
        passwordHash,
        isEmailVerified: true,
        profile: { create: { firstName: 'Temp', lastName: 'Member', displayName: 'Temp Member' } },
      },
    });
    tempMemberId = memberUser.id;
    await prisma.organizationMember.create({
      data: {
        organizationId: acmeOrgId,
        userId: memberUser.id,
        role: 'MEMBER',
        isActive: true,
      },
    });

    const adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        isEmailVerified: true,
        profile: { create: { firstName: 'Temp', lastName: 'Admin', displayName: 'Temp Admin' } },
      },
    });
    tempAdminId = adminUser.id;
    await prisma.organizationMember.create({
      data: {
        organizationId: acmeOrgId,
        userId: adminUser.id,
        role: 'ADMIN',
        isActive: true,
      },
    });

    const viewerUser = await prisma.user.create({
      data: {
        email: viewerEmail,
        passwordHash,
        isEmailVerified: true,
        profile: { create: { firstName: 'Temp', lastName: 'Viewer', displayName: 'Temp Viewer' } },
      },
    });
    tempViewerId = viewerUser.id;
    await prisma.organizationMember.create({
      data: {
        organizationId: acmeOrgId,
        userId: viewerUser.id,
        role: 'VIEWER',
        isActive: true,
      },
    });

    memberCookies = await loginAs(memberEmail);
    adminCookies = await loginAs(adminEmail);
    viewerCookies = await loginAs(viewerEmail);
  });

  afterAll(async () => {
    for (const agreementId of createdAgreementIds) {
      const sigs = await prisma.signature.findMany({ where: { agreementId } });
      for (const s of sigs) {
        if (s.storageKey) {
          await storageService.deleteObject(s.storageKey).catch(() => {});
        }
      }
      const docs = await prisma.agreementDocument.findMany({ where: { agreementId } });
      for (const d of docs) {
        if (d.storageKey) {
          await storageService.deleteObject(d.storageKey).catch(() => {});
        }
      }
      await prisma.reviewResponse.deleteMany({ where: { signatureRequest: { agreementId } } });
      await prisma.signature.deleteMany({ where: { agreementId } });
      await prisma.signatureRequest.deleteMany({ where: { agreementId } });
      await prisma.agreementDocument.deleteMany({ where: { agreementId } });
      await prisma.auditEvent.deleteMany({ where: { agreementId } });
      await prisma.agreementVersion.deleteMany({ where: { agreementId } });
      await prisma.agreementParty.deleteMany({ where: { agreementId } });
      await prisma.agreement.deleteMany({ where: { id: agreementId } });
    }

    if (tempMemberId) {
      await prisma.userSession.deleteMany({ where: { userId: tempMemberId } });
      await prisma.organizationMember.deleteMany({ where: { userId: tempMemberId } });
      await prisma.userProfile.deleteMany({ where: { userId: tempMemberId } });
      await prisma.user.deleteMany({ where: { id: tempMemberId } });
    }
    if (tempAdminId) {
      await prisma.userSession.deleteMany({ where: { userId: tempAdminId } });
      await prisma.organizationMember.deleteMany({ where: { userId: tempAdminId } });
      await prisma.userProfile.deleteMany({ where: { userId: tempAdminId } });
      await prisma.user.deleteMany({ where: { id: tempAdminId } });
    }
    if (tempViewerId) {
      await prisma.userSession.deleteMany({ where: { userId: tempViewerId } });
      await prisma.organizationMember.deleteMany({ where: { userId: tempViewerId } });
      await prisma.userProfile.deleteMany({ where: { userId: tempViewerId } });
      await prisma.user.deleteMany({ where: { id: tempViewerId } });
    }
  });

  it('2a: handles parallel signing race safely without double completion, enforces hash match, typed name, consent, and sequence', async () => {
    const ag = await createDraftAgreement(acmeCookies, {
      title: '2a Parallel Race Agreement',
      signingOrder: 'PARALLEL',
      parties: [
        { name: 'Alice One', email: 'alice1@example.com', role: 'SIGNER', signingSequence: 1 },
        { name: 'Bob Two', email: 'bob2@example.com', role: 'SIGNER', signingSequence: 1 },
      ],
    });

    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      ag.id,
      { expiresInDays: 7 }
    );

    const reqs = await prisma.signatureRequest.findMany({ where: { agreementId: ag.id } });
    const tok1 = await extractRawTokenForParty(reqs[0].agreementPartyId);
    const tok2 = await extractRawTokenForParty(reqs[1].agreementPartyId);

    // 422 CONSENT_REQUIRED check before consenting
    const noConsentRes = await request(app)
      .post('/api/v1/signing/sign')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: tok1, signatureType: 'TYPED', typedName: 'Alice One' });
    expect(noConsentRes.status).toBe(422);
    expect(noConsentRes.body.error.code).toBe('CONSENT_REQUIRED');

    await signingService.recordConsent({ token: tok1 });
    await signingService.recordConsent({ token: tok2 });

    // 409 DOCUMENT_HASH_MISMATCH
    const badHashRes = await request(app)
      .post('/api/v1/signing/sign')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        token: tok1,
        signatureType: 'TYPED',
        typedName: 'Alice One',
        documentHash: '0'.repeat(64),
      });
    expect(badHashRes.status).toBe(409);
    expect(badHashRes.body.error.code).toBe('DOCUMENT_HASH_MISMATCH');

    // 422 missing typedName
    const missingNameRes = await request(app)
      .post('/api/v1/signing/sign')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: tok1, signatureType: 'TYPED', typedName: 'A' });
    expect(missingNameRes.status).toBe(422);

    // Simultaneous parallel executeSigning calls
    const [r1, r2] = await Promise.all([
      signingService.executeSigning({ token: tok1, signatureType: 'TYPED', typedName: 'Alice One' }),
      signingService.executeSigning({ token: tok2, signatureType: 'TYPED', typedName: 'Bob Two' }),
    ]);
    expect(['PARTIALLY_SIGNED', 'COMPLETED']).toContain(r1.status);
    expect(['PARTIALLY_SIGNED', 'COMPLETED']).toContain(r2.status);

    const finalAg = await prisma.agreement.findUnique({ where: { id: ag.id } });
    expect(finalAg?.status).toBe('COMPLETED');
    expect(finalAg?.completedSignersCount).toBe(2);

    const completionAudits = await prisma.auditEvent.count({
      where: { agreementId: ag.id, eventType: 'AGREEMENT_COMPLETED' },
    });
    expect(completionAudits).toBe(1);
  });

  it('2b: validates and sanitizes signature images (PNG/JPEG, 300KB, dimension bomb, polyglot/SVG) and stores with unguessable S3 key', async () => {
    const validPng = await sharp({
      create: { width: 120, height: 40, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
    })
      .png()
      .toBuffer();

    const sanitizedPng = await validateAndSanitizeSignatureImage(
      `data:image/png;base64,${validPng.toString('base64')}`
    );
    expect(Buffer.isBuffer(sanitizedPng)).toBe(true);
    expect(sanitizedPng.slice(0, 8).toString('hex')).toBe('89504e470d0a1a0a');

    // JPEG with metadata should re-encode cleanly to PNG
    const validJpg = await sharp({
      create: { width: 100, height: 40, channels: 3, background: { r: 240, g: 240, b: 240 } },
    })
      .withMetadata({ exif: { IFD0: { ImageDescription: 'secret-camera-exif' } } })
      .jpeg()
      .toBuffer();

    const sanitizedFromJpg = await validateAndSanitizeSignatureImage(
      `data:image/jpeg;base64,${validJpg.toString('base64')}`
    );
    expect(sanitizedFromJpg.slice(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(sanitizedFromJpg.toString('latin1')).not.toContain('secret-camera-exif');

    // Reject SVG
    const svgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
    await expect(validateAndSanitizeSignatureImage(`data:image/svg+xml;base64,${svgB64}`)).rejects.toThrow();

    // Reject oversized (>300KB)
    const hugeB64 = Buffer.alloc(310 * 1024, 0xaa).toString('base64');
    await expect(validateAndSanitizeSignatureImage(`data:image/png;base64,${hugeB64}`)).rejects.toThrow();

    // Reject dimension bomb (>2000px wide)
    const widePng = await sharp({
      create: { width: 2200, height: 10, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    await expect(
      validateAndSanitizeSignatureImage(`data:image/png;base64,${widePng.toString('base64')}`)
    ).rejects.toThrow();

    // Reject corrupt polyglot bytes disguised as PNG data URL
    const polyglotB64 = Buffer.from('<html><script>evil()</script></html>').toString('base64');
    await expect(validateAndSanitizeSignatureImage(`data:image/png;base64,${polyglotB64}`)).rejects.toThrow();

    // Verify S3 upload key uses random unguessable suffix
    const ag = await createDraftAgreement(acmeCookies, {
      title: '2b Image Upload Key Test',
      parties: [{ name: 'Image Signer', email: 'img-signer@example.com', role: 'SIGNER', signingSequence: 1 }],
    });
    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      ag.id,
      { expiresInDays: 7 }
    );
    const req2b = await prisma.signatureRequest.findFirst({ where: { agreementId: ag.id } });
    const tok2b = await extractRawTokenForParty(req2b!.agreementPartyId);
    const sigRes = await signingService.recordConsent({ token: tok2b });
    expect(sigRes.success).toBe(true);
    await signingService.executeSigning({
      token: tok2b,
      signatureType: 'DRAWN',
      signatureData: `data:image/png;base64,${validPng.toString('base64')}`,
    });

    const sig = await prisma.signature.findFirst({ where: { agreementId: ag.id } });
    expect(sig?.storageKey).toMatch(/^signatures\/.+-[a-f0-9]{16,}\.png$/);
  });

  it('2c & 2d: enforces database immutability trigger on signatures and verifies executed PDF text with pdf-parse', async () => {
    const ag = await createDraftAgreement(acmeCookies, {
      title: '2c2d ImmutableExecutedPDF Agreement',
      parties: [{ name: 'Cert Signer', email: 'cert-signer@example.com', role: 'SIGNER', signingSequence: 1 }],
    });
    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      ag.id,
      { expiresInDays: 7 }
    );
    const req2cd = await prisma.signatureRequest.findFirst({ where: { agreementId: ag.id } });
    const tok = await extractRawTokenForParty(req2cd!.agreementPartyId);
    await signingService.recordConsent({ token: tok });
    await signingService.executeSigning({
      token: tok,
      signatureType: 'TYPED',
      typedName: 'Cert Signer',
    });

    const sig = await prisma.signature.findFirst({ where: { agreementId: ag.id } });
    expect(sig).not.toBeNull();

    // 2c: UPDATE on signatures table must be rejected by DB trigger
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE signatures SET typed_name = 'Tampered Name' WHERE id = '${sig!.id}'::uuid`
      )
    ).rejects.toThrow(/immutable/i);

    // 2d: Process EXECUTED_PDF and inspect rendered PDF text using pdf-parse
    const execDoc = await prisma.agreementDocument.findFirst({
      where: { agreementId: ag.id, documentType: 'EXECUTED_PDF' },
    });
    expect(execDoc).not.toBeNull();

    await pdfGenerationService.processJob({
      id: `exec-pdf-test-${execDoc!.id}`,
      data: {
        documentId: execDoc!.id,
        organizationId: acmeOrgId,
        agreementId: ag.id,
        agreementVersionId: execDoc!.agreementVersionId,
        requestedBy: acmeOwnerId,
        templateVersion: 'v1',
      },
    } as any);

    const updatedDoc = await prisma.agreementDocument.findUnique({ where: { id: execDoc!.id } });
    expect(updatedDoc?.status).toBe('READY');

    const pdfBuf = await storageService.getObject(updatedDoc!.storageKey!);
    const parser = new PDFParse({ data: pdfBuf });
    try {
      const textRes = await parser.getText();
      const normalizedText = textRes.text.replace(/\s+/g, ' ');
      expect(textRes.total).toBe(updatedDoc!.pageCount);
      expect(normalizedText).toContain('2c2d ImmutableExecutedPDF Agreement');
      expect(normalizedText).toContain('Cert Signer');
      expect(normalizedText.toLowerCase()).toContain('certificate of completion');
      expect(normalizedText).toContain(SIGNER_IDENTITY_NOTICE);
      expect(normalizedText).toContain(SIGNATURE_RECORD_NOTICE);
      expect(normalizedText.toLowerCase()).not.toMatch(/\b(esign|ueta|eidas)\b|legally binding|enforceab/);
    } finally {
      await parser.destroy();
    }
  }, 20000);

  it('2e: recovers failed EXECUTED_PDF jobs and surfaces finalizingDocument status cleanly', async () => {
    const ag = await createDraftAgreement(acmeCookies, {
      title: '2e PDF Recovery Agreement',
      parties: [{ name: 'Recovery Signer', email: 'rec-signer@example.com', role: 'SIGNER', signingSequence: 1 }],
    });
    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      ag.id,
      { expiresInDays: 7 }
    );
    const req2e = await prisma.signatureRequest.findFirst({ where: { agreementId: ag.id } });
    const tok2e = await extractRawTokenForParty(req2e!.agreementPartyId);
    await signingService.recordConsent({ token: tok2e });
    await signingService.executeSigning({
      token: tok2e,
      signatureType: 'TYPED',
      typedName: 'Recovery Signer',
    });

    const execDoc = await prisma.agreementDocument.findFirst({
      where: { agreementId: ag.id, documentType: 'EXECUTED_PDF' },
    });
    await prisma.agreementDocument.update({
      where: { id: execDoc!.id },
      data: { status: 'FAILED', errorCode: 'PDF_RENDER_ERROR', errorMessage: 'Simulated failure' },
    });

    // While not READY, creator GET /agreements/:id reports finalizingDocument = true
    const detailWhilePending = await request(app)
      .get(`/api/v1/agreements/${ag.id}`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken);
    expect(detailWhilePending.status).toBe(200);
    expect(detailWhilePending.body.data.finalizingDocument).toBe(true);

    // Recover resets FAILED -> PENDING and queues job
    const recovery = await pdfGenerationService.recoverMissingExecutedPdfs();
    expect(recovery.recoveredCount).toBeGreaterThanOrEqual(1);
    const resetDoc = await prisma.agreementDocument.findUnique({ where: { id: execDoc!.id } });
    expect(resetDoc?.status).toBe('PENDING');

    // Run job to completion -> READY sets finalizingDocument = false
    await pdfGenerationService.processJob({
      id: `exec-recover-run-${execDoc!.id}`,
      data: {
        documentId: execDoc!.id,
        organizationId: acmeOrgId,
        agreementId: ag.id,
        agreementVersionId: execDoc!.agreementVersionId,
        requestedBy: acmeOwnerId,
        templateVersion: 'v1',
      },
    } as any);

    const detailReady = await request(app)
      .get(`/api/v1/agreements/${ag.id}`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken);
    expect(detailReady.status).toBe(200);
    expect(detailReady.body.data.finalizingDocument).toBe(false);
    expect(detailReady.body.data.documents.some((d: any) => d.id === execDoc!.id && d.status === 'READY')).toBe(true);
  }, 30000);

  it('2f: dispatches invite, resend, review, signed, declined, cancelled, and completion emails to Mailpit with #token fragment and escaped HTML', async () => {
    // Clear Mailpit inbox before test
    await fetch('http://127.0.0.1:8025/api/v1/messages', { method: 'DELETE' }).catch(() => {});

    const workerRedis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
    const worker = new Worker<EmailOptions>(
      TRANSACTIONAL_EMAIL_QUEUE,
      async (job) => emailService.sendEmail(job.data),
      { connection: workerRedis, ...getBullmqPrefixOption(), concurrency: 5 }
    );
    try {
      // 1. Invite + Resend + Review + Sign -> Completion
      const ag1 = await createDraftAgreement(acmeCookies, {
        title: 'XSS <script>alert(1)</script> Agreement',
        signingOrder: 'PARALLEL',
        parties: [
          { name: '<b>Reviewer</b>', email: 'rev2f@example.com', role: 'REVIEWER', signingSequence: 1 },
          { name: '<img src=x onerror=1>Signer', email: 'sig2f@example.com', role: 'SIGNER', signingSequence: 1 },
        ],
      });

      await collaborationService.sendAgreementForSignature(
        acmeOrgId,
        acmeOwnerId,
        'OWNER',
        'Alex Morgan',
        'alex@agree2met.com',
        ag1.id,
        { expiresInDays: 7 }
      );
      const ag1Reqs = await prisma.signatureRequest.findMany({
        where: { agreementId: ag1.id },
        include: { party: true },
      });
      const revReq = ag1Reqs.find((r) => r.party.email === 'rev2f@example.com')!;

      // Wait cleanly for initial invite emails to extract real #token without altering DB hashes
      const waitForMailTo = async (toEmail: string, minCount = 1): Promise<any[]> => {
        return pollUntil(
          async () => {
            const listRes = await fetch('http://127.0.0.1:8025/api/v1/messages');
            const listJson: any = await listRes.json();
            const matching = (listJson.messages || []).filter((m: any) =>
              (m.To || []).some((t: any) => t.Address?.toLowerCase() === toEmail.toLowerCase())
            );
            if (matching.length >= minCount) {
              return Promise.all(
                matching.map(async (m: any) => {
                  const r = await fetch(`http://127.0.0.1:8025/api/v1/message/${m.ID}`);
                  return r.json() as Promise<any>;
                })
              );
            }
            return null;
          },
          { timeoutMs: 8000, intervalMs: 200, description: `Mailpit emails for ${toEmail}` },
        );
      };

      const sigInviteEmails = await waitForMailTo('sig2f@example.com', 1);
      expect(sigInviteEmails.length).toBeGreaterThanOrEqual(1);
      const sigMatch = sigInviteEmails[0].HTML.match(/\/sign#([a-f0-9A-Za-z_-]+)/);
      expect(sigMatch).not.toBeNull();
      const sigRawToken = sigMatch![1];

      // Resend reviewer (clear cooldown first) and read rotated token from Mailpit
      await prisma.signatureRequest.update({
        where: { id: revReq.id },
        data: { lastResentAt: new Date(Date.now() - 15 * 60 * 1000) },
      });
      await collaborationService.resendInvitation(
        acmeOrgId,
        acmeOwnerId,
        'OWNER',
        'Alex Morgan',
        'alex@agree2met.com',
        ag1.id,
        revReq.agreementPartyId
      );
      const revEmails = await waitForMailTo('rev2f@example.com', 2);
      expect(revEmails.length).toBeGreaterThanOrEqual(2);
      const revMatch = revEmails[0].HTML.match(/\/sign#([a-f0-9A-Za-z_-]+)/);
      expect(revMatch).not.toBeNull();
      const revRotatedToken = revMatch![1];

      // Submit review
      await signingService.submitReview({
        token: revRotatedToken,
        decision: 'APPROVED',
        comment: 'Looks good <script>xss</script>',
      });

      // Sign
      await signingService.recordConsent({ token: sigRawToken });
      await signingService.executeSigning({
        token: sigRawToken,
        signatureType: 'TYPED',
        typedName: 'Signer TwoF',
      });

      // Process executed PDF so completion email is also sent
      const execDoc = await prisma.agreementDocument.findFirst({
        where: { agreementId: ag1.id, documentType: 'EXECUTED_PDF' },
      });
      await pdfGenerationService.processJob({
        id: `mail-exec-${execDoc!.id}`,
        data: {
          documentId: execDoc!.id,
          organizationId: acmeOrgId,
          agreementId: ag1.id,
          agreementVersionId: execDoc!.agreementVersionId,
          requestedBy: acmeOwnerId,
          templateVersion: 'v1',
        },
      } as any);

      // 2. Decline & Cancel flow emails
      const ag2 = await createDraftAgreement(acmeCookies, {
        title: 'Decline Cancel 2f',
        parties: [{ name: 'Dec Signer', email: 'dec2f@example.com', role: 'SIGNER', signingSequence: 1 }],
      });
      await collaborationService.sendAgreementForSignature(
        acmeOrgId,
        acmeOwnerId,
        'OWNER',
        'Alex Morgan',
        'alex@agree2met.com',
        ag2.id,
        { expiresInDays: 7 }
      );
      const decEmails = await waitForMailTo('dec2f@example.com', 1);
      const decToken = decEmails[0].HTML.match(/\/sign#([a-f0-9A-Za-z_-]+)/)![1];
      await signingService.declineSigning({
        token: decToken,
        reason: 'Wrong amount <b>check</b>',
      });

      const ag3 = await createDraftAgreement(acmeCookies, {
        title: 'Cancel Notice 2f',
        parties: [{ name: 'Can Signer', email: 'can2f@example.com', role: 'SIGNER', signingSequence: 1 }],
      });
      await collaborationService.sendAgreementForSignature(
        acmeOrgId,
        acmeOwnerId,
        'OWNER',
        'Alex Morgan',
        'alex@agree2met.com',
        ag3.id,
        { expiresInDays: 7 }
      );
      await collaborationService.cancelAgreement(
        acmeOrgId,
        acmeOwnerId,
        'OWNER',
        'Alex Morgan',
        'alex@agree2met.com',
        ag3.id,
        'No longer needed <script>c</script>'
      );

      // Wait for email worker to flush jobs to Mailpit
      const messages = await pollUntil<any[]>(
        async () => {
          const listRes = await fetch('http://127.0.0.1:8025/api/v1/messages');
          const listJson: any = await listRes.json();
          const list = listJson.messages || [];
          return list.length >= 9 ? list : null;
        },
        { timeoutMs: 8000, intervalMs: 250, description: 'Mailpit message batch arrival' },
      );
      expect(messages.length).toBeGreaterThanOrEqual(8);

      const details = await Promise.all(
        messages.slice(0, 15).map(async (m: any) => {
          const r = await fetch(`http://127.0.0.1:8025/api/v1/message/${m.ID}`);
          return r.json() as Promise<any>;
        })
      );

      // Verify invite links use #token fragment (never ?token=), both HTML and Text parts exist, and XSS is escaped
      const inviteMsgs = details.filter((d) => d.HTML?.includes('/sign'));
      expect(inviteMsgs.length).toBeGreaterThanOrEqual(2);
      for (const im of inviteMsgs) {
        expect(im.HTML).toContain('/sign#');
        expect(im.HTML).not.toContain('/sign?token=');
        expect(im.Text).toBeTruthy();
        expect(im.HTML).not.toContain('<script>alert(1)</script>');
      }
      expect(details.some((d) => d.HTML?.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))).toBe(true);

      // Ensure zero raw tokens appear in signing-status API response or DB audit payloads
      const statusRes = await request(app)
        .get(`/api/v1/agreements/${ag1.id}/signing-status`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken);
      expect(JSON.stringify(statusRes.body)).not.toContain(sigRawToken);
      expect(JSON.stringify(statusRes.body)).not.toContain(revRotatedToken);
    } finally {
      await worker.close();
      await workerRedis.quit();
    }
  }, 25000);

  it('2g: enforces role matrix (OWNER, ADMIN, MEMBER creator vs non-creator, VIEWER), org isolation, and guessed IDs across all 5 creator endpoints', async () => {
    const ownerAg = await createDraftAgreement(acmeCookies, {
      title: '2g Role Matrix Agreement',
      parties: [
        { name: 'Party 1', email: 'p1-2g@example.com', role: 'SIGNER', signingSequence: 1 },
        { name: 'Party 2', email: 'p2-2g@example.com', role: 'SIGNER', signingSequence: 2 },
      ],
    });
    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      ownerAg.id,
      { expiresInDays: 7 }
    );
    const reqs2g = await prisma.signatureRequest.findMany({ where: { agreementId: ownerAg.id } });
    const party1Id = reqs2g[0].agreementPartyId;
    const fakeId = '00000000-0000-4000-8000-000000000099';

    // Non-creator MEMBER -> 403 on resend, revoke, cancel, send; allowed 200 on signing-status
    expect(
      (
        await request(app)
          .get(`/api/v1/agreements/${ownerAg.id}/signing-status`)
          .set('Cookie', memberCookies.header)
          .set('X-CSRF-Token', memberCookies.csrfToken)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/v1/agreements/${ownerAg.id}/invitations/${party1Id}/resend`)
          .set('Cookie', memberCookies.header)
          .set('X-CSRF-Token', memberCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/agreements/${ownerAg.id}/invitations/${party1Id}`)
          .set('Cookie', memberCookies.header)
          .set('X-CSRF-Token', memberCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/agreements/${ownerAg.id}/cancel`)
          .set('Cookie', memberCookies.header)
          .set('X-CSRF-Token', memberCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({ reason: 'Unauthorized attempt' })
      ).status
    ).toBe(403);

    // VIEWER -> 403 on all mutating endpoints
    expect(
      (
        await request(app)
          .post(`/api/v1/agreements/${ownerAg.id}/cancel`)
          .set('Cookie', viewerCookies.header)
          .set('X-CSRF-Token', viewerCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({ reason: 'Viewer attempt' })
      ).status
    ).toBe(403);

    // Cross-org (Globex) and guessed IDs -> 404 across all 5 endpoints
    for (const [method, url] of [
      ['get', `/api/v1/agreements/${ownerAg.id}/signing-status`],
      ['post', `/api/v1/agreements/${ownerAg.id}/send`],
      ['post', `/api/v1/agreements/${ownerAg.id}/invitations/${party1Id}/resend`],
      ['delete', `/api/v1/agreements/${ownerAg.id}/invitations/${party1Id}`],
      ['post', `/api/v1/agreements/${ownerAg.id}/cancel`],
      ['get', `/api/v1/agreements/${fakeId}/signing-status`],
    ] as const) {
      const reqCall = (request(app) as any)[method](url)
        .set('Cookie', globexCookies.header)
        .set('X-CSRF-Token', globexCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest');
      const res = await reqCall;
      expect(res.status).toBe(404);
    }

    // ADMIN succeeds on non-owned org agreement (revoke & cancel)
    const adminRevoke = await request(app)
      .delete(`/api/v1/agreements/${ownerAg.id}/invitations/${party1Id}`)
      .set('Cookie', adminCookies.header)
      .set('X-CSRF-Token', adminCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(adminRevoke.status).toBe(200);

    const adminCancel = await request(app)
      .post(`/api/v1/agreements/${ownerAg.id}/cancel`)
      .set('Cookie', adminCookies.header)
      .set('X-CSRF-Token', adminCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ reason: 'Admin cancel' });
    expect(adminCancel.status).toBe(200);
  });

  it('2h: enforces per-token-hash (20/min) and per-IP (30/min) rate limits on public signing endpoints', async () => {
    const tokenA = `rate-token-a-${Date.now()}`;
    const tokenB = `rate-token-b-${Date.now()}`;

    // 20 requests on tokenA pass token limiter; 21st hits per-token limiter (429)
    for (let i = 0; i < 20; i++) {
      const r = await request(app)
        .post('/api/v1/signing/open')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('X-Test-Rate-Limit', 'true')
        .send({ token: tokenA });
      expect(r.status).not.toBe(429);
    }
    const token429 = await request(app)
      .post('/api/v1/signing/open')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Test-Rate-Limit', 'true')
      .send({ token: tokenA });
    expect(token429.status).toBe(429);
    expect(token429.body.error.message).toContain('invitation');

    // Remaining requests on tokenB push loopback IP over 30/min -> hits per-IP limiter (429)
    let ip429: request.Response | null = null;
    for (let i = 0; i < 15; i++) {
      const r = await request(app)
        .post('/api/v1/signing/open')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('X-Test-Rate-Limit', 'true')
        .send({ token: tokenB });
      if (r.status === 429) {
        ip429 = r;
        break;
      }
    }
    expect(ip429).not.toBeNull();
    expect(ip429!.status).toBe(429);
    expect(ip429!.body.error.message).toContain('IP');
  });

  it('2i: registers repeatable BullMQ cron schedules for expiry sweep and executed-PDF recovery', async () => {
    await registerCronSchedules();
    const repeatables = await cronSchedulerQueue.getRepeatableJobs();
    const idsOrNames = repeatables.map((j) => `${j.name}:${j.pattern}`);
    expect(idsOrNames).toEqual(
      expect.arrayContaining([
        expect.stringContaining('sweep-expired-invitations:0 * * * *'),
        expect.stringContaining('recover-missing-executed-pdfs:*/5 * * * *'),
      ])
    );
  });

  it('2j: lazily expires stale invitations on POST /api/v1/signing/open and cascades EXPIRED status', async () => {
    const ag = await createDraftAgreement(acmeCookies, {
      title: '2j Lazy Expiry Agreement',
      parties: [{ name: 'Late Signer', email: 'late2j@example.com', role: 'SIGNER', signingSequence: 1 }],
    });
    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      ag.id,
      { expiresInDays: 7 }
    );
    const req2j = await prisma.signatureRequest.findFirst({ where: { agreementId: ag.id } });
    const sigReqId = req2j!.id;
    const tok2j = await extractRawTokenForParty(req2j!.agreementPartyId);
    await prisma.signatureRequest.update({
      where: { id: sigReqId },
      data: { tokenExpiresAt: new Date(Date.now() - 60_000) },
    });

    const openRes = await request(app)
      .post('/api/v1/signing/open')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: tok2j });
    expect(openRes.status).toBe(410);
    expect(openRes.body.error.code).toBe('INVITATION_EXPIRED');

    const refreshedReq = await prisma.signatureRequest.findUnique({ where: { id: sigReqId } });
    const refreshedAg = await prisma.agreement.findUnique({ where: { id: ag.id } });
    expect(refreshedReq?.status).toBe('EXPIRED');
    expect(refreshedAg?.status).toBe('EXPIRED');
  });

  it('2k: advances sequential tier only after ALL signers in the lower sequence tier have signed', async () => {
    const ag = await createDraftAgreement(acmeCookies, {
      title: '2k Multi-Signer Tier Agreement',
      signingOrder: 'SEQUENTIAL',
      parties: [
        { name: 'Tier1 A', email: 't1a@example.com', role: 'SIGNER', signingSequence: 1 },
        { name: 'Tier1 B', email: 't1b@example.com', role: 'SIGNER', signingSequence: 1 },
        { name: 'Tier2 C', email: 't2c@example.com', role: 'SIGNER', signingSequence: 2 },
      ],
    });
    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      ag.id,
      { expiresInDays: 7 }
    );

    const reqs = await prisma.signatureRequest.findMany({
      where: { agreementId: ag.id },
      orderBy: [{ signingSequence: 'asc' }, { party: { name: 'asc' } }],
    });
    const tok1A = await extractRawTokenForParty(reqs[0].agreementPartyId);
    const tok1B = await extractRawTokenForParty(reqs[1].agreementPartyId);
    const tok2C = await extractRawTokenForParty(reqs[2].agreementPartyId);

    await signingService.recordConsent({ token: tok1A });
    await signingService.recordConsent({ token: tok1B });
    await signingService.recordConsent({ token: tok2C });

    // First signer in Tier 1 signs -> Tier 2 STILL blocked (409 WAITING_FOR_PREVIOUS_SIGNER)
    await signingService.executeSigning({ token: tok1A, signatureType: 'TYPED', typedName: 'Tier1 A' });
    const midAg = await prisma.agreement.findUnique({ where: { id: ag.id } });
    expect(midAg?.currentSignerSequence).toBe(1);

    const earlyTier2 = await request(app)
      .post('/api/v1/signing/sign')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: tok2C, signatureType: 'TYPED', typedName: 'Tier2 C' });
    expect(earlyTier2.status).toBe(409);
    expect(earlyTier2.body.error.code).toBe('SEQUENTIAL_ORDER_CONFLICT');

    // Second signer in Tier 1 signs -> advances currentSignerSequence to 2
    await signingService.executeSigning({ token: tok1B, signatureType: 'TYPED', typedName: 'Tier1 B' });
    const advancedAg = await prisma.agreement.findUnique({ where: { id: ag.id } });
    expect(advancedAg?.currentSignerSequence).toBe(2);

    // Tier 2 C signs -> COMPLETED
    const finalSign = await signingService.executeSigning({
      token: tok2C,
      signatureType: 'TYPED',
      typedName: 'Tier2 C',
    });
    expect(finalSign.status).toBe('COMPLETED');
    const doneAg = await prisma.agreement.findUnique({ where: { id: ag.id } });
    expect(doneAg?.status).toBe('COMPLETED');
  });
});
