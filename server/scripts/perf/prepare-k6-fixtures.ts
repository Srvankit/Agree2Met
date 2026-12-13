import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.test') });

assertIsolatedTestEnvironment('prepare-k6-fixtures', {
  NODE_ENV: process.env.NODE_ENV || 'test',
  DATABASE_URL: process.env.DATABASE_URL,
  REDIS_URL: process.env.REDIS_URL,
  REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX,
  STORAGE_BUCKET: process.env.STORAGE_BUCKET,
});

async function main() {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  const apiBase = process.env.API_URL || 'http://127.0.0.1:5000/api/v1';

  try {
    const perfOrg = await prisma.organization.findFirstOrThrow({ where: { slug: 'perf-corp' } });
    const perfUser = await prisma.user.findUniqueOrThrow({ where: { email: 'perf@agree2met.com' } });
    const cat = await prisma.agreementCategory.findFirstOrThrow({ where: { organizationId: null } });
    await prisma.$executeRaw`
      DELETE FROM audit_events WHERE agreement_id IN (
        SELECT id FROM agreements WHERE organization_id = ${perfOrg.id}::uuid AND (reference_number LIKE 'K6SIGN-%' OR title LIKE 'k6 Load%')
      )
    `;
    await prisma.agreement.deleteMany({
      where: { organizationId: perfOrg.id, referenceNumber: { startsWith: 'K6SIGN-' } },
    });
    await prisma.agreement.deleteMany({
      where: { organizationId: perfOrg.id, title: { startsWith: 'k6 Load' } },
    });

    const sampleAg = await prisma.agreement.findFirstOrThrow({
      where: {
        organizationId: perfOrg.id,
        deletedAt: null,
        isArchived: false,
        AND: [
          { referenceNumber: { not: { startsWith: 'K6SIGN-' } } },
          { title: { not: { startsWith: 'k6 Load' } } },
        ],
      },
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { versions: true } } },
    });
    if (sampleAg._count.versions === 0) {
      const snap = {
        title: sampleAg.title,
        clauses: [{ sectionNumber: '1.0', title: 'Scope', content: '<p>Soak PDF baseline content.</p>' }],
        parties: [{ name: 'Perf Owner', email: 'perf@agree2met.com', role: 'SIGNER' }],
      };
      await prisma.agreementVersion.create({
        data: {
          agreementId: sampleAg.id,
          versionNumber: 1,
          content: snap,
          contentHash: crypto.createHash('sha256').update(JSON.stringify(snap)).digest('hex'),
          createdBy: perfUser.id,
        },
      });
    }

    const tokenCount = Number(process.env.K6_SIGN_POOL || 8000);
    const signingTokens: string[] = [];
    const batchSize = 500;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 86_400_000);

    for (let start = 0; start < tokenCount; start += batchSize) {
      const agBatch: any[] = [];
      const verBatch: any[] = [];
      const partyBatch: any[] = [];
      const reqBatch: any[] = [];
      const count = Math.min(batchSize, tokenCount - start);

      for (let i = 0; i < count; i++) {
        const idx = start + i + 1;
        const agId = crypto.randomUUID();
        const verId = crypto.randomUUID();
        const partyId = crypto.randomUUID();
        const rawTok = `k6sig-${idx}-${crypto.randomBytes(16).toString('hex')}`;
        const tokHash = crypto.createHash('sha256').update(rawTok).digest('hex');
        const contentObj = {
          title: `k6 Signing Target #${idx}`,
          clauses: [{ sectionNumber: '1.0', title: 'Scope', content: '<p>k6 scope</p>' }],
          parties: [{ name: `k6 Signer ${idx}`, email: `k6sig${idx}@example.test`, role: 'SIGNER' }],
        };
        const contentHash = crypto.createHash('sha256').update(JSON.stringify(contentObj)).digest('hex');

        agBatch.push({
          id: agId,
          referenceNumber: `K6SIGN-${String(idx).padStart(6, '0')}`,
          organizationId: perfOrg.id,
          creatorId: perfUser.id,
          categoryId: cat.id,
          title: `k6 Signing Target #${idx}`,
          status: 'AWAITING_SIGNATURES',
          signingOrder: 'PARALLEL',
          totalSignersCount: 1,
          completedSignersCount: 0,
        });
        verBatch.push({
          id: verId,
          agreementId: agId,
          versionNumber: 1,
          content: contentObj,
          contentHash,
          createdBy: perfUser.id,
        });
        partyBatch.push({
          id: partyId,
          agreementId: agId,
          name: `k6 Signer ${idx}`,
          email: `k6sig${idx}@example.test`,
          role: 'SIGNER',
          signingSequence: 1,
          status: 'SENT',
        });
        reqBatch.push({
          organizationId: perfOrg.id,
          agreementId: agId,
          agreementPartyId: partyId,
          agreementVersionId: verId,
          role: 'SIGNER',
          signingSequence: 1,
          status: 'SENT',
          invitationTokenHash: tokHash,
          tokenExpiresAt: expiresAt,
          sentAt: now,
        });
        signingTokens.push(rawTok);
      }

      await prisma.agreement.createMany({ data: agBatch });
      await prisma.agreementVersion.createMany({ data: verBatch });
      await prisma.agreementParty.createMany({ data: partyBatch });
      await prisma.signatureRequest.createMany({ data: reqBatch });
    }

    await prisma.$executeRawUnsafe('ANALYZE agreements, agreement_parties, signature_requests');

    const loginRes = await fetch(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ email: 'perf@agree2met.com', password: 'Demo@1234' }),
    });
    if (loginRes.status !== 200) {
      throw new Error(`Login failed with status ${loginRes.status}: ${await loginRes.text()}`);
    }
    const setCookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [];
    const cookieParts: string[] = [];
    let csrfToken = '';
    for (const c of setCookies) {
      const kv = c.split(';')[0];
      const eq = kv.indexOf('=');
      const name = kv.slice(0, eq).trim();
      const val = kv.slice(eq + 1);
      if (name === 'csrf_token') csrfToken = val;
      cookieParts.push(`${name}=${val}`);
    }

    const outPath = path.resolve(process.cwd(), '../ops/perf/.k6-fixtures.json');
    await fs.writeFile(
      outPath,
      JSON.stringify(
        {
          orgId: perfOrg.id,
          categoryId: cat.id,
          sampleAgreementId: sampleAg.id,
          cookieHeader: cookieParts.join('; '),
          csrfToken,
          signingTokens,
        },
        null,
        2,
      ),
    );
    console.log(`[prepare-k6-fixtures] Wrote ${signingTokens.length} signing tokens + auth session to ${outPath}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
