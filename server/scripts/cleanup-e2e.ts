import dotenv from 'dotenv';
import path from 'node:path';
import { assertIsolatedTestEnvironment } from '../test-support/test-guard.js';

const testEnvPath = path.resolve(process.cwd(), '.env.test');
dotenv.config({ path: testEnvPath });

assertIsolatedTestEnvironment('playwright-global-teardown');

async function main(): Promise<void> {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const ags = await prisma.agreement.findMany({
      where: { title: { startsWith: 'E2E ' } },
      select: { id: true },
    });
    const ids = ags.map((a) => a.id);
    if (ids.length > 0) {
      await prisma.notification.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.reminder.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.integrityCheck.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.agreementAttachment.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.agreementDocument.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.reviewResponse.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.signature.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.signatureRequest.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.auditEvent.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.agreementVersion.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.agreementClause.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.agreementParty.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.agreementPaymentTerm.deleteMany({ where: { agreementId: { in: ids } } });
      await prisma.agreement.deleteMany({ where: { id: { in: ids } } });
    }

    const users = await prisma.user.findMany({
      where: { email: { startsWith: 'e2e-reg-' } },
      select: { id: true },
    });
    const uids = users.map((u) => u.id);
    if (uids.length > 0) {
      await prisma.activityLog.deleteMany({ where: { userId: { in: uids } } });
      await prisma.organizationMember.deleteMany({ where: { userId: { in: uids } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: uids } } });
      await prisma.userProfile.deleteMany({ where: { userId: { in: uids } } });
      await prisma.user.deleteMany({ where: { id: { in: uids } } });
    }

    await prisma.organization.deleteMany({ where: { billingEmail: { startsWith: 'e2e-reg-' } } });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[cleanup-e2e] Failed:', err);
  process.exit(1);
});
