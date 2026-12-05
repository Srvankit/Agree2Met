import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

function loadIsolatedE2eEnv() {
  const serverDir = path.resolve(process.cwd(), 'server');
  const testEnvPath = path.join(serverDir, '.env.test');
  if (fs.existsSync(testEnvPath)) {
    dotenv.config({ path: testEnvPath });
  }
  return {
    ...process.env,
    NODE_ENV: 'test',
    PORT: process.env.PORT || '5000',
    CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
    DATABASE_URL:
      process.env.DATABASE_URL ||
      'postgresql://agree2met:agree2met_dev_pass@localhost:5433/agree2met_test?schema=public',
    REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379/1',
    REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX || 'agree2met_test',
    STORAGE_BUCKET: process.env.STORAGE_BUCKET || 'agree2met-test',
    AI_PROVIDER: 'fake',
    AI_MODEL: 'fake-e2e-model',
    RATE_LIMIT_MAX: '2000',
  };
}

export default async function globalSetup() {
  const serverDir = path.resolve(process.cwd(), 'server');
  const e2eEnv = loadIsolatedE2eEnv();

  // Fail closed if environment does not point at isolated *_test / *-test / Redis DB 1 targets
  execSync(
    `${process.platform === 'win32' ? 'npx.cmd' : 'npx'} tsx -e "import { assertIsolatedTestEnvironment } from './src/utils/test-guard.js'; assertIsolatedTestEnvironment('playwright-global-setup');"`,
    { cwd: serverDir, env: e2eEnv, stdio: 'inherit' },
  );

  // Prepare isolated test DB schema, seed baseline data, test bucket & flush Redis test DB 1
  execSync(`${process.platform === 'win32' ? 'npx.cmd' : 'npx'} tsx scripts/prepare-test-env.ts`, {
    cwd: serverDir,
    env: e2eEnv,
    stdio: 'inherit',
  });

  const child = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['tsx', 'src/workers/index.ts'],
    {
      cwd: serverDir,
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: e2eEnv,
    },
  );

  await new Promise<void>((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      const text = chunk.toString();
      process.stdout.write(`[worker] ${text}`);
      if (text.includes('Initializing Agree2Met background worker runtime') || text.includes('cron-scheduler')) {
        resolve();
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', (d) => process.stderr.write(`[worker] ${d}`));
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code !== null && code !== 0) {
        reject(new Error(`E2E worker exited prematurely with code ${code}`));
      }
    });
    // Fallback readiness event if pino suppresses stdout in NODE_ENV=test
    // eslint-disable-next-line no-restricted-syntax
    setTimeout(resolve, 1200);
  });

  return async () => {
    if (!child.killed) {
      if (process.platform === 'win32' && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    }

    const cleanupScript = `
      import { PrismaClient } from '@prisma/client';
      import { assertIsolatedTestEnvironment } from './src/utils/test-guard.js';
      assertIsolatedTestEnvironment('playwright-global-teardown');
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
        env: e2eEnv,
        stdio: 'inherit',
      });
    } catch (err) {
      console.warn('Best-effort E2E DB cleanup failed:', err);
    }
  };
}
