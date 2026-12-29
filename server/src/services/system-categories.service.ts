import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/db.js';
import {
  SYSTEM_DEFAULT_CATEGORIES,
  SYSTEM_DEFAULT_STARTER_CLAUSES,
} from '../constants/system-categories.js';

// Fixed 64-bit PostgreSQL transaction advisory lock key so concurrent startups
// or ops CLI invocations can never create duplicate system default categories.
const SYSTEM_CATEGORIES_LOCK_KEY = 927410521;

export interface EnsureSystemCategoriesResult {
  categoriesCreated: number;
  categoriesExisting: number;
  clausesCreated: number;
  totalSystemCategories: number;
}

/**
 * Idempotently ensures the 9 canonical Agree2Met system default categories
 * (`organization_id = NULL, is_system_default = true`) and their 5 starter
 * clauses each exist in the database.
 *
 * Safe for production and compatible with the restricted `agree2met_app` role:
 * - Zero demo users, organizations, agreements, payments, signatures, or documents
 * - Zero DDL, TRUNCATE, or deletions
 * - Never touches private organization-specific categories
 * - Concurrency-safe via PostgreSQL transaction advisory lock
 */
export async function ensureSystemCategories(
  db: PrismaClient = defaultPrisma,
): Promise<EnsureSystemCategoriesResult> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SYSTEM_CATEGORIES_LOCK_KEY})`;

    let categoriesCreated = 0;
    let categoriesExisting = 0;
    let clausesCreated = 0;

    for (const cat of SYSTEM_DEFAULT_CATEGORIES) {
      let existing = await tx.agreementCategory.findFirst({
        where: { slug: cat.slug, organizationId: null },
        select: { id: true, isSystemDefault: true },
      });

      if (!existing) {
        existing = await tx.agreementCategory.create({
          data: {
            slug: cat.slug,
            name: cat.name,
            iconName: cat.iconName,
            description: cat.description,
            isSystemDefault: true,
            organizationId: null,
          },
          select: { id: true, isSystemDefault: true },
        });
        categoriesCreated += 1;
      } else {
        categoriesExisting += 1;
        if (!existing.isSystemDefault) {
          await tx.agreementCategory.update({
            where: { id: existing.id },
            data: { isSystemDefault: true },
          });
        }
      }

      const existingClauses = await tx.agreementCategoryClause.count({
        where: { categoryId: existing.id },
      });
      if (existingClauses === 0) {
        const res = await tx.agreementCategoryClause.createMany({
          data: SYSTEM_DEFAULT_STARTER_CLAUSES.map((clause) => ({
            categoryId: existing.id,
            sectionNumber: clause.sectionNumber,
            title: clause.title,
            content: clause.content,
            isMandatory: clause.isMandatory,
            displayOrder: clause.displayOrder,
          })),
        });
        clausesCreated += res.count;
      }
    }

    return {
      categoriesCreated,
      categoriesExisting,
      clausesCreated,
      totalSystemCategories: SYSTEM_DEFAULT_CATEGORIES.length,
    };
  });
}
