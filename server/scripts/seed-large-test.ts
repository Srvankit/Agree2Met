/**
 * Isolated Large-Scale Test Seeder (25,000 Agreements + Parties + Audit Events + Notifications + Reminders)
 * Strictly guarded by assertIsolatedTestEnvironment() so it can NEVER touch dev/prod databases.
 */
import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';
import argon2 from 'argon2';
import { assertIsolatedTestEnvironment } from '../test-support/test-guard.js';

const testEnvPath = path.resolve(process.cwd(), '.env.test');
dotenv.config({ path: testEnvPath });

const runtimeEnv = {
  NODE_ENV: process.env.NODE_ENV || 'test',
  DATABASE_URL: process.env.DATABASE_URL || '',
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379/1',
  REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX || 'agree2met_test',
  STORAGE_BUCKET: process.env.STORAGE_BUCKET || 'agree2met-test',
};

assertIsolatedTestEnvironment('seed-large-test', runtimeEnv);

async function main() {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  const startedAt = Date.now();

  try {
    const categories = await prisma.agreementCategory.findMany({ where: { organizationId: null } });
    if (categories.length === 0) {
      throw new Error('No system categories found. Run npm --prefix server run test:prepare first.');
    }
    const catIds = categories.map((c) => c.id);

    const passwordHash = await argon2.hash('Demo@1234', {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    const perfOrg = await prisma.organization.upsert({
      where: { slug: 'perf-corp' },
      update: {
        name: 'Performance Benchmark Corp',
        billingEmail: 'perf@agree2met.com',
        subscriptionTier: 'ENTERPRISE',
        isActive: true,
      },
      create: {
        name: 'Performance Benchmark Corp',
        slug: 'perf-corp',
        billingEmail: 'perf@agree2met.com',
        subscriptionTier: 'ENTERPRISE',
      },
    });

    const perfUser = await prisma.user.upsert({
      where: { email: 'perf@agree2met.com' },
      update: { passwordHash, isEmailVerified: true },
      create: {
        email: 'perf@agree2met.com',
        passwordHash,
        isEmailVerified: true,
        profile: {
          create: {
            firstName: 'Perf',
            lastName: 'Runner',
            displayName: 'Perf Benchmark Runner',
          },
        },
      },
    });

    await prisma.organizationMember.upsert({
      where: {
        uq_org_user: {
          organizationId: perfOrg.id,
          userId: perfUser.id,
        },
      },
      update: { role: 'OWNER', isActive: true },
      create: {
        organizationId: perfOrg.id,
        userId: perfUser.id,
        role: 'OWNER',
        isActive: true,
      },
    });

    await prisma.organizationAiSetting.upsert({
      where: { organizationId: perfOrg.id },
      update: {},
      create: { organizationId: perfOrg.id, aiEnabled: false, dataNoticeVersion: 'v1' },
    });

    await prisma.organizationStorageSetting.upsert({
      where: { organizationId: perfOrg.id },
      update: {},
      create: {
        organizationId: perfOrg.id,
        storageQuotaBytes: BigInt(10 * 1024 * 1024 * 1024),
        purgeRetentionDays: 30,
        maxUploadBytes: 10 * 1024 * 1024,
        updatedBy: perfUser.id,
      },
    });

    console.log('[seed-large-test] Cleaning prior perf-corp scale records...');
    await prisma.notification.deleteMany({ where: { organizationId: perfOrg.id } });
    await prisma.reminder.deleteMany({ where: { organizationId: perfOrg.id } });
    await prisma.$executeRaw`
      DELETE FROM audit_events WHERE agreement_id IN (
        SELECT id FROM agreements WHERE organization_id = ${perfOrg.id}::uuid
      )
    `;
    await prisma.agreement.deleteMany({ where: { organizationId: perfOrg.id } });

    const totalAgreements = 25_000;
    const batchSize = 2_500;
    const now = Date.now();
    const statuses = [
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'AWAITING_SIGNATURES',
      'AWAITING_SIGNATURES',
      'SENT',
      'PARTIALLY_SIGNED',
      'DRAFT',
      'EXPIRED',
    ];
    const companyNames = [
      'Northstar Logistics LLC',
      'Meridian BioSystems Inc',
      'Cobalt Cloud Infrastructure',
      'Halcyon Legal Partners',
      'Vanguard Robotics Corp',
      'Silverline Financial Ltd',
      'Apex Manufacturing Group',
      'Solstice Energy Holdings',
    ];

    console.log(`[seed-large-test] Inserting ${totalAgreements} agreements + parties + audit events...`);

    const sampleIdsForExtras: string[] = [];

    for (let batch = 0; batch < totalAgreements / batchSize; batch++) {
      const agRows: any[] = [];
      const partyRows: any[] = [];
      const auditRows: any[] = [];

      for (let i = 0; i < batchSize; i++) {
        const idx = batch * batchSize + i + 1;
        const id = crypto.randomUUID();
        const status = statuses[idx % statuses.length];
        const catId = catIds[idx % catIds.length];
        const daysAgo = (idx % 365) + 1;
        const created = new Date(now - daysAgo * 86_400_000);
        const completed = status === 'COMPLETED' ? new Date(created.getTime() + 48 * 3_600_000) : null;
        const expiration =
          status === 'EXPIRED'
            ? new Date(now - 5 * 86_400_000)
            : new Date(now + ((idx % 30) + 1) * 86_400_000);

        let title = `Performance Benchmark Agreement #${idx} - ${status}`;
        if (idx <= 5) {
          title = `QuantumArbitration Master Addendum #${idx}`;
        } else if (idx <= 25) {
          title = `QA Compliance Schedule #${idx}`;
        }

        agRows.push({
          id,
          referenceNumber: `PRF-2026-${String(idx).padStart(6, '0')}`,
          organizationId: perfOrg.id,
          creatorId: perfUser.id,
          categoryId: catId,
          title,
          description: `Large-scale benchmark agreement #${idx}`,
          status,
          signingOrder: 'PARALLEL',
          totalSignersCount: 2,
          completedSignersCount: status === 'COMPLETED' ? 2 : status === 'PARTIALLY_SIGNED' ? 1 : 0,
          completedAt: completed,
          expirationDate: expiration,
          createdAt: created,
          updatedAt: completed || created,
        });

        const isRareParty = idx >= 24_991 && idx <= 24_995;
        partyRows.push({
          agreementId: id,
          partyType: 'COUNTERPARTY',
          name: isRareParty ? `Zephyr Vance ${idx}` : `Counterparty Signer ${idx}`,
          companyName: isRareParty ? 'Hyperion Quantum Labs' : companyNames[idx % companyNames.length],
          email: isRareParty ? `zephyr.${idx}@hyperion-labs.example` : `party.${idx}@bench.example`,
          role: 'SIGNER',
          signingSequence: 1,
          status: status === 'COMPLETED' ? 'SIGNED' : 'SENT',
        });

        const evtHash = crypto.createHash('sha256').update(`${id}:1:AGREEMENT_CREATED`).digest('hex');
        auditRows.push({
          agreementId: id,
          seq: 1,
          eventType: 'AGREEMENT_CREATED',
          actorType: 'USER',
          actorId: perfUser.id,
          actorName: 'Perf Benchmark Runner',
          actorEmail: 'perf@agree2met.com',
          payload: { referenceNumber: `PRF-2026-${String(idx).padStart(6, '0')}` },
          previousEventHash: '0'.repeat(64),
          eventHash: evtHash,
          createdAt: created,
        });

        if (idx <= 500) {
          sampleIdsForExtras.push(id);
        }
      }

      await prisma.agreement.createMany({ data: agRows });
      await prisma.agreementParty.createMany({ data: partyRows });
      await prisma.auditEvent.createMany({ data: auditRows });
      console.log(`  Batch ${batch + 1}/${totalAgreements / batchSize} complete (${(batch + 1) * batchSize} rows)`);
    }

    // Seed 2,500 realistic notifications for perfUser
    const notifRows = Array.from({ length: 2500 }, (_, i) => ({
      organizationId: perfOrg.id,
      userId: perfUser.id,
      agreementId: sampleIdsForExtras[i % sampleIdsForExtras.length],
      eventType: i % 3 === 0 ? 'AGREEMENT_COMPLETED' : i % 2 === 0 ? 'AGREEMENT_SIGNED' : 'AGREEMENT_SENT',
      title: `Benchmark notification #${i + 1}`,
      body: `Automated notification record #${i + 1} for scale testing.`,
      linkPath: `/app/agreements/${sampleIdsForExtras[i % sampleIdsForExtras.length]}`,
      isRead: i >= 120,
      readAt: i >= 120 ? new Date(now - 3_600_000) : null,
      dedupeKey: `perf-notif-${i + 1}`,
      createdAt: new Date(now - (2500 - i) * 60_000),
    }));
    await prisma.notification.createMany({ data: notifRows, skipDuplicates: true });

    // Seed 1,000 realistic scheduled reminders (future, so scheduler doesn't fire prematurely)
    const reminderRows = Array.from({ length: 1000 }, (_, i) => ({
      organizationId: perfOrg.id,
      agreementId: sampleIdsForExtras[i % sampleIdsForExtras.length],
      createdByUserId: perfUser.id,
      recipientType: 'SIGNER',
      recipientEmail: `party.${(i % 500) + 1}@bench.example`,
      recipientName: `Counterparty Signer ${(i % 500) + 1}`,
      reminderType: 'AUTO_EXPIRING',
      isAuto: true,
      autoKey: `perf-rem-${i + 1}`,
      scheduledFor: new Date(now + (i + 1) * 3_600_000),
      status: i < 200 ? 'SENT' : 'PENDING',
      sentAt: i < 200 ? new Date(now - 3_600_000) : null,
    }));
    await prisma.reminder.createMany({ data: reminderRows, skipDuplicates: true });

    // Run ANALYZE on key tables so Postgres query planner statistics reflect 25k rows
    await prisma.$executeRawUnsafe(`ANALYZE agreements;`);
    await prisma.$executeRawUnsafe(`ANALYZE agreement_parties;`);
    await prisma.$executeRawUnsafe(`ANALYZE audit_events;`);
    await prisma.$executeRawUnsafe(`ANALYZE notifications;`);
    await prisma.$executeRawUnsafe(`ANALYZE reminders;`);

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
    console.log(
      `[seed-large-test] Done in ${elapsedSec}s: 25,000 agreements, 25,000 parties, 25,000 audit_events, 2,500 notifications, 1,000 reminders.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[seed-large-test] Failed:', err);
  process.exit(1);
});
