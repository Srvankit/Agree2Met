import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { redis } from '../../src/config/redis.js';
import {
  extractExpressRoutes,
  ROUTE_POLICY_TABLE,
} from '../helpers/route-policy.js';
import {
  addMemberToOrganization,
  createTestAgreement,
  createTestTenantUser,
  uniqueEmail,
} from '../helpers/factories.js';
import { deleteTestAgreementsByIds } from '../helpers/poll.js';

interface AuthSessionCookies {
  header: string;
  csrfToken: string;
  userId: string;
  email: string;
  orgId: string;
}

async function loginSession(email: string, password: string, orgId: string): Promise<AuthSessionCookies> {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ email, password });

  expect(res.status, `Login failed for ${email}: ${JSON.stringify(res.body)}`).toBe(200);
  const rawCookies: string[] = Array.isArray(res.headers['set-cookie'])
    ? res.headers['set-cookie']
    : res.headers['set-cookie']
      ? [String(res.headers['set-cookie'])]
      : [];

  const cookieMap: Record<string, string> = {};
  const parts: string[] = [];
  for (const c of rawCookies) {
    const kv = c.split(';')[0];
    const eq = kv.indexOf('=');
    const name = kv.slice(0, eq).trim();
    const val = kv.slice(eq + 1);
    cookieMap[name] = val;
    parts.push(`${name}=${val}`);
  }

  return {
    header: parts.join('; '),
    csrfToken: cookieMap['csrf_token'] ?? '',
    userId: res.body.data.user.id,
    email,
    orgId,
  };
}

function sendWithActor(
  method: string,
  path: string,
  actor: AuthSessionCookies | null,
  opts?: {
    overrideOrgHeader?: string;
    body?: any;
  },
) {
  const lower = method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
  let req = request(app)[lower](path).set('X-Requested-With', 'XMLHttpRequest');

  if (actor) {
    req = req.set('Cookie', actor.header);
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      req = req.set('X-CSRF-Token', actor.csrfToken);
    }
    const orgHeader = opts?.overrideOrgHeader ?? actor.orgId;
    if (orgHeader) {
      req = req.set('X-Organization-ID', orgHeader);
    }
  }

  if (opts?.body !== undefined && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    req = req.send(opts.body);
  } else if (['POST', 'PUT', 'PATCH'].includes(method)) {
    req = req.send({});
  }

  return req;
}

