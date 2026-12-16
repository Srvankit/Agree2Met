import dotenv from 'dotenv';
import path from 'node:path';
import { assertIsolatedTestEnvironment } from '../test-support/test-guard.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.test') });
assertIsolatedTestEnvironment('explain-search-25k', {
  NODE_ENV: process.env.NODE_ENV || 'test',
  DATABASE_URL: process.env.DATABASE_URL,
  REDIS_URL: process.env.REDIS_URL,
  REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX,
  STORAGE_BUCKET: process.env.STORAGE_BUCKET,
});

async function main() {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  const perfOrg = await prisma.organization.findFirstOrThrow({ where: { slug: 'perf-corp' } });
  const orgId = perfOrg.id;
  const total = await prisma.agreement.count({ where: { organizationId: orgId } });
  console.log(`=== EXPLAIN (ANALYZE, BUFFERS) at ${total} agreements (org: ${orgId}) ===\n`);

  const runUnionExplain = async (label: string, term: string) => {
    const ilike = `%${term}%`;
    console.log(`--- ${label} (search="${term}") ---`);
    const rows = await prisma.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(`
      EXPLAIN (ANALYZE, BUFFERS)
      SELECT id FROM (
        SELECT a2.id
        FROM agreements a2
        WHERE a2.organization_id = '${orgId}'::uuid
          AND a2.deleted_at IS NULL
          AND a2.is_archived = false
          AND (
            a2.title ILIKE '${ilike}' ESCAPE '\\'
            OR a2.reference_number ILIKE '${ilike}' ESCAPE '\\'
          )
        UNION
        SELECT p.agreement_id AS id
        FROM agreement_parties p
        INNER JOIN agreements ax ON ax.id = p.agreement_id
        WHERE ax.organization_id = '${orgId}'::uuid
          AND ax.deleted_at IS NULL
          AND ax.is_archived = false
          AND p.name ILIKE '${ilike}' ESCAPE '\\'
        UNION
        SELECT p.agreement_id AS id
        FROM agreement_parties p
        INNER JOIN agreements ax ON ax.id = p.agreement_id
        WHERE ax.organization_id = '${orgId}'::uuid
          AND ax.deleted_at IS NULL
          AND ax.is_archived = false
          AND p.company_name ILIKE '${ilike}' ESCAPE '\\'
        UNION
        SELECT p.agreement_id AS id
        FROM agreement_parties p
        INNER JOIN agreements ax ON ax.id = p.agreement_id
        WHERE ax.organization_id = '${orgId}'::uuid
          AND ax.deleted_at IS NULL
          AND ax.is_archived = false
          AND p.email ILIKE '${ilike}' ESCAPE '\\'
      ) AS matched_ids
      LIMIT 5001
    `);
    console.log(rows.map((r) => r['QUERY PLAN']).join('\n'));
    console.log('');
  };

  await runUnionExplain('1. Rare-term search', 'QuantumArbitration');
  await runUnionExplain('3. Party-name search', 'Zephyr Vance');

  console.log('--- 2. Two-letter-term search (search="QA") ---');
  const twoLetterRows = await prisma.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(`
    EXPLAIN (ANALYZE, BUFFERS)
    SELECT a.id, a.reference_number, a.title, a.status, a.created_at
    FROM agreements a
    WHERE a.organization_id = '${orgId}'::uuid
      AND a.deleted_at IS NULL
      AND a.is_archived = false
      AND (
        a.title ILIKE '%QA%' ESCAPE '\\'
        OR a.reference_number ILIKE '%QA%' ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM agreement_parties p
          WHERE p.agreement_id = a.id
            AND (
              p.name ILIKE '%QA%' ESCAPE '\\'
              OR p.company_name ILIKE '%QA%' ESCAPE '\\'
              OR p.email ILIKE '%QA%' ESCAPE '\\'
            )
        )
      )
    ORDER BY a.created_at DESC
    LIMIT 10 OFFSET 0
  `);
  console.log(twoLetterRows.map((r) => r['QUERY PLAN']).join('\n'));

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
