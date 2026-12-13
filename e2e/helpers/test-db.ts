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
  expireAgreement: (agreementId: string, simulatedIso?: string) =>
    runHelper<{ ok: boolean; agreementId: string; simulatedNow: string; expiredCount: number }>(
      'expire-agreement',
      agreementId,
      ...(simulatedIso ? [simulatedIso] : []),
    ),
  inspectSigningState: (agreementId: string) =>
    runHelper<{
      agreement: Record<string, any> | null;
      signatureRequests: Array<Record<string, any>>;
      auditEvents: Array<Record<string, any>>;
    }>('inspect-signing-state', agreementId),
  tamperAgreement: (agreementId: string) => runHelper<{ ok: boolean; clauseId: string }>('tamper-agreement', agreementId),
  setStorageQuota: (orgId: string, bytes: number) =>
    runHelper<{ ok: boolean }>('set-storage-quota', orgId, String(bytes)),
  triggerDueReminder: (agreementId: string, emailOverride?: string, simulatedIso?: string) =>
    runHelper<{
      ok: boolean;
      updated: number;
      result: { claimed: number; sent: number; deferred: number; cancelled: number; failed: number };
      deferred: { enqueuedCount: number };
      reminders: Array<Record<string, any>>;
    }>(
      'trigger-due-reminder',
      agreementId,
      ...(emailOverride ? [emailOverride] : simulatedIso ? [''] : []),
      ...(simulatedIso ? [simulatedIso] : []),
    ),
  inspectMailState: (opts?: { agreementId?: string; recipientEmail?: string }) =>
    runHelper<{
      reminders: Array<Record<string, any>>;
      deliveries: Array<Record<string, any>>;
      cronRepeatables: Array<Record<string, any>>;
      cronCounts: Record<string, number>;
      emailCounts: Record<string, number>;
    }>('inspect-mail-state', opts?.agreementId || '-', opts?.recipientEmail || '-'),
  setAiQuotaUsed: (orgId: string, count: number) =>
    runHelper<{ orgDailyLimit: number }>('set-ai-quota', orgId, String(count)),
  setAiEnabled: (orgId: string, enabled: boolean) =>
    runHelper<{ ok: boolean; orgId: string; aiEnabled: boolean }>('set-ai-enabled', orgId, String(enabled)),
  resetNotificationPrefs: (userId: string) =>
    runHelper<{ ok: boolean; userId: string }>('reset-notification-prefs', userId),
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
