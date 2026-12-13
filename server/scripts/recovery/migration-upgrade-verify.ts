import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

const serverDir = process.cwd();
dotenv.config({ path: path.resolve(serverDir, '.env.test'), override: false });
process.env.NODE_ENV = 'test';

if (process.argv.includes('--allow-non-test')) {
  process.env.ALLOW_NON_TEST_RECOVERY = 'true';
}

assertIsolatedTestEnvironment('B4 migration upgrade verification');

const DATABASE_URL = process.env.DATABASE_URL!;
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379/2';
const STORAGE_BUCKET = process.env.STORAGE_BUCKET || 'agree2met-test';
const PORT = 5059;

async function main() {
  const { auditService } = await import('../../src/services/audit.service.js');
  const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });

  try {
    const migrateStatus = execFileSync('npx', ['prisma', 'migrate', 'status'], {
      cwd: serverDir,
      env: { ...process.env, DATABASE_URL },
      encoding: 'utf8',
      shell: true,
    });
    console.log('=== PRISMA_MIGRATE_STATUS ===');
    console.log(migrateStatus.trim());

    const [
      users,
      organizations,
      agreements,
      parties,
      clauses,
      versions,
      auditEvents,
      notifications,
      aiConversations,
      attachments,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.organization.count(),
      prisma.agreement.count(),
      prisma.agreementParty.count(),
      prisma.agreementClause.count(),
      prisma.agreementVersion.count(),
      prisma.auditEvent.count(),
      prisma.notification.count(),
      prisma.aiConversation.count(),
      prisma.agreementAttachment.count(),
    ]);

    const rowCounts = {
      users,
      organizations,
      agreements,
      parties,
      clauses,
      versions,
      auditEvents,
      notifications,
      aiConversations,
      attachments,
    };

    const allAgreements = await prisma.agreement.findMany({
      select: { id: true, referenceNumber: true, title: true, status: true },
      orderBy: { createdAt: 'asc' },
    });

    let validChains = 0;
    const brokenChains: string[] = [];
    for (const agr of allAgreements) {
      const chainRes = await auditService.verifyChain(agr.id);
      if (chainRes.isValid) {
        validChains++;
      } else {
        brokenChains.push(agr.id);
      }
    }

    // Boot HEAD server against the migrated DB and exercise login + list + open agreement
    const apiLogs: string[] = [];
    const api = spawn(process.execPath, [path.join(serverDir, 'dist/server.js')], {
      cwd: serverDir,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        LOG_LEVEL: 'info',
        PORT: String(PORT),
        DATABASE_URL,
        REDIS_URL,
        STORAGE_BUCKET,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    api.stdout?.on('data', (c) => apiLogs.push(c.toString('utf8')));
    api.stderr?.on('data', (c) => apiLogs.push(c.toString('utf8')));

    try {
      let readyOk = false;
      let lastFetchErr = '';
      for (let i = 0; i < 80; i++) {
        if (api.exitCode !== null) {
          throw new Error(`HEAD server exited early with code ${api.exitCode}. Logs:\n${apiLogs.join('')}`);
        }
        try {
          const r = await fetch(`http://127.0.0.1:${PORT}/health/live`);
          if (r.ok) {
            readyOk = true;
            break;
          }
          lastFetchErr = `HTTP ${r.status}: ${await r.text()}`;
        } catch (err: any) {
          lastFetchErr = err?.message || String(err);
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      if (!readyOk) {
        throw new Error(
          `HEAD server failed to boot against migrated DB (${lastFetchErr}, exitCode=${api.exitCode}). Logs:\n${apiLogs.join('')}`,
        );
      }

      const loginRes = await fetch(`http://127.0.0.1:${PORT}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ email: 'alex@agree2met.com', password: 'Demo@1234' }),
      });
      const setCookies =
        typeof (loginRes.headers as any).getSetCookie === 'function'
          ? ((loginRes.headers as any).getSetCookie() as string[])
          : [];
      const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
      if (!loginRes.ok || !cookieHeader) {
        throw new Error(`Login on migrated DB failed: ${loginRes.status}`);
      }

      const userRow = await prisma.user.findUnique({ where: { email: 'alex@agree2met.com' } });
      const member = await prisma.organizationMember.findFirst({
        where: { userId: userRow!.id },
        select: { organizationId: true },
      });

      const listRes = await fetch(`http://127.0.0.1:${PORT}/api/v1/agreements`, {
        headers: { Cookie: cookieHeader, 'X-Organization-ID': member!.organizationId },
      });
      const listBody = (await listRes.json()) as any;
      const firstId = listBody?.data?.[0]?.id;
      if (!listRes.ok || !firstId) {
        throw new Error(`Failed listing agreements on migrated DB: ${listRes.status} ${JSON.stringify(listBody)}`);
      }

      const detailRes = await fetch(`http://127.0.0.1:${PORT}/api/v1/agreements/${firstId}`, {
        headers: { Cookie: cookieHeader, 'X-Organization-ID': member!.organizationId },
      });
      const detailBody = (await detailRes.json()) as any;

      const result = {
        rowCounts,
        totalAgreementsVerified: allAgreements.length,
        validChains,
        brokenChains,
        appSmoke: {
          loginStatus: loginRes.status,
          listStatus: listRes.status,
          listCount: Array.isArray(listBody?.data) ? listBody.data.length : 0,
          detailStatus: detailRes.status,
          openedAgreementId: detailBody?.data?.id,
          referenceNumber: detailBody?.data?.referenceNumber,
          agreementStatus: detailBody?.data?.status,
        },
      };

      console.log('=== B4_MIGRATION_VERIFY_RESULT ===');
      console.log(JSON.stringify(result, null, 2));

      if (brokenChains.length > 0 || !detailRes.ok || users < 1 || agreements < 1) {
        process.exitCode = 1;
      }
    } finally {
      api.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 600));
      if (api.exitCode === null) api.kill('SIGKILL');
    }
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

main().catch((err) => {
  console.error('B4 migration verify failed:', err);
  process.exit(1);
});
