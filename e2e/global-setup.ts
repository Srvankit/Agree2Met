import { execSync, spawn } from 'node:child_process';
import path from 'node:path';

export default async function globalSetup() {
  // Flush stale Redis BullMQ/rate-limit keys from earlier integration test runs
  try {
    execSync('docker exec agree2met-redis redis-cli FLUSHDB', { stdio: 'ignore' });
  } catch {
    // Ignore if Redis CLI via docker is unavailable
  }

  const serverDir = path.resolve(process.cwd(), 'server');
  const child = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['tsx', 'src/workers/index.ts'],
    {
      cwd: serverDir,
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NODE_ENV: 'development',
        CLIENT_URL: 'http://localhost:5173',
        AI_PROVIDER: 'fake',
        AI_MODEL: 'fake-e2e-model',
      },
    },
  );

  child.stdout?.on('data', (d) => process.stdout.write(`[worker] ${d}`));
  child.stderr?.on('data', (d) => process.stderr.write(`[worker] ${d}`));

  // Give the worker process a moment to connect to Redis/PostgreSQL
  await new Promise((r) => setTimeout(r, 1500));

  return async () => {
    if (!child.killed) {
      if (process.platform === 'win32' && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    }

    // Remove temporary E2E-created agreements and test accounts so dev seed counts (e.g. 62 Acme rows) stay deterministic
    const cleanupScript = `
      import { PrismaClient } from '@prisma/client';
      const prisma = new PrismaClient();
      async function run() {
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
      }
      run().finally(() => prisma.$disconnect());
    `;
    try {
      execSync(`${process.platform === 'win32' ? 'npx.cmd' : 'npx'} tsx -e "${cleanupScript.replace(/\n/g, ' ').replace(/"/g, '\\"')}"`, {
        cwd: serverDir,
        stdio: 'inherit',
      });
    } catch (err) {
      console.warn('Best-effort E2E DB cleanup failed:', err);
    }
  };
}
