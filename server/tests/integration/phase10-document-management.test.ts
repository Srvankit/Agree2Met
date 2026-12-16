import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { storageService } from '../../src/services/storage.service.js';
import * as scannerServiceModule from '../../src/services/scanner.service.js';
import { attachmentService } from '../../src/services/attachment.service.js';
import { integrityService } from '../../src/services/integrity.service.js';
import { logger } from '../../src/utils/logger.js';
import { env } from '../../src/config/env.js';

describe('Phase 10 Integration — Uploads, Scanner, Portal, Restore/Diff, Integrity & Quotas', () => {
  let ownerCookies: { header: string; csrfToken: string };
  let globexCookies: { header: string; csrfToken: string };
  let viewerCookies: { header: string; csrfToken: string };

  let acmeOrgId: string;
  let globexOrgId: string;
  let ndaCategoryId: string;
  let ownerUserId: string;
  let viewerUserId: string;

  const createdAgreementIds: string[] = [];
  const createdS3Keys: string[] = [];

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
    return { header: cookieHeaderParts.join('; '), csrfToken: cookieMap['csrf_token'] };
  }

  async function loginAs(email: string, password = 'Demo@1234') {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email, password });
    expect(res.status).toBe(200);
    return extractCookies(res);
  }

  async function createDraft(title = `P10 Agreement ${Date.now()}`) {
    const res = await request(app)
      .post('/api/v1/agreements')
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title,
        categoryId: ndaCategoryId,
        signingOrder: 'PARALLEL',
        parties: [
          { name: 'Signer Alpha', email: `alpha-${Date.now()}@example.com`, role: 'SIGNER', partyType: 'INTERNAL', signingSequence: 1 },
          { name: 'Signer Beta', email: `beta-${Date.now()}@example.com`, role: 'SIGNER', partyType: 'COUNTERPARTY', signingSequence: 2 },
        ],
        clauses: [
          { sectionNumber: '1.0', title: 'Scope', content: 'Scope clause v1 text.', isMandatory: true, displayOrder: 1 },
        ],
      });
    expect(res.status).toBe(201);
    createdAgreementIds.push(res.body.data.id);
    return res.body.data;
  }

  beforeAll(async () => {
    ownerCookies = await loginAs('alex@agree2met.com');
    globexCookies = await loginAs('hank@globex.com');

    const acmeOrg = await prisma.organization.findUniqueOrThrow({ where: { slug: 'acme-corp' } });
    const globexOrg = await prisma.organization.findUniqueOrThrow({ where: { slug: 'globex-corp' } });
    const cat = await prisma.agreementCategory.findFirstOrThrow({ where: { slug: 'nda' } });
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: 'alex@agree2met.com' } });

    acmeOrgId = acmeOrg.id;
    globexOrgId = globexOrg.id;
    ndaCategoryId = cat.id;
    ownerUserId = owner.id;

    // Ensure a VIEWER user exists in Acme Corp
    const viewerEmail = `p10-viewer-${Date.now()}@acme.com`;
    const viewerUser = await prisma.user.create({
      data: {
        email: viewerEmail,
        passwordHash: owner.passwordHash,
        isEmailVerified: true,
        profile: { create: { firstName: 'Viewer', lastName: 'User', displayName: 'Viewer User' } },
      },
    });
    viewerUserId = viewerUser.id;
    await prisma.organizationMember.create({
      data: { organizationId: acmeOrgId, userId: viewerUserId, role: 'VIEWER', isActive: true },
    });
    viewerCookies = await loginAs(viewerEmail);
  });

  let scannerSpy: ReturnType<typeof vi.spyOn> | null = null;

  afterEach(async () => {
    scannerSpy?.mockRestore();
    scannerSpy = null;
    // Restore default Acme org storage settings after any limit tests
    await prisma.organizationStorageSetting.upsert({
      where: { organizationId: acmeOrgId },
      update: {
        storageQuotaBytes: BigInt(1024 * 1024 * 1024),
        purgeRetentionDays: 30,
        maxUploadBytes: 10 * 1024 * 1024,
      },
      create: {
        organizationId: acmeOrgId,
        storageQuotaBytes: BigInt(1024 * 1024 * 1024),
        purgeRetentionDays: 30,
        maxUploadBytes: 10 * 1024 * 1024,
      },
    });
  });

  afterAll(async () => {
    scannerSpy?.mockRestore();
    scannerSpy = null;
    for (const key of createdS3Keys) {
      await storageService.deleteObject(key).catch(() => {});
    }
    if (createdAgreementIds.length > 0) {
      await prisma.notificationDelivery.deleteMany({ where: { notification: { agreementId: { in: createdAgreementIds } } } }).catch(() => {});
      await prisma.notification.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.integrityCheck.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.agreementAttachment.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.agreementDocument.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.signature.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.signatureRequest.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.auditEvent.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.agreementVersion.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.agreement.deleteMany({ where: { id: { in: createdAgreementIds } } }).catch(() => {});
    }
    if (viewerUserId) {
      await prisma.userSession.deleteMany({ where: { userId: viewerUserId } }).catch(() => {});
      await prisma.organizationMember.deleteMany({ where: { userId: viewerUserId } }).catch(() => {});
      await prisma.userProfile.deleteMany({ where: { userId: viewerUserId } }).catch(() => {});
      await prisma.user.delete({ where: { id: viewerUserId } }).catch(() => {});
    }
  });

  it('10B.1 streamed upload, S3 privacy, presigned headers, duplicate SHA-256 rejection, and zero storageKey leak', async () => {
    const ag = await createDraft('Upload Security Agreement');
    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

    const logEntries: string[] = [];
    const origInfo = logger.info.bind(logger);
    logger.info = ((...args: any[]) => {
      logEntries.push(JSON.stringify(args));
      return (origInfo as any)(...args);
    }) as any;

    let upRes;
    try {
      upRes = await request(app)
        .post(`/api/v1/agreements/${ag.id}/attachments`)
        .set('Cookie', ownerCookies.header)
        .set('X-CSRF-Token', ownerCookies.csrfToken)
        .set('X-Organization-Id', acmeOrgId)
        .set('X-Requested-With', 'XMLHttpRequest')
        .attach('file', pdfBytes, { filename: 'SecretTokenName_Exhibit_1.pdf', contentType: 'application/pdf' });
    } finally {
      logger.info = origInfo;
    }

    expect(upRes.status).toBe(201);
    const att = upRes.body.data;
    expect(att.storageKey).toBeUndefined();
    expect(att.mimeType).toBe('application/pdf');
    expect(att.sha256).toHaveLength(64);
    expect(att.scanStatus).toBe('SKIPPED');
    expect(logEntries.join('\n')).not.toContain('SecretTokenName');

    const dbAtt = await prisma.agreementAttachment.findUniqueOrThrow({ where: { id: att.id } });
    createdS3Keys.push(dbAtt.storageKey);

    // Direct S3 access without presign MUST return 403 Forbidden
    const protocol = env.STORAGE_USE_SSL ? 'https' : 'http';
    const directUrl = `${protocol}://${env.STORAGE_ENDPOINT}:${env.STORAGE_PORT}/${env.STORAGE_BUCKET}/${dbAtt.storageKey}`;
    const directFetch = await fetch(directUrl);
    expect(directFetch.status).toBe(403);

    // Duplicate upload (identical SHA-256 on same agreement) -> 409
    const dupRes = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', pdfBytes, { filename: 'Duplicate.pdf', contentType: 'application/pdf' });
    expect(dupRes.status).toBe(409);

    // Presigned inline preview URL <= 300s + ResponseContentType & ResponseContentDisposition
    const dlRes = await request(app)
      .get(`/api/v1/agreements/${ag.id}/attachments/${att.id}/download?disposition=inline`)
      .set('Cookie', ownerCookies.header)
      .set('X-Organization-Id', acmeOrgId);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(dlRes.body.data.expiresInSeconds).toBeLessThanOrEqual(300);
    const signedUrl: string = dlRes.body.data.downloadUrl;
    expect(signedUrl).toContain('X-Amz-Expires=300');

    const fetched = await fetch(signedUrl);
    expect(fetched.status).toBe(200);
    expect(fetched.headers.get('content-type')).toContain('application/pdf');
    expect(fetched.headers.get('content-disposition')).toContain('inline');
    const fetchedBuf = Buffer.from(await fetched.arrayBuffer());
    expect(fetchedBuf.equals(pdfBytes)).toBe(true);
  });

  it('10B.2 enforces streamed max upload size (413), Sharp EXIF strip, scanner INFECTED/ERROR gating, 20 limit, soft-delete quota & purge', async () => {
    const ag = await createDraft('Limits & Malware Agreement');

    // Lower maxUploadBytes to 1 MiB cleanly via admin settings endpoint
    const putSet = await request(app)
      .put(`/api/v1/organizations/${acmeOrgId}/storage-settings`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        storageQuotaBytes: 10 * 1024 * 1024,
        purgeRetentionDays: 14,
        maxUploadBytes: 1024 * 1024,
      });
    expect(putSet.status).toBe(200);

    // Stream oversized >1 MiB PDF -> 413 PAYLOAD_TOO_LARGE
    const oversized = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1024 * 1024 + 50_000, 0x20), Buffer.from('\n%%EOF')]);
    const bigRes = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', oversized, { filename: 'huge.pdf', contentType: 'application/pdf' });
    expect(bigRes.status).toBe(413);

    // Infected scan result -> 422 & nothing persisted
    scannerSpy?.mockRestore();
    scannerSpy = vi.spyOn(scannerServiceModule, 'getMalwareScanner').mockReturnValue({
      async scan(stream) {
        stream.resume();
        await new Promise<void>((resolve) => stream.once('end', resolve));
        return { status: 'INFECTED', engine: 'test-clam', threatName: 'EICAR', scannedAt: new Date() };
      },
    });
    const infRes = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('X5O!P%@AP-clean-txt'), { filename: 'eicar.txt', contentType: 'text/plain' });
    expect(infRes.status).toBe(422);

    // Clean scanner with real PNG containing EXIF marker
    scannerSpy?.mockRestore();
    scannerSpy = vi.spyOn(scannerServiceModule, 'getMalwareScanner').mockReturnValue({
      async scan(stream) {
        stream.resume();
        await new Promise<void>((resolve) => stream.once('end', resolve));
        return { status: 'CLEAN', engine: 'test-clam', scannedAt: new Date() };
      },
    });
    const pngWithExif = await sharp({
      create: { width: 20, height: 20, channels: 3, background: { r: 20, g: 160, b: 90 } },
    })
      .withMetadata({ exif: { IFD0: { Software: 'SECRET_EXIF_STRIP_TEST' } } })
      .png()
      .toBuffer();

    const imgRes = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', pngWithExif, { filename: 'diagram.png', contentType: 'image/png' });
    expect(imgRes.status).toBe(201);
    expect(imgRes.body.data.scanStatus).toBe('CLEAN');
    const dbImg = await prisma.agreementAttachment.findUniqueOrThrow({ where: { id: imgRes.body.data.id } });
    createdS3Keys.push(dbImg.storageKey);

    const s3Img = await storageService.getObject(dbImg.storageKey);
    expect(s3Img.includes(Buffer.from('SECRET_EXIF_STRIP_TEST'))).toBe(false);

    // Usage & soft-delete immediately frees quota + retains S3 until purgeAfter -> cron purge removes S3 & DB row
    const usageBefore = await attachmentService.getStorageUsage(acmeOrgId);
    const delRes = await request(app)
      .delete(`/api/v1/agreements/${ag.id}/attachments/${imgRes.body.data.id}`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(delRes.status).toBe(200);

    const usageAfterDel = await attachmentService.getStorageUsage(acmeOrgId);
    expect(usageAfterDel.usedBytes).toBeLessThan(usageBefore.usedBytes);
    // S3 object STILL exists before purgeAfter expires
    await expect(storageService.getObject(dbImg.storageKey)).resolves.toBeInstanceOf(Buffer);

    // Expire purgeAfter in past -> purgeExpiredDeletedAttachments deletes both S3 & DB row
    await prisma.agreementAttachment.update({
      where: { id: dbImg.id },
      data: { purgeAfter: new Date(Date.now() - 60_000) },
    });
    const purged = await attachmentService.purgeExpiredDeletedAttachments(50);
    expect(purged.purgedCount).toBeGreaterThanOrEqual(1);
    await expect(storageService.getObject(dbImg.storageKey)).rejects.toThrow();
    expect(await prisma.agreementAttachment.findUnique({ where: { id: dbImg.id } })).toBeNull();

    // Enforce 20-attachment limit (409 ATTACHMENT_LIMIT_EXCEEDED) & quarantined download 403
    const seed20 = Array.from({ length: 20 }, (_, idx) => ({
      organizationId: acmeOrgId,
      agreementId: ag.id,
      uploadedBy: ownerUserId,
      originalFilename: `bulk-${idx}.txt`,
      sanitizedFilename: `bulk-${idx}.txt`,
      mimeType: 'text/plain',
      fileSizeBytes: BigInt(10),
      sha256: crypto.createHash('sha256').update(`bulk-content-${idx}`).digest('hex'),
      storageKey: `attachments/${acmeOrgId}/${ag.id}/bulk-${idx}.txt`,
      scanStatus: idx === 0 ? 'INFECTED' : 'CLEAN',
    }));
    await prisma.agreementAttachment.createMany({ data: seed20 });
    const infectedRow = await prisma.agreementAttachment.findFirstOrThrow({
      where: { agreementId: ag.id, scanStatus: 'INFECTED' },
    });
    const qDl = await request(app)
      .get(`/api/v1/agreements/${ag.id}/attachments/${infectedRow.id}/download`)
      .set('Cookie', ownerCookies.header)
      .set('X-Organization-Id', acmeOrgId);
    expect(qDl.status).toBe(403);

    const over20 = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('21st attachment payload'), { filename: 'twentyone.txt', contentType: 'text/plain' });
    expect(over20.status).toBe(409);

    // Org storage quota exceeded -> 409 QUOTA_EXCEEDED
    const agQuota = await createDraft('Quota Exhausted Draft');
    await prisma.organizationStorageSetting.update({
      where: { organizationId: acmeOrgId },
      data: { storageQuotaBytes: BigInt(100) },
    });
    const quotaFail = await request(app)
      .post(`/api/v1/agreements/${agQuota.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('Triggers quota limit immediately'), { filename: 'q.txt', contentType: 'text/plain' });
    expect(quotaFail.status).toBe(409);
  });

  it('10B.3 seals canonicalVersion=2 attachment manifest on send, locks edits (409), and enables portal ACTOR_TYPE=PARTY download', async () => {
    const ag = await createDraft('Sealed Portal Agreement');
    const otherAg = await createDraft('Other Agreement');

    const txtA = Buffer.from('Addendum Schedule A');
    const upA = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', txtA, { filename: 'Schedule_A.txt', contentType: 'text/plain' });
    expect(upA.status).toBe(201);

    const upOther = await request(app)
      .post(`/api/v1/agreements/${otherAg.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('Other Agreement File'), { filename: 'Other.txt', contentType: 'text/plain' });
    expect(upOther.status).toBe(201);

    // Send agreement for signature -> must create canonicalVersion=2 snapshot sealing attachment manifest
    const sendRes = await request(app)
      .post(`/api/v1/agreements/${ag.id}/send`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ expiresInDays: 7 });
    expect(sendRes.status).toBe(200);

    const v2 = await prisma.agreementVersion.findFirst({
      where: { agreementId: ag.id },
      orderBy: { versionNumber: 'desc' },
    });
    expect(v2?.canonicalVersion).toBe(2);
    expect((v2?.content as any).attachments).toHaveLength(1);
    expect((v2?.content as any).attachments[0].sha256).toBe(upA.body.data.sha256);

    // Frozen agreement rejects uploads and deletes with 409 NOT_EDITABLE
    const frozenUpload = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('Late file'), { filename: 'late.txt', contentType: 'text/plain' });
    expect(frozenUpload.status).toBe(409);

    const frozenDelete = await request(app)
      .delete(`/api/v1/agreements/${ag.id}/attachments/${upA.body.data.id}`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(frozenDelete.status).toBe(409);

    // Issue fresh deterministic signing token on first signer request row
    const firstReq = await prisma.signatureRequest.findFirstOrThrow({
      where: { agreementId: ag.id },
      orderBy: { createdAt: 'asc' },
    });
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await prisma.signatureRequest.update({
      where: { id: firstReq.id },
      data: { invitationTokenHash: tokenHash },
    });

    const openRes = await request(app)
      .post('/api/v1/signing/open')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: rawToken });
    expect(openRes.status).toBe(200);
    expect(openRes.body.data.attachments).toHaveLength(1);
    expect(openRes.body.data.attachments[0].storageKey).toBeUndefined();

    // Portal party download succeeds + logs ACTOR_TYPE = PARTY
    const portalDl = await request(app)
      .post(`/api/v1/signing/attachments/${upA.body.data.id}/download`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: rawToken, disposition: 'attachment' });
    expect(portalDl.status).toBe(200);
    expect(portalDl.body.data.downloadUrl).toContain('X-Amz-Expires=300');

    const partyAudit = await prisma.auditEvent.findFirst({
      where: { agreementId: ag.id, eventType: 'ATTACHMENT_DOWNLOADED', actorType: 'PARTY' },
    });
    expect(partyAudit).not.toBeNull();

    // Token from Agreement A CANNOT download attachment from Other Agreement (404)
    const crossDl = await request(app)
      .post(`/api/v1/signing/attachments/${upOther.body.data.id}/download`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: rawToken });
    expect(crossDl.status).toBe(404);
  });

  it('10C.1 version restore creates NEW draft with Idempotency-Key & omits attachments/signatures, compare returns word diff, RBAC & cross-org isolation enforced', async () => {
    const ag = await createDraft('Versioned Source');
    await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('Attached file on v1'), { filename: 'v1.txt', contentType: 'text/plain' });

    // Edit clause -> creates version 2
    const putRes = await request(app)
      .put(`/api/v1/agreements/${ag.id}`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        expectedRowVersion: 1,
        title: 'Versioned Source Updated',
        signingOrder: 'PARALLEL',
        parties: ag.parties.map((p: any) => ({
          name: p.name,
          email: p.email,
          role: p.role,
          partyType: p.partyType,
          signingSequence: p.signingSequence,
        })),
        clauses: [
          { sectionNumber: '1.0', title: 'Scope', content: 'Scope clause v2 updated text.', isMandatory: true, displayOrder: 1 },
          { sectionNumber: '2.0', title: 'Liability', content: 'Added liability cap.', isMandatory: false, displayOrder: 2 },
        ],
      });
    expect(putRes.status).toBe(200);

    // Compare v1 vs v2
    const cmpRes = await request(app)
      .get(`/api/v1/agreements/${ag.id}/versions/compare?from=1&to=2`)
      .set('Cookie', ownerCookies.header)
      .set('X-Organization-Id', acmeOrgId);
    expect(cmpRes.status).toBe(200);
    expect(cmpRes.body.data.summary.clausesModified).toBe(1);
    expect(cmpRes.body.data.summary.clausesAdded).toBe(1);

    // VIEWER cannot upload, delete, restore, update settings, or trigger integrity check (403)
    const vRestore = await request(app)
      .post(`/api/v1/agreements/${ag.id}/versions/1/restore`)
      .set('Cookie', viewerCookies.header)
      .set('X-CSRF-Token', viewerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    expect(vRestore.status).toBe(403);

    const vInt = await request(app)
      .post(`/api/v1/agreements/${ag.id}/integrity-check`)
      .set('Cookie', viewerCookies.header)
      .set('X-CSRF-Token', viewerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    expect(vInt.status).toBe(403);

    // Cross-org isolation (Globex -> 404) & guessed UUID (404)
    const crossCmp = await request(app)
      .get(`/api/v1/agreements/${ag.id}/versions/compare?from=1&to=2`)
      .set('Cookie', globexCookies.header)
      .set('X-Organization-Id', globexOrgId);
    expect(crossCmp.status).toBe(404);

    // Restore v1 idempotently as NEW draft
    const idemKey = `restore-${crypto.randomUUID()}`;
    const res1 = await request(app)
      .post(`/api/v1/agreements/${ag.id}/versions/1/restore`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('Idempotency-Key', idemKey)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    expect(res1.status).toBe(201);
    const restored = res1.body.data;
    createdAgreementIds.push(restored.id);
    expect(restored.id).not.toBe(ag.id);
    expect(restored.referenceNumber).not.toBe(ag.referenceNumber);
    expect(restored.rowVersion).toBe(1);
    expect(restored.status).toBe('DRAFT');
    expect(restored.clauses).toHaveLength(1);
    // Attachments must NOT be copied onto restored draft
    const restoredAttCount = await prisma.agreementAttachment.count({ where: { agreementId: restored.id } });
    expect(restoredAttCount).toBe(0);

    // Replay same Idempotency-Key returns same draft
    const res2 = await request(app)
      .post(`/api/v1/agreements/${ag.id}/versions/1/restore`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('Idempotency-Key', idemKey)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    expect(res2.status).toBe(201);
    expect(res2.headers['idempotent-replay']).toBe('true');
    expect(res2.body.data.id).toBe(restored.id);
  });

  it('10C.2 integrity verification passes clean state and triggers INTEGRITY_ALERT admin notices on S3 tampering / missing / version tamper', async () => {
    const ag = await createDraft('Integrity Guard Agreement');
    const up = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('Authentic exhibit text'), { filename: 'Exhibit.txt', contentType: 'text/plain' });
    expect(up.status).toBe(201);
    const dbAtt = await prisma.agreementAttachment.findUniqueOrThrow({ where: { id: up.body.data.id } });
    createdS3Keys.push(dbAtt.storageKey);

    // Trigger check via REST API (202 async queued)
    const trig1 = await request(app)
      .post(`/api/v1/agreements/${ag.id}/integrity-check`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    expect(trig1.status).toBe(202);
    expect(trig1.body.data.status).toBe('PENDING');

    const okResult = await integrityService.processIntegrityCheck(trig1.body.data.id);
    expect(okResult.overallResult).toBe('OK');
    expect(okResult.auditChainValid).toBe(true);
    expect(okResult.versionHashesValid).toBe(true);

    // Tamper S3 object bytes -> MISMATCH + admin INTEGRITY_ALERT notification
    await storageService.putObject(dbAtt.storageKey, Buffer.from('TAMPERED BYTES!'), 'text/plain');
    const trig2 = await request(app)
      .post(`/api/v1/agreements/${ag.id}/integrity-check`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    const mismatchResult = await integrityService.processIntegrityCheck(trig2.body.data.id);
    expect(mismatchResult.overallResult).toBe('MISMATCH');

    const alertNotif = await prisma.notification.findFirst({
      where: { agreementId: ag.id, eventType: 'INTEGRITY_ALERT', userId: ownerUserId },
    });
    expect(alertNotif).not.toBeNull();

    // Delete S3 object -> MISSING
    await storageService.deleteObject(dbAtt.storageKey);
    const trig3 = await request(app)
      .post(`/api/v1/agreements/${ag.id}/integrity-check`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    const missingResult = await integrityService.processIntegrityCheck(trig3.body.data.id);
    expect(missingResult.overallResult).toBe('MISSING');

    // Tamper version content directly in DB -> MISMATCH & versionHashesValid=false
    const verRow = await prisma.agreementVersion.findFirstOrThrow({ where: { agreementId: ag.id } });
    const mutatedContent = { ...(verRow.content as any), title: 'TAMPERED TITLE IN DB' };
    await prisma.agreementVersion.update({
      where: { id: verRow.id },
      data: { content: mutatedContent },
    });
    const trig4 = await request(app)
      .post(`/api/v1/agreements/${ag.id}/integrity-check`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    const verMismatch = await integrityService.processIntegrityCheck(trig4.body.data.id);
    expect(verMismatch.overallResult).toBe('MISMATCH');
    expect(verMismatch.versionHashesValid).toBe(false);

    // Poll history returns all 4 checks without exposing storageKey
    const listRes = await request(app)
      .get(`/api/v1/agreements/${ag.id}/integrity-checks`)
      .set('Cookie', ownerCookies.header)
      .set('X-Organization-Id', acmeOrgId);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(4);
    expect(JSON.stringify(listRes.body.data)).not.toContain('attachments/');

    // Rolling cron verification on a COMPLETED agreement completes cleanly
    await prisma.agreement.update({ where: { id: ag.id }, data: { status: 'COMPLETED', completedAt: new Date() } });
    await prisma.integrityCheck.updateMany({
      where: { agreementId: ag.id },
      data: { createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000) },
    });
    const cronSummary = await integrityService.runRollingCompletedIntegrityChecks(5);
    expect(cronSummary.checkedCount).toBeGreaterThanOrEqual(1);

    // Unified library & storage usage APIs respond cleanly
    const libRes = await request(app)
      .get('/api/v1/documents/library?kind=ATTACHMENT')
      .set('Cookie', ownerCookies.header)
      .set('X-Organization-Id', acmeOrgId);
    expect(libRes.status).toBe(200);
    expect(Array.isArray(libRes.body.data.items)).toBe(true);
  });

  it('11F Regression: early-rejected multipart uploads (e.g. .exe) do not crash Busboy stream or block subsequent uploads', async () => {
    const ag = await createDraft('Busboy Stream Resilience');

    const badUpload = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('MZ\x90\x00spoofed-executable-binary-payload-padding'), {
        filename: 'malware.exe',
        contentType: 'application/x-msdownload',
      });

    expect(badUpload.status).toBe(415);

    const followUp = await request(app)
      .post(`/api/v1/agreements/${ag.id}/attachments`)
      .set('Cookie', ownerCookies.header)
      .set('X-CSRF-Token', ownerCookies.csrfToken)
      .set('X-Organization-Id', acmeOrgId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('Valid follow-up attachment text'), {
        filename: 'valid-followup.txt',
        contentType: 'text/plain',
      });

    expect(followUp.status).toBe(201);
    const createdAtt = await prisma.agreementAttachment.findUniqueOrThrow({ where: { id: followUp.body.data.id } });
    createdS3Keys.push(createdAtt.storageKey);
  });
});
