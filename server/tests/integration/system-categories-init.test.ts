import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '../../src/config/db.js';
import {
  SYSTEM_DEFAULT_CATEGORIES,
  SYSTEM_DEFAULT_STARTER_CLAUSES,
} from '../../src/constants/system-categories.js';
import { ensureSystemCategories } from '../../src/services/system-categories.service.js';
import { agreementService } from '../../src/services/agreement.service.js';
import { collaborationService } from '../../src/services/collaboration.service.js';

describe('System default categories initialization & agreement workflow guards', () => {
  const runId = Date.now();
  let orgAId = '';
  let orgBId = '';
  let userAId = '';
  let userBId = '';
  let privateCatId = '';
  const createdAgreementIds: string[] = [];

  beforeAll(async () => {
    const orgA = await prisma.organization.create({
      data: {
        name: `SysCat Org A ${runId}`,
        slug: `syscat-org-a-${runId}`,
        billingEmail: `syscat-a-${runId}@example.com`,
      },
    });
    const orgB = await prisma.organization.create({
      data: {
        name: `SysCat Org B ${runId}`,
        slug: `syscat-org-b-${runId}`,
        billingEmail: `syscat-b-${runId}@example.com`,
      },
    });
    orgAId = orgA.id;
    orgBId = orgB.id;

    const uA = await prisma.user.create({
      data: {
        email: `syscat-user-a-${runId}@example.com`,
        isEmailVerified: true,
        authProvider: 'LOCAL',
      },
    });
    const uB = await prisma.user.create({
      data: {
        email: `syscat-user-b-${runId}@example.com`,
        isEmailVerified: true,
        authProvider: 'LOCAL',
      },
    });
    userAId = uA.id;
    userBId = uB.id;

    await prisma.organizationMember.createMany({
      data: [
        { organizationId: orgAId, userId: userAId, role: 'OWNER', isActive: true },
        { organizationId: orgBId, userId: userBId, role: 'OWNER', isActive: true },
      ],
    });

    const priv = await prisma.agreementCategory.create({
      data: {
        organizationId: orgAId,
        name: 'Private Org A Category',
        slug: `org-a-priv-${runId}`,
        description: 'Must never be overwritten by system init',
        iconName: 'Lock',
        isSystemDefault: false,
      },
    });
    privateCatId = priv.id;
  });

  afterAll(async () => {
    for (const id of createdAgreementIds) {
      await prisma.signatureRequest.deleteMany({ where: { agreementId: id } }).catch(() => {});
      await prisma.auditEvent.deleteMany({ where: { agreementId: id } }).catch(() => {});
      await prisma.agreement.delete({ where: { id } }).catch(() => {});
    }
    if (privateCatId) {
      await prisma.agreementCategory.delete({ where: { id: privateCatId } }).catch(() => {});
    }
    if (orgAId) await prisma.organization.delete({ where: { id: orgAId } }).catch(() => {});
    if (orgBId) await prisma.organization.delete({ where: { id: orgBId } }).catch(() => {});
    if (userAId) await prisma.user.delete({ where: { id: userAId } }).catch(() => {});
    if (userBId) await prisma.user.delete({ where: { id: userBId } }).catch(() => {});
  });

  it('preserves the exact 9 canonical system categories and 5 starter clauses each (45 total)', () => {
    expect(SYSTEM_DEFAULT_CATEGORIES).toHaveLength(9);
    expect(SYSTEM_DEFAULT_STARTER_CLAUSES).toHaveLength(5);
    expect(SYSTEM_DEFAULT_CATEGORIES.length * SYSTEM_DEFAULT_STARTER_CLAUSES.length).toBe(45);
    const slugs = SYSTEM_DEFAULT_CATEGORIES.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(9);
    expect(slugs).toEqual(
      expect.arrayContaining([
        'nda',
        'msa',
        'sow',
        'freelance-contract',
        'employment-offer',
        'commercial-lease',
        'partnership-agreement',
        'sales-agreement',
        'consulting-agreement',
      ]),
    );
  });

  it('initializes idempotently under concurrency without duplicating defaults or mutating private org categories', async () => {
    const [r1, r2, r3] = await Promise.all([
      ensureSystemCategories(prisma),
      ensureSystemCategories(prisma),
      ensureSystemCategories(prisma),
    ]);

    expect(r1.totalSystemCategories).toBe(9);
    expect(r2.totalSystemCategories).toBe(9);
    expect(r3.totalSystemCategories).toBe(9);

    const sysCats = await prisma.agreementCategory.findMany({
      where: {
        organizationId: null,
        isSystemDefault: true,
        slug: { in: SYSTEM_DEFAULT_CATEGORIES.map((c) => c.slug) },
      },
      include: { _count: { select: { templateClauses: true } } },
    });
    expect(sysCats).toHaveLength(9);
    for (const cat of sysCats) {
      expect(cat._count.templateClauses).toBeGreaterThanOrEqual(5);
    }

    // Verify private org-A category is untouched and invisible to org-B
    const privAfter = await prisma.agreementCategory.findUniqueOrThrow({
      where: { id: privateCatId },
    });
    expect(privAfter.name).toBe('Private Org A Category');
    expect(privAfter.organizationId).toBe(orgAId);
    expect(privAfter.isSystemDefault).toBe(false);

    const orgBCats = await agreementService.listCategories(orgBId);
    expect(orgBCats.some((c) => c.id === privateCatId)).toBe(false);
    expect(orgBCats.filter((c) => c.isSystemDefault).length).toBeGreaterThanOrEqual(9);
  });

  it('rejects sending an agreement with an expired deadline (422 EXPIRED_DEADLINE) and prevents duplicate agreements/emails on retry', async () => {
    const nda = await prisma.agreementCategory.findFirstOrThrow({
      where: { slug: 'nda', organizationId: null, isSystemDefault: true },
    });

    // 1. Expired deadline rejected on send
    const expRes = await agreementService.createAgreement(
      orgAId,
      userAId,
      'OWNER',
      'Owner A',
      `syscat-a-${runId}@example.com`,
      {
        title: 'Expired Deadline Guard Test',
        categoryId: nda.id,
        expirationDate: '2025-01-01T23:59:59.000Z',
        signingOrder: 'PARALLEL',
        parties: [
          { name: 'Alice', email: `exp-a-${runId}@example.com`, role: 'SIGNER', partyType: 'COUNTERPARTY', signingSequence: 1 },
          { name: 'Bob', email: `exp-b-${runId}@example.com`, role: 'SIGNER', partyType: 'COUNTERPARTY', signingSequence: 1 },
        ],
        clauses: [
          { sectionNumber: '1.0', title: 'Scope', content: 'Clause text', isStandardClause: true, isMandatory: true, displayOrder: 1 },
        ],
      },
    );
    const expId = (expRes.agreement as any).id as string;
    createdAgreementIds.push(expId);

    await expect(
      collaborationService.sendAgreementForSignature(
        orgAId,
        userAId,
        'OWNER',
        'Owner A',
        `syscat-a-${runId}@example.com`,
        expId,
      ),
    ).rejects.toMatchObject({ statusCode: 422, code: 'EXPIRED_DEADLINE' });

    // 2. Same Idempotency-Key replays the single created agreement (no duplicate agreement row)
    const idemKey = `syscat-idem-${runId}`;
    const payload = {
      title: 'Idempotent Retry Agreement',
      categoryId: nda.id,
      expirationDate: '2028-06-01T23:59:59.000Z',
      signingOrder: 'PARALLEL' as const,
      parties: [
        { name: 'Alice', email: `ok-a-${runId}@example.com`, role: 'SIGNER' as const, partyType: 'COUNTERPARTY' as const, signingSequence: 1 },
        { name: 'Bob', email: `ok-b-${runId}@example.com`, role: 'SIGNER' as const, partyType: 'COUNTERPARTY' as const, signingSequence: 1 },
      ],
      clauses: [
        { sectionNumber: '1.0', title: 'Scope', content: 'Clause text', isStandardClause: true, isMandatory: true, displayOrder: 1 },
      ],
    };
    const c1 = await agreementService.createAgreement(orgAId, userAId, 'OWNER', 'Owner A', `syscat-a-${runId}@example.com`, payload, idemKey);
    const c2 = await agreementService.createAgreement(orgAId, userAId, 'OWNER', 'Owner A', `syscat-a-${runId}@example.com`, payload, idemKey);
    const agId = (c1.agreement as any).id as string;
    createdAgreementIds.push(agId);
    expect((c2.agreement as any).id).toBe(agId);
    expect(c2.isReplay).toBe(true);

    // 3. First send succeeds; second send rejects 409 INVALID_STATUS without duplicate signature requests
    await collaborationService.sendAgreementForSignature(
      orgAId,
      userAId,
      'OWNER',
      'Owner A',
      `syscat-a-${runId}@example.com`,
      agId,
    );
    const reqCountBefore = await prisma.signatureRequest.count({ where: { agreementId: agId } });
    expect(reqCountBefore).toBe(2);

    await expect(
      collaborationService.sendAgreementForSignature(
        orgAId,
        userAId,
        'OWNER',
        'Owner A',
        `syscat-a-${runId}@example.com`,
        agId,
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: 'INVALID_STATUS' });

    const reqCountAfter = await prisma.signatureRequest.count({ where: { agreementId: agId } });
    expect(reqCountAfter).toBe(2);
  });

  it('surfaces category initialization errors explicitly instead of silently succeeding', async () => {
    const brokenDb = {
      $transaction: async () => {
        throw new Error('simulated database permission denied');
      },
    } as any;

    await expect(ensureSystemCategories(brokenDb)).rejects.toThrow(
      'simulated database permission denied',
    );
  });
});
