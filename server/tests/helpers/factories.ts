import crypto from 'node:crypto';
import { prisma } from '../../src/config/db.js';
import type { Role } from '../../src/constants/permissions.js';
import type { AgreementStatus } from '../../src/domain/lifecycle.js';
import { hashPassword } from '../../src/utils/password.util.js';

let sequence = 0;

function nextSeq(): number {
  sequence += 1;
  return sequence;
}

export function uniqueId(prefix = 'test'): string {
  return `${prefix}-${Date.now()}-${nextSeq()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function uniqueEmail(prefix = 'user'): string {
  return `${uniqueId(prefix).toLowerCase()}@example.test`;
}

export function uniqueRefNumber(year = 2026): string {
  const num = String(10000 + nextSeq() + Math.floor(Math.random() * 80000)).slice(0, 5);
  return `A2M-${year}-${num}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

/**
 * Deterministic controllable clock for unit and integration time assertions.
 */
export class TestClock {
  private currentMs: number;

  constructor(initialIso = '2026-12-01T12:00:00.000Z') {
    this.currentMs = new Date(initialIso).getTime();
  }

  now(): Date {
    return new Date(this.currentMs);
  }

  advanceMs(ms: number): Date {
    this.currentMs += ms;
    return this.now();
  }

  advanceHours(hours: number): Date {
    return this.advanceMs(hours * 60 * 60 * 1000);
  }

  advanceDays(days: number): Date {
    return this.advanceMs(days * 24 * 60 * 60 * 1000);
  }
}

export interface TestTenantBundle {
  organization: { id: string; name: string; slug: string };
  user: { id: string; email: string; fullName: string };
  password: string;
  role: Role;
}

/**
 * Creates a unique isolated Organization + User + OrganizationMember bundle.
 */
export async function createTestTenantUser(overrides?: {
  email?: string;
  firstName?: string;
  lastName?: string;
  password?: string;
  orgName?: string;
  role?: Role;
  isEmailVerified?: boolean;
}): Promise<TestTenantBundle> {
  const id = uniqueId('tenant');
  const seq = nextSeq();
  const email = overrides?.email ?? uniqueEmail('actor');
  const firstName = overrides?.firstName ?? 'Test';
  const lastName = overrides?.lastName ?? `Actor${seq}`;
  const fullName = `${firstName} ${lastName}`;
  const password = overrides?.password ?? 'TestPassword!2026';
  const role: Role = overrides?.role ?? 'OWNER';
  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      isEmailVerified: overrides?.isEmailVerified ?? true,
      profile: { create: { firstName, lastName, displayName: fullName } },
    },
  });

  const org = await prisma.organization.create({
    data: {
      name: overrides?.orgName ?? `Org ${id}`,
      slug: `org-${id}`.toLowerCase().slice(0, 48),
      billingEmail: email,
    },
  });

  await prisma.organizationMember.create({
    data: {
      organizationId: org.id,
      userId: user.id,
      role,
    },
  });

  return {
    organization: { id: org.id, name: org.name, slug: org.slug },
    user: { id: user.id, email: user.email, fullName },
    password,
    role,
  };
}

/**
 * Adds a teammate with an explicit Role to an existing organization.
 */
export async function addMemberToOrganization(
  organizationId: string,
  role: Role,
  overrides?: { email?: string; firstName?: string; lastName?: string; password?: string },
) {
  const seq = nextSeq();
  const email = overrides?.email ?? uniqueEmail(role.toLowerCase());
  const firstName = overrides?.firstName ?? role;
  const lastName = overrides?.lastName ?? `User${seq}`;
  const fullName = `${firstName} ${lastName}`;
  const password = overrides?.password ?? 'TestPassword!2026';
  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      isEmailVerified: true,
      profile: { create: { firstName, lastName, displayName: fullName } },
    },
  });

  await prisma.organizationMember.create({
    data: {
      organizationId,
      userId: user.id,
      role,
    },
  });

  return {
    user: { id: user.id, email: user.email, fullName },
    password,
    role,
  };
}

/**
 * Creates a clean isolated Agreement record scoped to the specified organization and creator.
 */
export async function createTestAgreement(params: {
  organizationId: string;
  creatorId: string;
  categoryId?: string;
  title?: string;
  status?: AgreementStatus;
}) {
  const categoryId =
    params.categoryId ??
    (await prisma.agreementCategory.findFirstOrThrow({
      where: { organizationId: null, isSystemDefault: true },
      select: { id: true },
    })).id;

  return prisma.agreement.create({
    data: {
      organizationId: params.organizationId,
      creatorId: params.creatorId,
      categoryId,
      referenceNumber: uniqueRefNumber(),
      title: params.title ?? `Factory Agreement ${nextSeq()}`,
      status: params.status ?? 'DRAFT',
      rowVersion: 1,
    },
  });
}
