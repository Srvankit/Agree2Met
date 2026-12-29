/**
 * Agree2Met — Production-Safe System Category Reference Data Initializer
 *
 * Usage:
 *   node dist/ops/seed-system-categories.js
 *
 * Provisions ONLY the 9 canonical global system default categories
 * (`organization_id = NULL, is_system_default = true`) and their starter clauses.
 * Safe to run repeatedly and in production environments.
 * Creates NO demo users, organizations, agreements, payments, signatures, or documents.
 */

import { prisma } from '../config/db.js';
import { ensureSystemCategories } from '../services/system-categories.service.js';
import { logger, sanitizeErrorForLog } from '../utils/logger.js';

async function run() {
  try {
    const result = await ensureSystemCategories(prisma);
    logger.info(result, 'System default agreement categories verified/initialized');
    console.log(JSON.stringify({ ok: true, ...result }));
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  logger.error({ err: sanitizeErrorForLog(err) }, 'Failed to initialize system default categories');
  process.exit(1);
});