describe('Section 11B — Exhaustive Authorization, Isolation, IDOR & Mass Assignment Matrix', () => {
  const orgIdsToCleanup: string[] = [];
  const userIdsToCleanup: string[] = [];
  const agreementIdsToCleanup: string[] = [];

  let tenantAOrgId: string;
  let tenantBOrgId: string;
  let ownerA: AuthSessionCookies;
  let adminA: AuthSessionCookies;
  let memberOwnerA: AuthSessionCookies;
  let memberNonOwnerA: AuthSessionCookies;
  let viewerA: AuthSessionCookies;
  let ownerB: AuthSessionCookies;

  let agreementAId: string;
  let categoryAId: string;
  let partyAId: string;
  let documentAId: string;
  let attachmentAId: string;
  let reminderAId: string;
  let notificationAId: string;
  let checkAId: string;
  let conversationAId: string;
  let messageAId: string;
  let targetMemberAId: string;
  let targetInvitationAId: string;
  let targetSessionAId: string;

  let agreementBId: string;
  let documentBId: string;
  let attachmentBId: string;
  let reminderBId: string;
  let notificationBId: string;
  let checkBId: string;
  let conversationBId: string;
  let sessionBId: string;
  let partyBId: string;
  let memberBId: string;
  let invitationBId: string;
  let rawSigningTokenActive: string;
  let rawSigningTokenExpired: string;
  let rawSigningTokenRevoked: string;

  beforeAll(async () => {
    const tA = await createTestTenantUser({ firstName: 'Alpha', lastName: 'Owner' });
    const tB = await createTestTenantUser({ firstName: 'Beta', lastName: 'Owner' });
    tenantAOrgId = tA.organization.id;
    tenantBOrgId = tB.organization.id;
    orgIdsToCleanup.push(tenantAOrgId, tenantBOrgId);
    userIdsToCleanup.push(tA.user.id, tB.user.id);

    const mAdmin = await addMemberToOrganization(tenantAOrgId, 'ADMIN');
    const mOwner = await addMemberToOrganization(tenantAOrgId, 'MEMBER');
    const mNonOwner = await addMemberToOrganization(tenantAOrgId, 'MEMBER');
    const mViewer = await addMemberToOrganization(tenantAOrgId, 'VIEWER');
    userIdsToCleanup.push(mAdmin.user.id, mOwner.user.id, mNonOwner.user.id, mViewer.user.id);

    ownerA = await loginSession(tA.user.email, tA.password, tenantAOrgId);
    adminA = await loginSession(mAdmin.user.email, mAdmin.password, tenantAOrgId);
    memberOwnerA = await loginSession(mOwner.user.email, mOwner.password, tenantAOrgId);
    memberNonOwnerA = await loginSession(mNonOwner.user.email, mNonOwner.password, tenantAOrgId);
    viewerA = await loginSession(mViewer.user.email, mViewer.password, tenantAOrgId);
    ownerB = await loginSession(tB.user.email, tB.password, tenantBOrgId);

    // Enable AI on tenantA & tenantB for RBAC testing of AI routes
    await prisma.organizationAiSetting.createMany({
      data: [
        { organizationId: tenantAOrgId, aiEnabled: true },
        { organizationId: tenantBOrgId, aiEnabled: true },
      ],
    });

    // Category owned by tenantA
    const cat = await prisma.agreementCategory.create({
      data: {
        organizationId: tenantAOrgId,
        slug: `cat-11b-${Date.now()}`,
        name: 'Matrix Custom Category',
        isSystemDefault: false,
      },
    });
    categoryAId = cat.id;

    // Agreements in tenantA (created by memberOwnerA) and tenantB (created by ownerB)
    const agA = await createTestAgreement({
      organizationId: tenantAOrgId,
      creatorId: memberOwnerA.userId,
      categoryId: categoryAId,
      title: 'Matrix Tenant A Agreement',
      status: 'DRAFT',
    });
    const agB = await createTestAgreement({
      organizationId: tenantBOrgId,
      creatorId: ownerB.userId,
      title: 'Matrix Tenant B Agreement',
      status: 'DRAFT',
    });
    agreementAId = agA.id;
    agreementBId = agB.id;
    agreementIdsToCleanup.push(agreementAId, agreementBId);

    // Versions
    const verA = await prisma.agreementVersion.create({
      data: {
        agreementId: agreementAId,
        versionNumber: 1,
        content: { title: agA.title, clauses: [] },
        contentHash: crypto.createHash('sha256').update('v1a').digest('hex'),
        createdBy: memberOwnerA.userId,
      },
    });
    const verB = await prisma.agreementVersion.create({
      data: {
        agreementId: agreementBId,
        versionNumber: 1,
        content: { title: agB.title, clauses: [] },
        contentHash: crypto.createHash('sha256').update('v1b').digest('hex'),
        createdBy: ownerB.userId,
      },
    });

    // Parties & Documents & Attachments & Integrity Checks & Reminders & Notifications
    const pA = await prisma.agreementParty.create({
      data: {
        agreementId: agreementAId,
        name: 'Signer A',
        email: uniqueEmail('sig-a'),
        role: 'SIGNER',
        signingSequence: 1,
      },
    });
    const pB = await prisma.agreementParty.create({
      data: {
        agreementId: agreementBId,
        name: 'Signer B',
        email: uniqueEmail('sig-b'),
        role: 'SIGNER',
        signingSequence: 1,
      },
    });
    partyAId = pA.id;
    partyBId = pB.id;

    const dA = await prisma.agreementDocument.create({
      data: {
        organizationId: tenantAOrgId,
        agreementId: agreementAId,
        agreementVersionId: verA.id,
        requestedBy: memberOwnerA.userId,
        documentType: 'DRAFT_PREVIEW',
        status: 'FAILED',
      },
    });
    const dB = await prisma.agreementDocument.create({
      data: {
        organizationId: tenantBOrgId,
        agreementId: agreementBId,
        agreementVersionId: verB.id,
        requestedBy: ownerB.userId,
        documentType: 'DRAFT_PREVIEW',
        status: 'FAILED',
      },
    });
    documentAId = dA.id;
    documentBId = dB.id;

    const attA = await prisma.agreementAttachment.create({
      data: {
        organizationId: tenantAOrgId,
        agreementId: agreementAId,
        uploadedBy: memberOwnerA.userId,
        originalFilename: 'a.txt',
        sanitizedFilename: 'a.txt',
        mimeType: 'text/plain',
        fileSizeBytes: 12,
        sha256: 'a'.repeat(64),
        storageKey: `tenants/${tenantAOrgId}/agreements/${agreementAId}/attachments/a.txt`,
        scanStatus: 'SKIPPED',
      },
    });
    const attB = await prisma.agreementAttachment.create({
      data: {
        organizationId: tenantBOrgId,
        agreementId: agreementBId,
        uploadedBy: ownerB.userId,
        originalFilename: 'b.txt',
        sanitizedFilename: 'b.txt',
        mimeType: 'text/plain',
        fileSizeBytes: 12,
        sha256: 'b'.repeat(64),
        storageKey: `tenants/${tenantBOrgId}/agreements/${agreementBId}/attachments/b.txt`,
        scanStatus: 'SKIPPED',
      },
    });
    attachmentAId = attA.id;
    attachmentBId = attB.id;

    const remA = await prisma.reminder.create({
      data: {
        organizationId: tenantAOrgId,
        agreementId: agreementAId,
        createdByUserId: memberOwnerA.userId,
        recipientType: 'CREATOR',
        recipientEmail: memberOwnerA.email,
        recipientName: 'Member Owner',
        reminderType: 'MANUAL',
        scheduledFor: new Date(Date.now() + 86400_000),
      },
    });
    const remB = await prisma.reminder.create({
      data: {
        organizationId: tenantBOrgId,
        agreementId: agreementBId,
        createdByUserId: ownerB.userId,
        recipientType: 'CREATOR',
        recipientEmail: ownerB.email,
        recipientName: 'Beta Owner',
        reminderType: 'MANUAL',
        scheduledFor: new Date(Date.now() + 86400_000),
      },
    });
    reminderAId = remA.id;
    reminderBId = remB.id;

    const nA = await prisma.notification.create({
      data: {
        organizationId: tenantAOrgId,
        userId: memberOwnerA.userId,
        eventType: 'AGREEMENT_CREATED',
        title: 'Tenant A Notif',
        body: 'Body A',
        dedupeKey: `matrix-a-${Date.now()}`,
      },
    });
    const nB = await prisma.notification.create({
      data: {
        organizationId: tenantBOrgId,
        userId: ownerB.userId,
        eventType: 'AGREEMENT_CREATED',
        title: 'Tenant B Notif',
        body: 'Body B',
        dedupeKey: `matrix-b-${Date.now()}`,
      },
    });
    notificationAId = nA.id;
    notificationBId = nB.id;

    const chkA = await prisma.integrityCheck.create({
      data: {
        organizationId: tenantAOrgId,
        agreementId: agreementAId,
        requestedBy: memberOwnerA.userId,
        triggerSource: 'MANUAL',
        status: 'OK',
        overallResult: 'OK',
      },
    });
    const chkB = await prisma.integrityCheck.create({
      data: {
        organizationId: tenantBOrgId,
        agreementId: agreementBId,
        requestedBy: ownerB.userId,
        triggerSource: 'MANUAL',
        status: 'OK',
        overallResult: 'OK',
      },
    });
    checkAId = chkA.id;
    checkBId = chkB.id;

    const convA = await prisma.aiConversation.create({
      data: {
        organizationId: tenantAOrgId,
        userId: memberOwnerA.userId,
        agreementId: agreementAId,
        title: 'Conv A',
        mode: 'CHAT',
      },
    });
    const msgA = await prisma.aiMessage.create({
      data: {
        conversationId: convA.id,
        role: 'ASSISTANT',
        content: 'Assistant reply A',
        mode: 'CHAT',
      },
    });
    const convB = await prisma.aiConversation.create({
      data: {
        organizationId: tenantBOrgId,
        userId: ownerB.userId,
        agreementId: agreementBId,
        title: 'Conv B',
        mode: 'CHAT',
      },
    });
    conversationAId = convA.id;
    messageAId = msgA.id;
    conversationBId = convB.id;

    const mViewerRecord = await prisma.organizationMember.findUniqueOrThrow({
      where: { uq_org_user: { organizationId: tenantAOrgId, userId: mViewer.user.id } },
    });
    targetMemberAId = mViewerRecord.id;

    const mOwnerBRecord = await prisma.organizationMember.findUniqueOrThrow({
      where: { uq_org_user: { organizationId: tenantBOrgId, userId: ownerB.userId } },
    });
    memberBId = mOwnerBRecord.id;

    const invA = await prisma.organizationInvitation.create({
      data: {
        organizationId: tenantAOrgId,
        email: uniqueEmail('inv-a'),
        role: 'VIEWER',
        invitationTokenHash: crypto.randomBytes(32).toString('hex'),
        invitedBy: tA.user.id,
        expiresAt: new Date(Date.now() + 7 * 86400_000),
      },
    });
    const invB = await prisma.organizationInvitation.create({
      data: {
        organizationId: tenantBOrgId,
        email: uniqueEmail('inv-b'),
        role: 'VIEWER',
        invitationTokenHash: crypto.randomBytes(32).toString('hex'),
        invitedBy: tB.user.id,
        expiresAt: new Date(Date.now() + 7 * 86400_000),
      },
    });
    targetInvitationAId = invA.id;
    invitationBId = invB.id;

    const sessA = await prisma.userSession.create({
      data: {
        userId: ownerA.userId,
        refreshTokenHash: crypto.randomBytes(32).toString('hex'),
        familyId: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 86400_000),
      },
    });
    const sessB = await prisma.userSession.create({
      data: {
        userId: ownerB.userId,
        refreshTokenHash: crypto.randomBytes(32).toString('hex'),
        familyId: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 86400_000),
      },
    });
    targetSessionAId = sessA.id;
    sessionBId = sessB.id;

    // Public signing tokens: active, expired, revoked
    const agSigning = await createTestAgreement({
      organizationId: tenantAOrgId,
      creatorId: ownerA.userId,
      status: 'AWAITING_SIGNATURES',
      title: 'Matrix Signing Agreement',
    });
    agreementIdsToCleanup.push(agSigning.id);
    const sigVer = await prisma.agreementVersion.create({
      data: {
        agreementId: agSigning.id,
        versionNumber: 1,
        content: { title: agSigning.title, clauses: [] },
        contentHash: crypto.createHash('sha256').update('sigv1').digest('hex'),
        createdBy: ownerA.userId,
      },
    });
    const pActive = await prisma.agreementParty.create({
      data: { agreementId: agSigning.id, name: 'Active S', email: uniqueEmail('act-s'), role: 'SIGNER', signingSequence: 1 },
    });
    const pExp = await prisma.agreementParty.create({
      data: { agreementId: agSigning.id, name: 'Exp S', email: uniqueEmail('exp-s'), role: 'SIGNER', signingSequence: 1 },
    });
    const pRev = await prisma.agreementParty.create({
      data: { agreementId: agSigning.id, name: 'Rev S', email: uniqueEmail('rev-s'), role: 'SIGNER', signingSequence: 1 },
    });

    rawSigningTokenActive = crypto.randomBytes(32).toString('hex');
    rawSigningTokenExpired = crypto.randomBytes(32).toString('hex');
    rawSigningTokenRevoked = crypto.randomBytes(32).toString('hex');

    await prisma.signatureRequest.createMany({
      data: [
        {
          organizationId: tenantAOrgId,
          agreementId: agSigning.id,
          agreementPartyId: pActive.id,
          agreementVersionId: sigVer.id,
          invitationTokenHash: crypto.createHash('sha256').update(rawSigningTokenActive).digest('hex'),
          status: 'SENT',
          tokenExpiresAt: new Date(Date.now() + 86400_000),
          accessCodeHash: crypto.createHash('sha256').update('884422').digest('hex'),
        },
        {
          organizationId: tenantAOrgId,
          agreementId: agSigning.id,
          agreementPartyId: pExp.id,
          agreementVersionId: sigVer.id,
          invitationTokenHash: crypto.createHash('sha256').update(rawSigningTokenExpired).digest('hex'),
          status: 'SENT',
          tokenExpiresAt: new Date(Date.now() - 86400_000),
        },
        {
          organizationId: tenantAOrgId,
          agreementId: agSigning.id,
          agreementPartyId: pRev.id,
          agreementVersionId: sigVer.id,
          invitationTokenHash: crypto.createHash('sha256').update(rawSigningTokenRevoked).digest('hex'),
          status: 'REVOKED',
          tokenExpiresAt: new Date(Date.now() + 86400_000),
        },
      ],
    });
  });

  afterAll(async () => {
    const allOrgAgreements = await prisma.agreement.findMany({
      where: { organizationId: { in: orgIdsToCleanup } },
      select: { id: true },
    });
    const allIds = Array.from(new Set([...agreementIdsToCleanup, ...allOrgAgreements.map((a) => a.id)]));
    await deleteTestAgreementsByIds(allIds);
    await prisma.aiMessage.deleteMany({ where: { conversation: { organizationId: { in: orgIdsToCleanup } } } });
    await prisma.aiConversation.deleteMany({ where: { organizationId: { in: orgIdsToCleanup } } });
    await prisma.organizationAiSetting.deleteMany({ where: { organizationId: { in: orgIdsToCleanup } } });
    await prisma.organizationInvitation.deleteMany({ where: { organizationId: { in: orgIdsToCleanup } } });
    await prisma.agreementCategory.deleteMany({ where: { organizationId: { in: orgIdsToCleanup } } });
    await prisma.organizationMember.deleteMany({ where: { organizationId: { in: orgIdsToCleanup } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIdsToCleanup } } });
    await prisma.userSession.deleteMany({ where: { userId: { in: userIdsToCleanup } } });
    await prisma.userProfile.deleteMany({ where: { userId: { in: userIdsToCleanup } } });
    await prisma.user.deleteMany({ where: { id: { in: userIdsToCleanup } } });
  });

  function resolvePathForA(pattern: string): string {
    return pattern
      .replace('/agreements/:id', `/agreements/${agreementAId}`)
      .replace('/organizations/:id', `/organizations/${tenantAOrgId}`)
      .replace('/categories/:id', `/categories/${categoryAId}`)
      .replace('/agreement-categories/:id', `/agreement-categories/${categoryAId}`)
      .replace('/documents/:id', `/documents/${documentAId}`)
      .replace('/notifications/:id', `/notifications/${notificationAId}`)
      .replace('/reminders/:id', `/reminders/${reminderAId}`)
      .replace('/sessions/:id', `/sessions/${targetSessionAId}`)
      .replace('/conversations/:id', `/conversations/${conversationAId}`)
      .replace('/messages/:id', `/messages/${messageAId}`)
      .replace(':documentId', documentAId)
      .replace(':attachmentId', attachmentAId)
      .replace(':partyId', partyAId)
      .replace(':memberId', targetMemberAId)
      .replace(':invitationId', targetInvitationAId)
      .replace(':checkId', checkAId)
      .replace(':versionNumber', '1');
  }

  it('11B.1 Route Registry Completeness: 100% of mounted Express routes have explicit authorization policies', () => {
    const discovered = extractExpressRoutes(app);
    const missingFromTable = discovered.filter((r) => !ROUTE_POLICY_TABLE[r.key]);
    const staleInTable = Object.keys(ROUTE_POLICY_TABLE).filter(
      (k) => !discovered.some((d) => d.key === k),
    );

    expect(missingFromTable, `Unregistered routes: ${missingFromTable.map((m) => m.key).join(', ')}`).toEqual([]);
    expect(staleInTable, `Stale ROUTE_POLICY_TABLE entries: ${staleInTable.join(', ')}`).toEqual([]);
    expect(discovered.length).toBeGreaterThanOrEqual(80);
  });

  it('11B.2 Generated 7-Persona Authorization Matrix enforces 401/403/404 across all protected routes', async () => {
    const discovered = extractExpressRoutes(app);
    const protectedRoutes = discovered.filter((r) => {
      const p = ROUTE_POLICY_TABLE[r.key];
      return p.access === 'USER_ONLY' || p.access === 'ORG_MEMBER' || p.access === 'ORG_PARAM';
    });

    // Safe non-destructive endpoints + non-self-destruct routes for role probing:
    // Destructive status-mutating routes are tested on dedicated temporary resources right after the loop.
    const skipExecuteInLoop = new Set([
      'POST /api/v1/auth/logout',
      'DELETE /api/v1/users/account',
      'DELETE /api/v1/auth/sessions/:id',
      'DELETE /api/v1/ai/conversations/:id',
      'DELETE /api/v1/notifications/:id',
      'DELETE /api/v1/agreements/:id',
      'POST /api/v1/agreements/:id/cancel',
      'POST /api/v1/agreements/:id/send',
      'DELETE /api/v1/organizations/:id/members/:memberId',
      'DELETE /api/v1/organizations/:id/invitations/:invitationId',
      'PATCH /api/v1/organizations/:id/members/:memberId',
      'POST /api/v1/agreements/bulk',
    ]);

    function getValidPayloadForRoute(key: string): any {
      switch (key) {
        case 'POST /api/v1/agreements':
          return { title: 'Matrix Generated Draft' };
        case 'PUT /api/v1/agreements/:id':
          return { title: 'Matrix Updated Title', expectedRowVersion: 1 };
        case 'PATCH /api/v1/agreements/:id/autosave':
          return { title: 'Matrix Autosave', expectedRowVersion: 1 };
        case 'PATCH /api/v1/agreements/:id/status':
          return { status: 'DRAFT' };
        case 'POST /api/v1/agreements/:id/reminders':
          return {
            recipientType: 'CREATOR',
            scheduledFor: new Date(Date.now() + 86400_000).toISOString(),
          };
        case 'POST /api/v1/ai/draft-clause':
          return { prompt: 'Draft a standard confidentiality clause.' };
        case 'POST /api/v1/organizations/:id/members':
          return { email: uniqueEmail('matrix-inv'), role: 'VIEWER' };
        case 'PUT /api/v1/organizations/:id/ai-settings':
          return { aiEnabled: true };
        case 'PUT /api/v1/organizations/:id/storage-settings':
          return {
            storageQuotaBytes: 100 * 1024 * 1024,
            purgeRetentionDays: 30,
            maxUploadBytes: 10 * 1024 * 1024,
          };
        case 'PUT /api/v1/organizations/:id/reminder-defaults':
          return { maxDailyPerSigner: 2 };
        default:
          return undefined;
      }
    }

    let matrixChecks = 0;
    const failures: string[] = [];

    for (const route of protectedRoutes) {
      const policy = ROUTE_POLICY_TABLE[route.key];
      const concretePath = resolvePathForA(route.path);

      // 1. Unauthenticated -> MUST be 401
      const unauthRes = await sendWithActor(route.method, concretePath, null);
      matrixChecks++;
      if (unauthRes.status !== 401) {
        failures.push(`[UNAUTH] ${route.key} expected 401, got ${unauthRes.status}`);
      }

      if (policy.access === 'ORG_MEMBER') {
        // 2a. Other org sending X-Organization-ID: tenantAOrgId -> MUST be 403 ORGANIZATION_ACCESS_DENIED
        const wrongHeaderRes = await sendWithActor(route.method, concretePath, ownerB, {
          overrideOrgHeader: tenantAOrgId,
        });
        matrixChecks++;
        if (wrongHeaderRes.status !== 403) {
          failures.push(`[OTHER_ORG_HDR] ${route.key} expected 403, got ${wrongHeaderRes.status}`);
        }
      }

      if (policy.access === 'ORG_PARAM') {
        // 2b. Other org accessing /organizations/:tenantAOrgId/... -> MUST return 404
        const crossOrgParamRes = await sendWithActor(route.method, concretePath, ownerB);
        matrixChecks++;
        if (crossOrgParamRes.status !== 404) {
          failures.push(`[OTHER_ORG_PARAM] ${route.key} expected 404, got ${crossOrgParamRes.status}`);
        }
      }

      if (skipExecuteInLoop.has(route.key)) continue;

      if (policy.allowedRoles) {
        const personas: Array<{ label: string; actor: AuthSessionCookies; role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER'; isOwner: boolean }> = [
          { label: 'VIEWER', actor: viewerA, role: 'VIEWER', isOwner: false },
          { label: 'MEMBER_NON_OWNER', actor: memberNonOwnerA, role: 'MEMBER', isOwner: false },
          { label: 'MEMBER_OWNER', actor: memberOwnerA, role: 'MEMBER', isOwner: true },
          { label: 'ADMIN', actor: adminA, role: 'ADMIN', isOwner: false },
          { label: 'OWNER', actor: ownerA, role: 'OWNER', isOwner: true },
        ];

        for (const p of personas) {
          const roleAllowed = policy.allowedRoles.includes(p.role);
          const ownerBlocked = Boolean(policy.memberRequiresOwnership && p.role === 'MEMBER' && !p.isOwner);
          const shouldForbid = !roleAllowed || ownerBlocked;

          const res = await sendWithActor(route.method, concretePath, p.actor, {
            body: getValidPayloadForRoute(route.key),
          });
          matrixChecks++;

          if (shouldForbid) {
            if (res.status !== 403) {
              failures.push(`[${p.label}] ${route.key} expected 403, got ${res.status} (${JSON.stringify(res.body)})`);
            }
          } else {
            if (res.status === 401 || res.status === 403 || res.status >= 500) {
              failures.push(`[${p.label}] ${route.key} expected authorized non-5xx, got ${res.status} (${JSON.stringify(res.body)})`);
            }
          }
        }
      }
    }

    expect(failures, `Authorization matrix failures:\n${failures.join('\n')}`).toEqual([]);
    expect(matrixChecks).toBeGreaterThanOrEqual(400);

    // Explicit role checks for state-mutating routes skipped in shared loop
    const throwawayAg = await createTestAgreement({
      organizationId: tenantAOrgId,
      creatorId: memberOwnerA.userId,
      categoryId: categoryAId,
      title: 'Matrix Throwaway Agreement',
      status: 'DRAFT',
    });
    agreementIdsToCleanup.push(throwawayAg.id);
    for (const badActor of [viewerA, memberNonOwnerA]) {
      expect((await sendWithActor('POST', `/api/v1/agreements/${throwawayAg.id}/send`, badActor, { body: { expiresInDays: 7 } })).status).toBe(403);
      expect((await sendWithActor('POST', `/api/v1/agreements/${throwawayAg.id}/cancel`, badActor, { body: { reason: 'nope' } })).status).toBe(403);
      expect((await sendWithActor('DELETE', `/api/v1/agreements/${throwawayAg.id}`, badActor)).status).toBe(403);
      matrixChecks += 3;
    }
    expect((await sendWithActor('POST', '/api/v1/agreements/bulk', viewerA, { body: { action: 'archive', agreementIds: [throwawayAg.id] } })).status).toBe(403);
    const bulkNonOwner = await sendWithActor('POST', '/api/v1/agreements/bulk', memberNonOwnerA, { body: { action: 'archive', agreementIds: [throwawayAg.id] } });
    expect(bulkNonOwner.status).toBe(200);
    expect(bulkNonOwner.body.data.successCount).toBe(0);
    expect(bulkNonOwner.body.data.failureCount).toBe(1);
    matrixChecks += 2;
    expect((await sendWithActor('POST', `/api/v1/agreements/${throwawayAg.id}/cancel`, memberOwnerA, { body: { reason: 'creator cancel' } })).status).not.toBe(403);
    expect((await sendWithActor('PATCH', `/api/v1/organizations/${tenantAOrgId}/members/${targetMemberAId}`, viewerA, { body: { role: 'ADMIN' } })).status).toBe(403);
    expect((await sendWithActor('PATCH', `/api/v1/organizations/${tenantAOrgId}/members/${targetMemberAId}`, memberNonOwnerA, { body: { role: 'ADMIN' } })).status).toBe(403);
    expect((await sendWithActor('DELETE', `/api/v1/organizations/${tenantAOrgId}/invitations/${targetInvitationAId}`, viewerA)).status).toBe(403);
    expect((await sendWithActor('DELETE', `/api/v1/organizations/${tenantAOrgId}/invitations/${targetInvitationAId}`, memberNonOwnerA)).status).toBe(403);
    matrixChecks += 5;

    console.info(`[11B.2] Verified ${protectedRoutes.length} protected routes across 7 personas (${matrixChecks} total assertions).`);
  }, 30_000);

  it('11B.3 IDOR across all resource types returns 404 & mass-assignment fields cannot persist', async () => {
    // 1. Cross-org resource IDOR checks using ownerA targeting tenantB resources -> MUST return 404
    const idorTargets: Array<{ method: 'get' | 'post' | 'put' | 'patch' | 'delete'; url: string; body?: any }> = [
      { method: 'get', url: `/api/v1/agreements/${agreementBId}` },
      { method: 'put', url: `/api/v1/agreements/${agreementBId}`, body: { title: 'Hijacked', expectedRowVersion: 1 } },
      { method: 'patch', url: `/api/v1/agreements/${agreementBId}/autosave`, body: { title: 'Hijacked', expectedRowVersion: 1 } },
      { method: 'delete', url: `/api/v1/agreements/${agreementBId}` },
      { method: 'post', url: `/api/v1/agreements/${agreementBId}/send`, body: { expiresInDays: 7 } },
      { method: 'post', url: `/api/v1/agreements/${agreementBId}/invitations/${partyBId}/resend` },
      { method: 'delete', url: `/api/v1/agreements/${agreementBId}/invitations/${partyBId}` },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/signing-status` },
      { method: 'post', url: `/api/v1/agreements/${agreementBId}/cancel`, body: { reason: 'x' } },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/documents` },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/documents/${documentBId}` },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/documents/${documentBId}/download` },
      { method: 'get', url: `/api/v1/documents/${documentBId}` },
      { method: 'get', url: `/api/v1/documents/${documentBId}/download` },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/attachments` },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/attachments/${attachmentBId}/download` },
      { method: 'delete', url: `/api/v1/agreements/${agreementBId}/attachments/${attachmentBId}` },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/versions` },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/versions/1` },
      { method: 'post', url: `/api/v1/agreements/${agreementBId}/versions/1/restore`, body: {} },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/integrity-checks` },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/integrity-checks/${checkBId}` },
      { method: 'get', url: `/api/v1/agreements/${agreementBId}/reminders` },
      { method: 'delete', url: `/api/v1/reminders/${reminderBId}` },
      { method: 'post', url: `/api/v1/notifications/${notificationBId}/read` },
      { method: 'delete', url: `/api/v1/notifications/${notificationBId}` },
      { method: 'get', url: `/api/v1/ai/conversations/${conversationBId}` },
      { method: 'delete', url: `/api/v1/ai/conversations/${conversationBId}` },
      { method: 'get', url: `/api/v1/organizations/${tenantBOrgId}` },
      { method: 'get', url: `/api/v1/organizations/${tenantBOrgId}/members` },
      { method: 'patch', url: `/api/v1/organizations/${tenantBOrgId}/members/${memberBId}`, body: { role: 'VIEWER' } },
      { method: 'delete', url: `/api/v1/organizations/${tenantBOrgId}/invitations/${invitationBId}` },
      { method: 'get', url: `/api/v1/organizations/${tenantBOrgId}/ai-settings` },
      { method: 'put', url: `/api/v1/organizations/${tenantBOrgId}/ai-settings`, body: { aiEnabled: false } },
      { method: 'get', url: `/api/v1/organizations/${tenantBOrgId}/reminder-defaults` },
      { method: 'put', url: `/api/v1/organizations/${tenantBOrgId}/reminder-defaults`, body: { maxDailyPerSigner: 1 } },
      { method: 'get', url: `/api/v1/organizations/${tenantBOrgId}/storage-settings` },
      { method: 'put', url: `/api/v1/organizations/${tenantBOrgId}/storage-settings`, body: { purgeRetentionDays: 30 } },
      { method: 'delete', url: `/api/v1/auth/sessions/${sessionBId}` },
    ];

    const idorFailures: string[] = [];
    for (const target of idorTargets) {
      const res = await sendWithActor(target.method.toUpperCase(), target.url, ownerA, { body: target.body });
      if (res.status !== 404) {
        idorFailures.push(`[IDOR] ${target.method.toUpperCase()} ${target.url} expected 404, got ${res.status} (${JSON.stringify(res.body)})`);
      }
    }
    expect(idorFailures, `IDOR isolation gaps:\n${idorFailures.join('\n')}`).toEqual([]);

    // 2. Mass assignment / over-posting protection checks
    // 2a. User registration cannot force role, isEmailVerified=true, or passwordHash
    const overpostEmail = uniqueEmail('overpost');
    const regOverpost = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        email: overpostEmail,
        password: 'ValidPassword!2026',
        firstName: 'Mass',
        lastName: 'Assign',
        isEmailVerified: true,
        role: 'OWNER',
        authProvider: 'ADMIN',
      });
    expect([201, 400]).toContain(regOverpost.status);
    if (regOverpost.status === 201) {
      const createdUser = await prisma.user.findUnique({ where: { email: overpostEmail } });
      expect(createdUser?.isEmailVerified).toBe(false);
      await prisma.organizationMember.deleteMany({ where: { userId: createdUser!.id } });
      await prisma.userProfile.deleteMany({ where: { userId: createdUser!.id } });
      await prisma.user.delete({ where: { id: createdUser!.id } });
    }

    // 2b. Profile update cannot change userId, role, or email verification
    await sendWithActor('PUT', '/api/v1/users/profile', memberOwnerA, {
      body: {
        displayName: 'Updated Display',
        userId: ownerA.userId,
        role: 'OWNER',
        isEmailVerified: false,
      },
    });
    const refreshedMember = await prisma.organizationMember.findUniqueOrThrow({
      where: { uq_org_user: { organizationId: tenantAOrgId, userId: memberOwnerA.userId } },
    });
    expect(refreshedMember.role).toBe('MEMBER');

    // 2c. Agreement creation/update cannot override organizationId, creatorId, status=COMPLETED, or rowVersion=999
    const createOverpost = await sendWithActor('POST', '/api/v1/agreements', memberOwnerA, {
      body: {
        title: 'Overpost Draft Test',
        organizationId: tenantBOrgId,
        creatorId: ownerB.userId,
        status: 'COMPLETED',
        rowVersion: 999,
      },
    });
    if (createOverpost.status === 201) {
      const createdId = createOverpost.body.data.id;
      agreementIdsToCleanup.push(createdId);
      const dbCreated = await prisma.agreement.findUniqueOrThrow({ where: { id: createdId } });
      expect(dbCreated.organizationId).toBe(tenantAOrgId);
      expect(dbCreated.creatorId).toBe(memberOwnerA.userId);
      expect(dbCreated.status).toBe('DRAFT');
      expect(dbCreated.rowVersion).toBe(1);
    } else {
      expect(createOverpost.status).toBe(400);
    }
  });

  it('11B.4 Public signing portal enforces generic errors, zero cookie reliance, X-Requested-With, rate limits, and zero token leaks', async () => {
    // 1. Unknown and revoked tokens return completely indistinguishable 404/generic response;
    // valid-token expiry returns generic 410 INVITATION_EXPIRED (verified by Phase 7 UX & 2j)
    const [unknownRes, expiredRes, revokedRes] = await Promise.all([
      request(app).post('/api/v1/signing/open').set('X-Requested-With', 'XMLHttpRequest').send({ token: 'unknown-' + '0'.repeat(48) }),
      request(app).post('/api/v1/signing/open').set('X-Requested-With', 'XMLHttpRequest').send({ token: rawSigningTokenExpired }),
      request(app).post('/api/v1/signing/open').set('X-Requested-With', 'XMLHttpRequest').send({ token: rawSigningTokenRevoked }),
    ]);
    expect(unknownRes.status).toBe(404);
    expect(revokedRes.status).toBe(unknownRes.status);
    expect(revokedRes.body?.error?.code).toBe(unknownRes.body?.error?.code);
    expect(revokedRes.body?.error?.message).toBe(unknownRes.body?.error?.message);
    expect(expiredRes.status).toBe(410);
    expect(expiredRes.body?.error?.code).toBe('INVITATION_EXPIRED');

    // 2. Missing X-Requested-With blocked with 403
    const noHdr = await request(app)
      .post('/api/v1/signing/open')
      .send({ token: rawSigningTokenActive, accessCode: '884422' });
    expect(noHdr.status).toBe(403);

    // 3. Valid public token succeeds cleanly WITHOUT session cookies and leaks zero sensitive tokens/hashes
    const openValid = await request(app)
      .post('/api/v1/signing/open')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: rawSigningTokenActive, accessCode: '884422' });
    expect(openValid.status).toBe(200);
    const bodyText = JSON.stringify(openValid.body);
    expect(bodyText).not.toContain(rawSigningTokenActive);
    expect(bodyText).not.toContain('884422');
    expect(bodyText).not.toContain('tokenHash');
    expect(bodyText).not.toContain('accessCodeHash');
    expect(bodyText).not.toContain('storageKey');

    // 4. Rate limit enforced per-token under test-rate-limit flag
    const rateToken = crypto.randomBytes(24).toString('hex');
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) {
      const rl = await request(app)
        .post('/api/v1/signing/open')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('X-Test-Rate-Limit', 'true')
        .send({ token: rateToken });
      statuses.push(rl.status);
    }
    expect(statuses).toContain(429);
    expect(env.REDIS_KEY_PREFIX).toBeTruthy();
    if (redis.status === 'ready') {
      expect(redis.options.db).toBe(1);
    }
  });
});
