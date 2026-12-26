import { describe, it, expect, afterAll, vi } from 'vitest';
import crypto from 'node:crypto';
import { prisma } from '../../src/config/db.js';
import { pdfGenerationQueue } from '../../src/queues/index.js';
import { authService } from '../../src/services/auth.service.js';
import { signingService } from '../../src/services/signing.service.js';
import { collaborationService } from '../../src/services/collaboration.service.js';
import { agreementService } from '../../src/services/agreement.service.js';
import { loginLockoutService } from '../../src/services/lockout.service.js';
import { createTestTenantUser, uniqueEmail } from '../helpers/factories.js';
import { deleteTestAgreementsByIds as cleanAgreements } from '../helpers/poll.js';

describe('Section 11.5 — AuthService & SigningService Close-Out Branch Coverage', () => {
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const agreementIds: string[] = [];

  afterAll(async () => {
    await cleanAgreements(agreementIds);
    if (orgIds.length > 0) {
      await prisma.notification.deleteMany({ where: { organizationId: { in: orgIds } } });
      await prisma.reminder.deleteMany({ where: { organizationId: { in: orgIds } } });
      await prisma.organizationMember.deleteMany({ where: { organizationId: { in: orgIds } } });
      await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    }
    if (userIds.length > 0) {
      await prisma.userSession.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.userProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  });

  it('covers authService register slug fallback, login default IP/lockout, refreshToken edge cases, forgot/reset/verify/getMe errors', async () => {
    const email = uniqueEmail('authcov');
    const password = 'StrongPassword!2026';

    // 1. Register with punctuation-only organizationName falls back to workspace-... slug
    const reg = await authService.register({
      email,
      password,
      firstName: 'Auth',
      lastName: 'Cov',
      organizationName: '!!!',
    });
    expect(reg.message).toContain('verification link');

    const createdUser = await prisma.user.findUniqueOrThrow({
      where: { email },
      include: { memberships: { include: { organization: true } } },
    });
    userIds.push(createdUser.id);
    orgIds.push(createdUser.memberships[0].organizationId);
    expect(createdUser.memberships[0].organization.slug).toMatch(/^workspace-[a-f0-9]{6}$/);

    // Duplicate registration returns anti-enumeration message
    const dupReg = await authService.register({
      email,
      password,
      firstName: 'Auth',
      lastName: 'Cov',
    });
    expect(dupReg.message).toContain('verification link');

    // Resend verification for unverified user issues fresh token hash
    const resendUnverified = await authService.resendVerification(email);
    expect(resendUnverified.message).toContain('verification link');
    const updatedTokenUser = await prisma.user.findUniqueOrThrow({ where: { id: createdUser.id } });
    expect(updatedTokenUser.verificationTokenHash).not.toBe(createdUser.verificationTokenHash);

    // Mark user verified for login/refresh tests
    await prisma.user.update({ where: { id: createdUser.id }, data: { isEmailVerified: true } });

    // Resend verification for already-verified or unknown email returns generic success
    const resendVerified = await authService.resendVerification(email);
    expect(resendVerified.message).toContain('verification link');
    const resendUnknown = await authService.resendVerification(uniqueEmail('nobody'));
    expect(resendUnknown.message).toContain('verification link');

    // 2. Refresh token edge errors: empty, nonexistent, expired session, locked user
    await expect(authService.refreshToken('')).rejects.toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED' });
    await expect(authService.refreshToken('nonexistent-refresh-tok')).rejects.toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });

    // Real login with omitted ipAddress/userAgent hits fallback '127.0.0.1'
    const sessionLogin = await authService.login({ email, password });
    expect(sessionLogin.accessToken).toBeTruthy();

    // Force session expiration and verify 401
    const expiredRaw = 'expired-refresh-' + crypto.randomBytes(16).toString('hex');
    const expiredHash = crypto.createHash('sha256').update(expiredRaw).digest('hex');
    await prisma.userSession.create({
      data: {
        userId: createdUser.id,
        refreshTokenHash: expiredHash,
        familyId: crypto.randomUUID(),
        expiresAt: new Date(Date.now() - 60_000),
        isRevoked: false,
      },
    });
    await expect(authService.refreshToken(expiredRaw)).rejects.toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED' });

    // Force user lockedUntil and verify refreshToken returns 423 ACCOUNT_LOCKED
    await prisma.user.update({
      where: { id: createdUser.id },
      data: { lockedUntil: new Date(Date.now() + 120_000) },
    });
    await expect(authService.refreshToken(sessionLogin.refreshToken)).rejects.toMatchObject({
      statusCode: 423,
      code: 'ACCOUNT_LOCKED',
    });
    await prisma.user.update({ where: { id: createdUser.id }, data: { lockedUntil: null } });

    // 3. Unknown user login triggers dummyPasswordVerify and hits IP+email lockout (429 TOO_MANY_ATTEMPTS)
    const unknownEmail = uniqueEmail('ghost');
    const testIp = '10.99.88.77';
    await loginLockoutService.resetAttempts(testIp, unknownEmail);
    for (let i = 0; i < 4; i++) {
      await expect(authService.login({ email: unknownEmail, password }, undefined, testIp)).rejects.toMatchObject({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
      });
    }
    // 5th failed attempt triggers lockout immediately
    await expect(authService.login({ email: unknownEmail, password }, undefined, testIp)).rejects.toMatchObject({
      statusCode: 429,
      code: 'TOO_MANY_ATTEMPTS',
    });
    // Subsequent call blocked upfront by isLocked()
    await expect(authService.login({ email: unknownEmail, password }, undefined, testIp)).rejects.toMatchObject({
      statusCode: 429,
      code: 'TOO_MANY_ATTEMPTS',
    });
    await loginLockoutService.resetAttempts(testIp, unknownEmail);

    // 4. forgotPassword unknown email (dummyPasswordVerify), resetPassword invalid token, getMe unknown user
    const forgotGhost = await authService.forgotPassword(unknownEmail);
    expect(forgotGhost.message).toContain('password reset instructions');
    await expect(
      authService.resetPassword({ token: 'invalid-reset-tok', password: 'NewPassword!2026' }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_OR_EXPIRED_TOKEN' });
    await expect(authService.getMe('00000000-0000-4000-8000-000000000999')).rejects.toMatchObject({
      statusCode: 404,
      code: 'USER_NOT_FOUND',
    });
  });

  it('covers signingService empty-token, sequential waiting, consent, hash mismatch, already-signed, review CHANGES_REQUESTED, and expiry paths', async () => {
    const tenant = await createTestTenantUser();
    orgIds.push(tenant.organization.id);
    userIds.push(tenant.user.id);

    const cat = await prisma.agreementCategory.findFirstOrThrow({
      where: { organizationId: null, isSystemDefault: true },
    });

    // Empty-token defensive 404 INVALID_LINK checks across all public portal methods
    await expect(signingService.openSigningSession({ token: '' })).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });
    await expect(signingService.recordConsent({ token: '' })).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });
    await expect(
      signingService.executeSigning({ token: '', signatureType: 'TYPED', typedName: 'No Token' }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });
    await expect(signingService.declineSigning({ token: '', reason: 'Valid reason' })).rejects.toMatchObject({
      statusCode: 404,
      code: 'INVALID_LINK',
    });
    await expect(signingService.submitReview({ token: '', decision: 'APPROVED' })).rejects.toMatchObject({
      statusCode: 404,
      code: 'INVALID_LINK',
    });
    await expect(signingService.getDownloadUrl('')).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });
    await expect(
      signingService.getAttachmentDownloadUrl('', '00000000-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });

    // Create sequential 2-signer + 1-reviewer agreement
    const createdAgRes = await agreementService.createAgreement(
      tenant.organization.id,
      tenant.user.id,
      'OWNER',
      tenant.user.fullName,
      tenant.user.email,
      {
        title: 'Coverage Sequential & Review Agreement',
        categoryId: cat.id,
        signingOrder: 'SEQUENTIAL',
        clauses: [{ title: 'Scope', content: '<p>Scope body</p>', sectionNumber: '1.1', isStandardClause: true, isMandatory: true, displayOrder: 1 }],
        parties: [
          { name: 'Signer One', email: uniqueEmail('s1'), partyType: 'COUNTERPARTY', role: 'SIGNER', signingSequence: 1 },
          { name: 'Signer Two', email: uniqueEmail('s2'), partyType: 'COUNTERPARTY', role: 'SIGNER', signingSequence: 2 },
          { name: 'Reviewer One', email: uniqueEmail('rev'), partyType: 'COUNTERPARTY', role: 'REVIEWER', signingSequence: 1 },
        ],
      },
    );
    const ag = createdAgRes.agreement as any;
    agreementIds.push(ag.id);

    const s1Party = ag.parties.find((p: any) => p.role === 'SIGNER' && p.signingSequence === 1)!;
    const s2Party = ag.parties.find((p: any) => p.role === 'SIGNER' && p.signingSequence === 2)!;
    const revParty = ag.parties.find((p: any) => p.role === 'REVIEWER')!;

    await collaborationService.sendAgreementForSignature(
      tenant.organization.id,
      tenant.user.id,
      'OWNER',
      tenant.user.fullName,
      tenant.user.email,
      ag.id,
      { expiresInDays: 7, accessCodes: { [s1Party.id]: '999999' } },
    );

    // Assign deterministic known raw tokens to test service validation/sequence paths directly
    const tok1 = 'cov-tok-1-' + crypto.randomBytes(12).toString('hex');
    const tok2 = 'cov-tok-2-' + crypto.randomBytes(12).toString('hex');
    const tokRev = 'cov-tok-rev-' + crypto.randomBytes(12).toString('hex');
    await prisma.signatureRequest.updateMany({
      where: { agreementPartyId: s1Party.id },
      data: { invitationTokenHash: signingService.hashToken(tok1) },
    });
    await prisma.signatureRequest.updateMany({
      where: { agreementPartyId: s2Party.id },
      data: { invitationTokenHash: signingService.hashToken(tok2) },
    });
    await prisma.signatureRequest.updateMany({
      where: { agreementPartyId: revParty.id },
      data: { invitationTokenHash: signingService.hashToken(tokRev) },
    });

    // Sequential waiting: Signer 2 opening before Signer 1 gets 409 WAITING_FOR_PREVIOUS_SIGNER
    await expect(signingService.openSigningSession({ token: tok2 })).rejects.toMatchObject({
      statusCode: 409,
      code: 'WAITING_FOR_PREVIOUS_SIGNER',
    });

    // Attachment download before access code / consent gets 401
    await expect(
      signingService.getAttachmentDownloadUrl(tok1, '00000000-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({ statusCode: 401 });

    // Input validation guards on executeSigning & declineSigning & getDownloadUrl
    await expect(
      signingService.executeSigning({ token: tok1, signatureType: 'TYPED', typedName: 'A' }),
    ).rejects.toMatchObject({ statusCode: 422, code: 'VALIDATION_ERROR' });
    await expect(signingService.executeSigning({ token: tok1, signatureType: 'DRAWN' })).rejects.toMatchObject({
      statusCode: 422,
      code: 'VALIDATION_ERROR',
    });
    await expect(signingService.declineSigning({ token: tok1, reason: 'no' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(signingService.getDownloadUrl(tok1)).rejects.toMatchObject({ statusCode: 400 });

    // executeSigning without consent -> 422 CONSENT_REQUIRED
    await signingService.openSigningSession({ token: tok1, accessCode: '999999' });
    await expect(
      signingService.executeSigning({ token: tok1, signatureType: 'TYPED', typedName: 'Signer One' }),
    ).rejects.toMatchObject({ statusCode: 422, code: 'CONSENT_REQUIRED' });

    // Consent granted -> executeSigning with mismatched documentHash -> 409 DOCUMENT_HASH_MISMATCH
    await signingService.recordConsent({ token: tok1 });
    await expect(
      signingService.executeSigning({
        token: tok1,
        signatureType: 'TYPED',
        typedName: 'Signer One',
        documentHash: '0'.repeat(64),
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'DOCUMENT_HASH_MISMATCH' });

    // Non-reviewer calling submitReview -> 400; reviewer requesting changes with short comment -> 400
    await expect(signingService.submitReview({ token: tok1, decision: 'APPROVED' })).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      signingService.submitReview({ token: tokRev, decision: 'CHANGES_REQUESTED', comment: 'bad' }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Valid sequential Signer 1 signs cleanly, then duplicate consent/sign/decline -> 409 ALREADY_SIGNED
    const signed1 = await signingService.executeSigning({
      token: tok1,
      signatureType: 'TYPED',
      typedName: 'Signer One',
    });
    expect(signed1.status).toBe('PARTIALLY_SIGNED');
    await expect(signingService.recordConsent({ token: tok1 })).rejects.toMatchObject({ statusCode: 409, code: 'ALREADY_SIGNED' });
    await expect(
      signingService.executeSigning({ token: tok1, signatureType: 'TYPED', typedName: 'Signer One' }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'ALREADY_SIGNED' });
    await expect(signingService.declineSigning({ token: tok1, reason: 'Too late reason' })).rejects.toMatchObject({
      statusCode: 409,
      code: 'ALREADY_SIGNED',
    });

    // Simulated COMPLETED without EXECUTED_PDF READY triggers 409 DOCUMENT_FINALIZING
    await prisma.agreement.update({ where: { id: ag.id }, data: { status: 'COMPLETED' } });
    await expect(signingService.getDownloadUrl(tok1)).rejects.toMatchObject({ statusCode: 409, code: 'DOCUMENT_FINALIZING' });
    await prisma.agreement.update({ where: { id: ag.id }, data: { status: 'PARTIALLY_SIGNED' } });

    // Reviewer CHANGES_REQUESTED transitions agreement back to DRAFT & logs review response
    const reviewRes = await signingService.submitReview({
      token: tokRev,
      decision: 'CHANGES_REQUESTED',
      comment: 'Please clarify indemnification cap in section 1.1',
    });
    expect(reviewRes).toEqual({ success: true, decision: 'CHANGES_REQUESTED' });
    const postReviewAg = await prisma.agreement.findUniqueOrThrow({ where: { id: ag.id } });
    expect(postReviewAg.status).toBe('DRAFT');

    // Lazy expiration & DECLINED branch coverage on openSigningSession + executeSigning + recordConsent + getAttachmentDownloadUrl
    const agExpRes = await agreementService.createAgreement(
      tenant.organization.id,
      tenant.user.id,
      'OWNER',
      tenant.user.fullName,
      tenant.user.email,
      {
        title: 'Coverage Lazy Expiry & Decline',
        categoryId: cat.id,
        signingOrder: 'PARALLEL',
        clauses: [{ title: 'Term', content: '<p>Term body</p>', sectionNumber: '1.1', isStandardClause: true, isMandatory: true, displayOrder: 1 }],
        parties: [{ name: 'Single Signer', email: uniqueEmail('exp'), partyType: 'COUNTERPARTY', role: 'SIGNER', signingSequence: 1 }],
      },
    );
    const agExp = agExpRes.agreement as any;
    agreementIds.push(agExp.id);
    await collaborationService.sendAgreementForSignature(
      tenant.organization.id,
      tenant.user.id,
      'OWNER',
      tenant.user.fullName,
      tenant.user.email,
      agExp.id,
      { expiresInDays: 1 },
    );
    const expReq = await prisma.signatureRequest.findFirstOrThrow({ where: { agreementId: agExp.id } });
    const tokExp = 'cov-tok-exp-' + crypto.randomBytes(12).toString('hex');
    await prisma.signatureRequest.update({
      where: { id: expReq.id },
      data: {
        invitationTokenHash: signingService.hashToken(tokExp),
        tokenExpiresAt: new Date(Date.now() - 60_000),
      },
    });

    await expect(signingService.openSigningSession({ token: tokExp })).rejects.toMatchObject({
      statusCode: 410,
      code: 'INVITATION_EXPIRED',
    });
    const expiredAg = await prisma.agreement.findUniqueOrThrow({ where: { id: agExp.id } });
    expect(expiredAg.status).toBe('EXPIRED');

    await expect(signingService.recordConsent({ token: tokExp })).rejects.toMatchObject({
      statusCode: 410,
      code: 'INVITATION_EXPIRED',
    });
    await expect(
      signingService.executeSigning({ token: tokExp, signatureType: 'TYPED', typedName: 'Single Signer' }),
    ).rejects.toMatchObject({ statusCode: 410, code: 'INVITATION_INVALID' });
    await expect(
      signingService.getAttachmentDownloadUrl(tokExp, '00000000-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });

    // Declined link re-open -> 410 INVITATION_DECLINED
    await prisma.signatureRequest.update({ where: { id: expReq.id }, data: { status: 'DECLINED', tokenExpiresAt: new Date(Date.now() + 86_400_000) } });
    await prisma.agreement.update({ where: { id: agExp.id }, data: { status: 'REJECTED' } });
    await expect(signingService.openSigningSession({ token: tokExp })).rejects.toMatchObject({
      statusCode: 410,
      code: 'INVITATION_DECLINED',
    });

    // Nonexistent token 404 INVALID_LINK across recordConsent, executeSigning, declineSigning, submitReview, getDownloadUrl, getAttachmentDownloadUrl
    const ghostTok = 'ghost-' + crypto.randomBytes(12).toString('hex');
    await expect(signingService.recordConsent({ token: ghostTok })).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });
    await expect(
      signingService.executeSigning({ token: ghostTok, signatureType: 'TYPED', typedName: 'Ghost' }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });
    await expect(signingService.declineSigning({ token: ghostTok, reason: 'Ghost decline reason' })).rejects.toMatchObject({
      statusCode: 404,
      code: 'INVALID_LINK',
    });
    await expect(signingService.submitReview({ token: ghostTok, decision: 'APPROVED' })).rejects.toMatchObject({
      statusCode: 404,
      code: 'INVALID_LINK',
    });
    await expect(signingService.getDownloadUrl(ghostTok)).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });
    await expect(
      signingService.getAttachmentDownloadUrl(ghostTok, '00000000-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({ statusCode: 404, code: 'INVALID_LINK' });

    // Execute signing when agreement was cancelled after consent -> 410 AGREEMENT_UNAVAILABLE
    await prisma.signatureRequest.update({
      where: { id: expReq.id },
      data: { status: 'CONSENTED', consentedAt: new Date(), tokenExpiresAt: new Date(Date.now() + 86_400_000) },
    });
    await prisma.agreement.update({ where: { id: agExp.id }, data: { status: 'CANCELLED' } });
    await expect(
      signingService.executeSigning({ token: tokExp, signatureType: 'TYPED', typedName: 'Cancelled Signer' }),
    ).rejects.toMatchObject({ statusCode: 410, code: 'AGREEMENT_UNAVAILABLE' });

    // Complete an agreement via executeSigning when pdfGenerationQueue.add fails (logs error, still completes) + openSigningSession on COMPLETED
    const agCompRes = await agreementService.createAgreement(
      tenant.organization.id,
      tenant.user.id,
      'OWNER',
      tenant.user.fullName,
      tenant.user.email,
      {
        title: 'Coverage Completed & Reviewer Approve Agreement',
        categoryId: cat.id,
        signingOrder: 'PARALLEL',
        clauses: [{ title: 'Clause', content: '<p>Clause</p>', sectionNumber: '1.0', isStandardClause: true, isMandatory: true, displayOrder: 1 }],
        parties: [
          { name: 'Final Signer', email: uniqueEmail('fsig'), partyType: 'COUNTERPARTY', role: 'SIGNER', signingSequence: 1 },
          { name: 'Reviewer Two', email: uniqueEmail('rev2'), partyType: 'COUNTERPARTY', role: 'REVIEWER', signingSequence: 1 },
        ],
      },
    );
    const agComp = agCompRes.agreement as any;
    agreementIds.push(agComp.id);
    const fSigParty = agComp.parties.find((p: any) => p.role === 'SIGNER')!;
    const rev2Party = agComp.parties.find((p: any) => p.role === 'REVIEWER')!;

    await collaborationService.sendAgreementForSignature(
      tenant.organization.id,
      tenant.user.id,
      'OWNER',
      tenant.user.fullName,
      tenant.user.email,
      agComp.id,
      { expiresInDays: 7 },
    );

    const tokFinal = 'cov-final-' + crypto.randomBytes(12).toString('hex');
    const tokRev2 = 'cov-rev2-' + crypto.randomBytes(12).toString('hex');
    await prisma.signatureRequest.updateMany({
      where: { agreementPartyId: fSigParty.id },
      data: { invitationTokenHash: signingService.hashToken(tokFinal) },
    });
    await prisma.signatureRequest.updateMany({
      where: { agreementPartyId: rev2Party.id },
      data: { invitationTokenHash: signingService.hashToken(tokRev2) },
    });

    // Reviewer APPROVED without comment and then with comment (upsert branch)
    const revNoComment = await signingService.submitReview({ token: tokRev2, decision: 'APPROVED' });
    expect(revNoComment).toEqual({ success: true, decision: 'APPROVED' });
    const revWithComment = await signingService.submitReview({
      token: tokRev2,
      decision: 'APPROVED',
      comment: 'All terms verified.',
    });
    expect(revWithComment).toEqual({ success: true, decision: 'APPROVED' });

    // Consent and execute final signature while pdfGenerationQueue.add fails transiently
    await signingService.recordConsent({ token: tokFinal });
    const queueSpy = vi.spyOn(pdfGenerationQueue, 'add').mockRejectedValueOnce(new Error('Redis queue hiccup'));
    try {
      const compRes = await signingService.executeSigning({
        token: tokFinal,
        signatureType: 'TYPED',
        typedName: 'Final Signer',
      });
      expect(compRes.status).toBe('COMPLETED');
    } finally {
      queueSpy.mockRestore();
    }

    // Re-opening COMPLETED signing session returns finalizingDocument: true
    const reopened = await signingService.openSigningSession({ token: tokFinal });
    expect(reopened.requiresAccessCode).toBe(false);
    expect((reopened as any).status).toBe('COMPLETED');
    expect((reopened as any).finalizingDocument).toBe(true);
  });
});
