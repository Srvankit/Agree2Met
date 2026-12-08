import { execFileSync } from 'node:child_process';
import path from 'node:path';

const SERVER_DIR = path.resolve(process.cwd(), 'server');

function runHelper<T = any>(cmd: string, ...args: string[]): T {
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL:
      process.env.DATABASE_URL ||
      'postgresql://agree2met:agree2met_dev_pass@localhost:5433/agree2met_test?schema=public',
    REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379/1',
    REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX || 'agree2met_test',
    STORAGE_BUCKET: process.env.STORAGE_BUCKET || 'agree2met-test',
  };
  const tsxCli = path.resolve(SERVER_DIR, 'node_modules/tsx/dist/cli.mjs');
  const stdout = execFileSync(
    process.execPath,
    [tsxCli, 'scripts/e2e-test-helper.ts', cmd, ...args],
    { cwd: SERVER_DIR, env, encoding: 'utf8' },
  );
  const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
  return JSON.parse(lines[lines.length - 1]);
}

export const testDb = {
  getAcmeIds: () => runHelper<{ acmeOrgId: string; globexOrgId: string; alexUserId: string }>('get-acme-ids'),
  expireAgreement: (agreementId: string) => runHelper<{ expiredCount: number }>('expire-agreement', agreementId),
  tamperAgreement: (agreementId: string) => runHelper<{ ok: boolean; clauseId: string }>('tamper-agreement', agreementId),
  setStorageQuota: (orgId: string, bytes: number) =>
    runHelper<{ ok: boolean }>('set-storage-quota', orgId, String(bytes)),
  triggerDueReminder: (agreementId: string, emailOverride?: string) =>
    runHelper('trigger-due-reminder', agreementId, ...(emailOverride ? [emailOverride] : [])),
  setAiQuotaUsed: (orgId: string, count: number) =>
    runHelper<{ orgDailyLimit: number }>('set-ai-quota', orgId, String(count)),
  getOrgMetrics: (orgId: string) =>
    runHelper<{
      total: number;
      completed: number;
      running: number;
      pendingSignatures: number;
      expired: number;
      completionRate: number;
      thisMonth: {
        totalCreated: number;
        totalCompleted: number;
        completionRate: number;
      };
    }>('get-org-metrics', orgId),
  parsePdf: (filePath: string) => runHelper<{ text: string; numpages: number }>('parse-pdf', filePath),
  clearLockout: (email: string) => runHelper('clear-lockout', email),
};
