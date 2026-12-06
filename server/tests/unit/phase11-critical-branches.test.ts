import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { prisma } from '../../src/config/db.js';
import {
  authenticate,
  requireVerifiedEmail,
  requireOrgMember,
  requireRole,
} from '../../src/api/middlewares/auth.middleware.js';
import { signAccessToken } from '../../src/utils/crypto.util.js';
import { sanitizeHtml } from '../../src/utils/sanitize.js';
import { sanitizeRelativeLinkPath } from '../../src/constants/notification-events.js';
import { stripHtmlToText } from '../../src/services/ai/redactor.js';
import { auditService } from '../../src/services/audit.service.js';
import { redactText, sanitizeTitleText } from '../../src/services/ai/redactor.js';
import { canManageMemberRole, hasMinimumRole } from '../../src/constants/permissions.js';
import { clearAuthCookies, setAuthCookies } from '../../src/utils/cookie.util.js';
import { verifyPassword, validatePassword } from '../../src/utils/password.util.js';
import {
  reencodeImageFile,
  validateAndSanitizeFilename,
  validateMagicHeaderEarly,
  validatePdfSafety,
  validatePlainTextSafety,
} from '../../src/utils/file-validator.js';
import { createTestAgreement, createTestTenantUser } from '../helpers/factories.js';

