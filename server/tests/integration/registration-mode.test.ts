import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { createInitialOwner } from '../../src/ops/create-initial-owner.js';
import { GENERIC_REGISTER_MESSAGE } from '../../src/services/auth.service.js';
import { hashToken } from '../../src/utils/crypto.util.js';

describe('REGISTRATION_MODE, invite-only signup, enumeration resistance & createInitialOwner (12B.5)', () => {
  const runId = crypto.randomBytes(4).toString('hex');
  const createdUserEmails: string[] = [];
  const createdOrgIds: string[] = [];

  const origMode = env.REGISTRATION_MODE;
  const origEmails = env.ALLOWED_SIGNUP_EMAILS;
  const origDomains = env.ALLOWED_SIGNUP_DOMAINS;

  const strongPassword = 'Strong!Password#2026';

  beforeAll(() => {
    env.REGISTRATION_MODE = 'invite-only';
    env.ALLOWED_SIGNUP_EMAILS = '';
    env.ALLOWED_SIGNUP_DOMAINS = '';
  });

  afterEach(() => {
    env.REGISTRATION_MODE = origMode;
    env.ALLOWED_SIGNUP_EMAILS = origEmails;
    env.ALLOWED_SIGNUP_DOMAINS = origDomains;
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { in: createdUserEmails } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    if (userIds.length > 0) {
      await prisma.notificationDelivery.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.organizationMember.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (createdOrgIds.length > 0) {
      await prisma.organizationInvitation.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.organizationMember.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
    }
  });

  it('exposes registration mode without leaking allow-lists on GET /api/v1/auth/registration-config', async () => {
    env.REGISTRATION_MODE = 'invite-only';
    env.ALLOWED_SIGNUP_EMAILS = `vip-${runId}@secret-partner.example`;
    env.ALLOWED_SIGNUP_DOMAINS = `secret-corp-${runId}.example`;

    const res = await request(app).get('/api/v1/auth/registration-config');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      mode: 'invite-only',
      signupEnabled: true,
      inviteRequired: true,
    });
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('secret-partner.example');
    expect(serialized).not.toContain(`secret-corp-${runId}.example`);
  });

  it('blocks signup in closed mode and non-invited signup in invite-only mode with identical anti-enumeration responses', async () => {
    const existingEmail = `existing-owner-${runId}@example.com`;
    createdUserEmails.push(existingEmail);
    const ownerRes = await createInitialOwner({
      email: existingEmail,
      password: strongPassword,
      firstName: 'Initial',
      lastName: 'Owner',
      organizationName: `Seed Org ${runId}`,
    });
    expect(ownerRes.created).toBe(true);
    if (ownerRes.organizationId) createdOrgIds.push(ownerRes.organizationId);

    // Identical body & status across closed, invite-only unauthorized, and existing-email
    env.REGISTRATION_MODE = 'closed';
    const closedRes = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        firstName: 'Blocked',
        lastName: 'User',
        email: `blocked-closed-${runId}@outsider.example`,
        password: strongPassword,
      });

    env.REGISTRATION_MODE = 'invite-only';
    env.ALLOWED_SIGNUP_EMAILS = `allowed-specific-${runId}@example.com`;
    env.ALLOWED_SIGNUP_DOMAINS = `trusted-${runId}.example`;

    const uninvitedRes = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        firstName: 'Uninvited',
        lastName: 'Outsider',
        email: `outsider-${runId}@untrusted.example`,
        password: strongPassword,
      });

    const alreadyRegisteredRes = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        firstName: 'Duplicate',
        lastName: 'Owner',
        email: existingEmail,
        password: strongPassword,
      });

    expect(closedRes.status).toBe(201);
    expect(uninvitedRes.status).toBe(201);
    expect(alreadyRegisteredRes.status).toBe(201);

    expect(closedRes.body.data.message).toBe(GENERIC_REGISTER_MESSAGE);
    expect(uninvitedRes.body.data.message).toBe(GENERIC_REGISTER_MESSAGE);
    expect(alreadyRegisteredRes.body.data.message).toBe(GENERIC_REGISTER_MESSAGE);

    const outsiderUser = await prisma.user.findUnique({
      where: { email: `outsider-${runId}@untrusted.example` },
    });
    const closedUser = await prisma.user.findUnique({
      where: { email: `blocked-closed-${runId}@outsider.example` },
    });
    expect(outsiderUser).toBeNull();
    expect(closedUser).toBeNull();
  });

  it('permits invite-only signup for ALLOWED_SIGNUP_EMAILS, ALLOWED_SIGNUP_DOMAINS, and valid inviteToken', async () => {
    env.REGISTRATION_MODE = 'invite-only';
    const allowedEmail = `exact-allow-${runId}@vendor.example`;
    const domainEmail = `member-${runId}@trusted-${runId}.example`;
    const invitedEmail = `invited-${runId}@partner.example`;
    createdUserEmails.push(allowedEmail, domainEmail, invitedEmail);

    env.ALLOWED_SIGNUP_EMAILS = allowedEmail;
    env.ALLOWED_SIGNUP_DOMAINS = `trusted-${runId}.example`;

    const resEmail = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        firstName: 'Exact',
        lastName: 'Allow',
        email: allowedEmail,
        password: strongPassword,
      });
    expect(resEmail.status).toBe(201);
    expect(resEmail.body.data.message).toBe(GENERIC_REGISTER_MESSAGE);

    const resDomain = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        firstName: 'Domain',
        lastName: 'User',
        email: domainEmail,
        password: strongPassword,
      });
    expect(resDomain.status).toBe(201);
    expect(resDomain.body.data.message).toBe(GENERIC_REGISTER_MESSAGE);

    const createdAllowed = await prisma.user.findUnique({ where: { email: allowedEmail } });
    const createdDomain = await prisma.user.findUnique({ where: { email: domainEmail } });
    expect(createdAllowed).not.toBeNull();
    expect(createdDomain).not.toBeNull();

    // Invited user with pending OrganizationInvitation token joins invited org without being in allowlist
    const hostOrg = await prisma.organization.create({
      data: {
        name: `Host Org ${runId}`,
        slug: `host-org-${runId}`,
        billingEmail: `host-${runId}@example.com`,
      },
    });
    createdOrgIds.push(hostOrg.id);
    const inviter = await prisma.user.findFirst({ where: { email: allowedEmail } });
    const rawInviteToken = `inv-${runId}-${crypto.randomBytes(12).toString('hex')}`;
    await prisma.organizationInvitation.create({
      data: {
        organizationId: hostOrg.id,
        email: invitedEmail,
        role: 'MEMBER',
        invitedBy: inviter!.id,
        invitationTokenHash: hashToken(rawInviteToken),
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });

    const resInvited = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        firstName: 'Invited',
        lastName: 'Partner',
        email: invitedEmail,
        password: strongPassword,
        inviteToken: rawInviteToken,
      });
    expect(resInvited.status).toBe(201);
    expect(resInvited.body.data.message).toBe(GENERIC_REGISTER_MESSAGE);

    const invitedUser = await prisma.user.findUnique({ where: { email: invitedEmail } });
    expect(invitedUser).not.toBeNull();
    const membership = await prisma.organizationMember.findUnique({
      where: {
        uq_org_user: {
          organizationId: hostOrg.id,
          userId: invitedUser!.id,
        },
      },
    });
    expect(membership?.role).toBe('MEMBER');

    const consumedInvitation = await prisma.organizationInvitation.findFirst({
      where: { organizationId: hostOrg.id, email: invitedEmail },
    });
    expect(consumedInvitation?.status).toBe('ACCEPTED');
  });

  it('createInitialOwner enforces password policy and supports skipIfExists idempotency', async () => {
    await expect(
      createInitialOwner({
        email: `weak-${runId}@example.com`,
        password: 'password123',
      }),
    ).rejects.toThrow();

    const idempEmail = `idemp-owner-${runId}@example.com`;
    createdUserEmails.push(idempEmail);
    const first = await createInitialOwner({
      email: idempEmail,
      password: strongPassword,
      organizationName: `Idemp Org ${runId}`,
    });
    if (first.organizationId) createdOrgIds.push(first.organizationId);
    expect(first.created).toBe(true);

    const skipped = await createInitialOwner({
      email: idempEmail,
      password: strongPassword,
      skipIfExists: true,
    });
    expect(skipped.created).toBe(false);
    expect(skipped.reason).toBe('USER_ALREADY_EXISTS');
  });
});
