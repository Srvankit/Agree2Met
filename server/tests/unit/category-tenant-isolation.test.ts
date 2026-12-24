import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prisma } from '../../src/config/db.js';
import { agreementService } from '../../src/services/agreement.service.js';
import { agreementController } from '../../src/api/controllers/agreement.controller.js';
import { NotFoundError, ForbiddenError } from '../../src/errors/app-error.js';
import { categoryIdParamsSchema } from '../../src/validators/agreement.validator.js';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const CAT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CAT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CAT_SYS = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const AGREEMENT_A = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

describe('RC-1 Unit — Category Tenant Isolation & Authorization', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates category ID params as UUID', () => {
    expect(categoryIdParamsSchema.safeParse({ id: CAT_A }).success).toBe(true);
    expect(categoryIdParamsSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
  });

  it('getCategoryTemplateClauses enforces orgId/system visibility in both lookup and clause query', async () => {
    const findCat = vi
      .spyOn(prisma.agreementCategory, 'findFirst')
      .mockResolvedValueOnce({ id: CAT_A, organizationId: ORG_A, isSystemDefault: false, name: 'Org A' } as any);
    const findClauses = vi
      .spyOn(prisma.agreementCategoryClause, 'findMany')
      .mockResolvedValueOnce([{ id: 'cl-1', categoryId: CAT_A, title: 'Clause A' }] as any);

    const clauses = await agreementService.getCategoryTemplateClauses(ORG_A, CAT_A);
    expect(clauses).toHaveLength(1);
    expect(findCat).toHaveBeenCalledWith({
      where: {
        id: CAT_A,
        OR: [{ organizationId: null, isSystemDefault: true }, { organizationId: ORG_A }],
      },
      select: { id: true, organizationId: true, isSystemDefault: true, name: true },
    });
    expect(findClauses).toHaveBeenCalledWith({
      where: {
        categoryId: CAT_A,
        category: {
          OR: [{ organizationId: null, isSystemDefault: true }, { organizationId: ORG_A }],
        },
      },
      orderBy: { displayOrder: 'asc' },
    });
  });

  it('getCategoryTemplateClauses rejects cross-tenant private category and empty orgId with NotFoundError (404)', async () => {
    vi.spyOn(prisma.agreementCategory, 'findFirst').mockResolvedValueOnce(null);
    const findClauses = vi.spyOn(prisma.agreementCategoryClause, 'findMany');

    await expect(agreementService.getCategoryTemplateClauses(ORG_A, CAT_B)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(findClauses).not.toHaveBeenCalled();

    await expect(agreementService.getCategoryTemplateClauses('', CAT_A)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('getCategoryTemplateClauses allows global system default categories', async () => {
    vi.spyOn(prisma.agreementCategory, 'findFirst').mockResolvedValueOnce({
      id: CAT_SYS,
      organizationId: null,
      isSystemDefault: true,
      name: 'NDA',
    } as any);
    vi.spyOn(prisma.agreementCategoryClause, 'findMany').mockResolvedValueOnce([
      { id: 'cl-sys', categoryId: CAT_SYS, title: 'Standard NDA' },
    ] as any);

    const result = await agreementService.getCategoryTemplateClauses(ORG_A, CAT_SYS);
    expect(result).toHaveLength(1);
  });

  it('createCategoryTemplateClause returns 404 (not 403 oracle) for another org private category and 403 for system category', async () => {
    vi.spyOn(prisma.agreementCategory, 'findFirst').mockResolvedValueOnce(null);
    const createClause = vi.spyOn(prisma.agreementCategoryClause, 'create');

    await expect(
      agreementService.createCategoryTemplateClause(ORG_A, CAT_B, {
        sectionNumber: '1.0',
        title: 'Injected',
        content: 'Bad',
        isMandatory: true,
        displayOrder: 1,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(createClause).not.toHaveBeenCalled();

    vi.spyOn(prisma.agreementCategory, 'findFirst').mockResolvedValueOnce({
      id: CAT_SYS,
      organizationId: null,
      isSystemDefault: true,
      name: 'NDA',
    } as any);

    await expect(
      agreementService.createCategoryTemplateClause(ORG_A, CAT_SYS, {
        sectionNumber: '1.0',
        title: 'Mutate System',
        content: 'Bad',
        isMandatory: true,
        displayOrder: 1,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('updateCategory and deleteCategory scope DB lookup and delete usage count to calling org', async () => {
    vi.spyOn(prisma.agreementCategory, 'findFirst').mockResolvedValueOnce(null);
    await expect(
      agreementService.updateCategory(ORG_A, CAT_B, { name: 'Hijack' }),
    ).rejects.toBeInstanceOf(NotFoundError);

    vi.spyOn(prisma.agreementCategory, 'findFirst').mockResolvedValueOnce({
      id: CAT_A,
      organizationId: ORG_A,
      isSystemDefault: false,
      name: 'Org A Private',
    } as any);
    const countSpy = vi.spyOn(prisma.agreement, 'count').mockResolvedValueOnce(0);
    const delSpy = vi.spyOn(prisma.agreementCategory, 'delete').mockResolvedValueOnce({ id: CAT_A } as any);

    await agreementService.deleteCategory(ORG_A, CAT_A);
    expect(countSpy).toHaveBeenCalledWith({
      where: { categoryId: CAT_A, organizationId: ORG_A, deletedAt: null },
    });
    expect(delSpy).toHaveBeenCalledWith({ where: { id: CAT_A } });
  });

  it('createAgreement rejects cross-tenant categoryId before creating agreement', async () => {
    vi.spyOn(prisma.agreementCategory, 'findFirst').mockResolvedValueOnce(null);
    const txSpy = vi.spyOn(prisma, '$transaction');

    await expect(
      agreementService.createAgreement(
        ORG_A,
        '33333333-3333-4333-8333-333333333333',
        'OWNER',
        'Owner A',
        'owner@a.test',
        {
          title: 'Cross-tenant Cat Draft',
          categoryId: CAT_B,
          signingOrder: 'PARALLEL',
          parties: [],
          clauses: [],
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(txSpy).not.toHaveBeenCalled();
  });

  it('updateAgreement and autosaveAgreement reject cross-tenant categoryId', async () => {
    vi.spyOn(prisma.agreement, 'findUnique').mockResolvedValue({
      id: AGREEMENT_A,
      organizationId: ORG_A,
      creatorId: '33333333-3333-4333-8333-333333333333',
      status: 'DRAFT',
      rowVersion: 1,
      deletedAt: null,
      categoryId: CAT_A,
    } as any);
    vi.spyOn(prisma.agreementCategory, 'findFirst').mockResolvedValue(null);
    const txSpy = vi.spyOn(prisma, '$transaction');

    await expect(
      agreementService.updateAgreement(
        ORG_A,
        '33333333-3333-4333-8333-333333333333',
        'OWNER',
        'Owner A',
        'owner@a.test',
        AGREEMENT_A,
        {
          expectedRowVersion: 1,
          title: 'Updated',
          categoryId: CAT_B,
          signingOrder: 'PARALLEL',
          parties: [],
          clauses: [],
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      agreementService.autosaveAgreement(
        ORG_A,
        '33333333-3333-4333-8333-333333333333',
        'OWNER',
        AGREEMENT_A,
        {
          expectedRowVersion: 1,
          categoryId: CAT_B,
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(txSpy).not.toHaveBeenCalled();
  });

  it('controller passes authenticated req.organization.id and rejects malformed category UUID', async () => {
    const svcSpy = vi
      .spyOn(agreementService, 'getCategoryTemplateClauses')
      .mockResolvedValueOnce([] as any);

    const req = { params: { id: CAT_A }, organization: { id: ORG_A } } as any;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as any;
    const next = vi.fn();

    await agreementController.getCategoryTemplateClauses(req, res, next);
    expect(svcSpy).toHaveBeenCalledWith(ORG_A, CAT_A);
    expect(next).not.toHaveBeenCalled();

    const badReq = { params: { id: 'not-a-uuid' }, organization: { id: ORG_A } } as any;
    await agreementController.getCategoryTemplateClauses(badReq, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(svcSpy).toHaveBeenCalledTimes(1);
  });
});