describe('Phase 11A.3 — Critical Module Branch & Edge Coverage', () => {
  const createdTenantOrgIds: string[] = [];
  const createdUserIds: string[] = [];
  const tempDirs: string[] = [];

  beforeAll(() => {
    // Baseline setup
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    for (const dir of tempDirs) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
    if (createdTenantOrgIds.length > 0) {
      await prisma.auditEvent.deleteMany({ where: { agreement: { organizationId: { in: createdTenantOrgIds } } } });
      await prisma.agreement.deleteMany({ where: { organizationId: { in: createdTenantOrgIds } } });
      await prisma.organizationMember.deleteMany({ where: { organizationId: { in: createdTenantOrgIds } } });
      await prisma.organization.deleteMany({ where: { id: { in: createdTenantOrgIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.userProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  });

  it('covers permissions hierarchy fallbacks and role-management branches', () => {
    expect(hasMinimumRole('OWNER', 'VIEWER')).toBe(true);
    expect(hasMinimumRole('VIEWER', 'ADMIN')).toBe(false);
    expect(hasMinimumRole('UNKNOWN_ROLE', 'VIEWER')).toBe(false);
    expect(hasMinimumRole('OWNER', 'NONEXISTENT' as any)).toBe(false);

    expect(canManageMemberRole('OWNER', 'ADMIN', 'OWNER')).toBe(true);
    expect(canManageMemberRole('ADMIN', 'OWNER')).toBe(false);
    expect(canManageMemberRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canManageMemberRole('ADMIN', 'MEMBER', 'OWNER')).toBe(false);
    expect(canManageMemberRole('ADMIN', 'MEMBER', 'ADMIN')).toBe(false);
    expect(canManageMemberRole('ADMIN', 'VIEWER', 'MEMBER')).toBe(true);
    expect(canManageMemberRole('MEMBER', 'VIEWER')).toBe(false);
  });

  it('covers AI redactor empty inputs, HTML stripping, labeled govt IDs, and title truncation', () => {
    expect(redactText('')).toEqual({
      redactedText: '',
      counts: { emails: 0, phones: 0, govtIds: 0 },
    });

    const dirty =
      '<p>Contact legal@acme.io, +1 415 555 0144, Passport No: Z998877, SSN: 123-45-6789.</p>';
    const redacted = redactText(dirty);
    expect(redacted.counts).toEqual({ emails: 1, phones: 1, govtIds: 2 });
    expect(redacted.redactedText).toContain('[REDACTED_EMAIL]');
    expect(redacted.redactedText).toContain('[REDACTED_PHONE]');
    expect(redacted.redactedText).toContain('[REDACTED_GOV_ID]');

    expect(sanitizeTitleText('')).toBe('Agreement AI Session');
    expect(sanitizeTitleText('   <b>  </b> \n\t ')).toBe('Agreement AI Session');
    const longTitle = sanitizeTitleText('A'.repeat(120), 20);
    expect(longTitle.length).toBeLessThanOrEqual(20);
    expect(longTitle.endsWith('...')).toBe(true);
  });

  it('covers password verification malformed hash fallback and common-password branches', async () => {
    expect(await verifyPassword('not-a-valid-argon2-hash', 'anything')).toBe(false);
    expect(validatePassword('short')).toMatchObject({ valid: false });
    expect(validatePassword('password123')).toMatchObject({ valid: false });
    expect(validatePassword('StrongUniquePassphrase!2026')).toEqual({ valid: true });
  });

  it('covers cookie utility setAuthCookies and clearAuthCookies branches', () => {
    const calls: Array<{ op: string; name: string; opts?: any }> = [];
    const mockRes = {
      cookie: (name: string, _val: string, opts: any) => calls.push({ op: 'set', name, opts }),
      clearCookie: (name: string, opts: any) => calls.push({ op: 'clear', name, opts }),
    } as any;

    setAuthCookies(mockRes, 'acc', 'ref', 'csrf');
    clearAuthCookies(mockRes);

    expect(calls.filter((c) => c.op === 'set').map((c) => c.name)).toEqual([
      'access_token',
      'refresh_token',
      'csrf_token',
    ]);
    expect(calls.filter((c) => c.op === 'clear').map((c) => c.name)).toEqual([
      'access_token',
      'refresh_token',
      'csrf_token',
    ]);
  });

  it('covers auditService verifyChain empty agreement & genesis previousEventHash mismatch branches', async () => {
    const tenant = await createTestTenantUser();
    createdTenantOrgIds.push(tenant.organization.id);
    createdUserIds.push(tenant.user.id);

    const agEmpty = await createTestAgreement({
      organizationId: tenant.organization.id,
      creatorId: tenant.user.id,
    });
    const emptyCheck = await auditService.verifyChain(agEmpty.id);
    expect(emptyCheck).toEqual({ isValid: true, eventCount: 0 });

    const agBadGenesis = await createTestAgreement({
      organizationId: tenant.organization.id,
      creatorId: tenant.user.id,
    });
    await prisma.auditEvent.create({
      data: {
        agreementId: agBadGenesis.id,
        seq: 1,
        actorType: 'USER',
        actorId: tenant.user.id,
        actorName: tenant.user.fullName,
        actorEmail: tenant.user.email,
        eventType: 'AGREEMENT_CREATED',
        eventHash: 'a'.repeat(64),
        previousEventHash: 'b'.repeat(64),
        payload: { title: agBadGenesis.title },
      },
    });
    const badGenesisCheck = await auditService.verifyChain(agBadGenesis.id);
    expect(badGenesisCheck.isValid).toBe(false);
    expect(badGenesisCheck.reason).toContain('Genesis hash mismatch');
  });

  it('covers file-validator edge branches (empty/RTL/SVG/oversized/corrupt images)', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'a2m-val-'));
    tempDirs.push(dir);

    expect(() => validateAndSanitizeFilename('../\u202Eevil.exe', 'text/plain')).toThrow();
    expect(() => validateMagicHeaderEarly(Buffer.alloc(0), 'application/pdf')).toThrow();
    expect(() => validateMagicHeaderEarly(Buffer.from('<html><script>alert(1)</script></html>'), 'text/plain')).toThrow();

    const badImg = path.join(dir, 'corrupt.png');
    await fs.writeFile(badImg, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]));
    await expect(reencodeImageFile(badImg, path.join(dir, 'out.png'), 'image/png')).rejects.toThrow();

    // PNG claiming JPEG MIME
    const realPng = path.join(dir, 'real.png');
    await sharp({ create: { width: 10, height: 10, channels: 3, background: '#112233' } })
      .png()
      .toFile(realPng);
    await expect(reencodeImageFile(realPng, path.join(dir, 'out.jpg'), 'image/jpeg')).rejects.toThrow(
      /do not match declared type/i,
    );

    // Oversized image dimensions guard (> 8192)
    const widePng = path.join(dir, 'wide.png');
    await sharp({ create: { width: 8200, height: 2, channels: 3, background: '#112233' } })
      .png()
      .toFile(widePng);
    await expect(reencodeImageFile(widePng, path.join(dir, 'out-wide.png'), 'image/png')).rejects.toThrow(
      /dimensions exceed maximum/i,
    );

    // Clean plain text & clean minimal PDF branches
    const txtPath = path.join(dir, 'clean.txt');
    await fs.writeFile(txtPath, 'Standard service obligations and payment schedule.');
    await expect(validatePlainTextSafety(txtPath)).resolves.toBeUndefined();

    const badPdfPath = path.join(dir, 'launch.pdf');
    await fs.writeFile(badPdfPath, Buffer.from('%PDF-1.7\n1 0 obj<< /Launch (cmd.exe) >>endobj'));
    await expect(validatePdfSafety(badPdfPath)).rejects.toThrow();
  });

  it('covers auth.middleware authenticate, requireVerifiedEmail, requireOrgMember, and requireRole branches', async () => {
    const makeRes = () => {
      const res: any = { statusCode: 200, body: null };
      res.status = vi.fn((code: number) => {
        res.statusCode = code;
        return res;
      });
      res.json = vi.fn((payload: any) => {
        res.body = payload;
        return res;
      });
      return res;
    };

    const sessionId = '00000000-0000-4000-8000-000000000111';
    const userId = '00000000-0000-4000-8000-000000000222';
    const validToken = signAccessToken({ userId, email: 'mw@example.test', sessionId });

    // 1. Deleted user after token issuance -> 401 User not found
    vi.spyOn(prisma.userSession, 'findUnique').mockResolvedValueOnce({
      id: sessionId,
      userId,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 60_000),
    } as any);
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null);
    const resMissingUser = makeRes();
    const next1 = vi.fn();
    await authenticate({ cookies: { access_token: validToken } } as any, resMissingUser, next1);
    expect(resMissingUser.statusCode).toBe(401);
    expect(resMissingUser.body?.error?.message).toContain('User not found');
    expect(next1).not.toHaveBeenCalled();

    // 2. Locked user in DB -> 423 ACCOUNT_LOCKED
    vi.spyOn(prisma.userSession, 'findUnique').mockResolvedValueOnce({
      id: sessionId,
      userId,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 60_000),
    } as any);
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: userId,
      email: 'mw@example.test',
      isEmailVerified: true,
      lockedUntil: new Date(Date.now() + 120_000),
    } as any);
    const resLocked = makeRes();
    const next2 = vi.fn();
    await authenticate({ cookies: { access_token: validToken } } as any, resLocked, next2);
    expect(resLocked.statusCode).toBe(423);
    expect(resLocked.body?.error?.code).toBe('ACCOUNT_LOCKED');
    expect(next2).not.toHaveBeenCalled();

    // 3. requireVerifiedEmail -> 403 EMAIL_NOT_VERIFIED and next() when verified
    const resUnver = makeRes();
    const nextUnver = vi.fn();
    requireVerifiedEmail({ user: { isEmailVerified: false } } as any, resUnver, nextUnver);
    expect(resUnver.statusCode).toBe(403);
    expect(resUnver.body?.error?.code).toBe('EMAIL_NOT_VERIFIED');
    requireVerifiedEmail({ user: { isEmailVerified: true } } as any, makeRes(), nextUnver);
    expect(nextUnver).toHaveBeenCalledTimes(1);

    // 4. requireOrgMember: missing req.user -> 401
    const resNoUser = makeRes();
    await requireOrgMember({ headers: {} } as any, resNoUser, vi.fn());
    expect(resNoUser.statusCode).toBe(401);

    // 5. requireOrgMember: malformed x-organization-id -> 400
    const resBadUuid = makeRes();
    await requireOrgMember({ user: { id: userId }, headers: { 'x-organization-id': 'not-a-uuid' } } as any, resBadUuid, vi.fn());
    expect(resBadUuid.statusCode).toBe(400);

    // 6. requireOrgMember: DB error forwards to next(error)
    vi.spyOn(prisma.organizationMember, 'findFirst').mockRejectedValueOnce(new Error('DB glitch'));
    const nextErr = vi.fn();
    await requireOrgMember({ user: { id: userId }, headers: {} } as any, makeRes(), nextErr);
    expect(nextErr).toHaveBeenCalledWith(expect.objectContaining({ message: 'DB glitch' }));

    // 7. requireRole: missing orgMember -> 403 ORGANIZATION_REQUIRED; insufficient -> 403; allowed -> next
    const guard = requireRole(['OWNER', 'ADMIN']);
    const resNoOrg = makeRes();
    guard({} as any, resNoOrg, vi.fn());
    expect(resNoOrg.statusCode).toBe(403);
    expect(resNoOrg.body?.error?.code).toBe('ORGANIZATION_REQUIRED');

    const resLowRole = makeRes();
    guard({ orgMember: { role: 'VIEWER' } } as any, resLowRole, vi.fn());
    expect(resLowRole.statusCode).toBe(403);
    expect(resLowRole.body?.error?.code).toBe('INSUFFICIENT_PERMISSIONS');

    const nextAllowed = vi.fn();
    guard({ orgMember: { role: 'ADMIN' } } as any, makeRes(), nextAllowed);
    expect(nextAllowed).toHaveBeenCalledTimes(1);
  });

  it('bounds ReDoS execution time (<150ms) across sanitizeHtml, stripHtmlToText, redactText, and sanitizeRelativeLinkPath', () => {
    const start = performance.now();
    const nestedScripts = '<script ><script type="text/plain">'.repeat(2000) + 'Safe';
    const sanitized = sanitizeHtml(nestedScripts);
    expect(sanitized).toContain('Safe');

    const unclosedTags = '<style ><iframe ><div >'.repeat(2000) + 'Body';
    const stripped = stripHtmlToText(unclosedTags);
    expect(stripped).toContain('Body');

    const noisyText = ('123-456-7890-123-456- '.repeat(1500)) + 'legal@acme.test ';
    const red = redactText(noisyText);
    expect(red.redactedText).toContain('[REDACTED_EMAIL]');

    const longPath = '/app/agreements/' + 'a'.repeat(50000) + '?tab=' + 'x'.repeat(20000);
    expect(sanitizeRelativeLinkPath(longPath)).toBe(longPath);
    expect(sanitizeRelativeLinkPath('/app/bad//slash?a=1?b=2')).toBeNull();

    const longAttrNoise = 'on' + 'a'.repeat(50000) + ' javascript' + ' '.repeat(20000);
    expect(sanitizeHtml(longAttrNoise)).toContain('javascript');

    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(150);
  });
});
