import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { assertIsolatedTestEnvironment } from '../server/test-support/test-guard';

function parseDotEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function loadIsolatedE2eEnv() {
  const serverDir = path.resolve(process.cwd(), 'server');
  const testEnvPath = path.join(serverDir, '.env.test');
  const fileEnv = fs.existsSync(testEnvPath) ? parseDotEnvFile(testEnvPath) : {};
  const merged = { ...fileEnv, ...process.env };
  return {
    ...merged,
    NODE_ENV: 'test',
    PORT: merged.PORT || '5000',
    CLIENT_URL: merged.CLIENT_URL || 'http://localhost:5173',
    DATABASE_URL:
      merged.DATABASE_URL ||
      'postgresql://agree2met:agree2met_dev_pass@localhost:5433/agree2met_test?schema=public',
    REDIS_URL: merged.REDIS_URL || 'redis://localhost:6379/1',
    REDIS_KEY_PREFIX: merged.REDIS_KEY_PREFIX || 'agree2met_test',
    STORAGE_BUCKET: merged.STORAGE_BUCKET || 'agree2met-test',
    AI_PROVIDER: 'fake',
    AI_MODEL: 'fake-e2e-model',
    RATE_LIMIT_MAX: '2000',
    REGISTRATION_MODE: merged.REGISTRATION_MODE || 'open',
    OPS_TOKEN: merged.OPS_TOKEN || 'agree2met_e2e_test_only_ops_token_min_32_chars',
  };
}

export default async function globalSetup() {
  const serverDir = path.resolve(process.cwd(), 'server');
  const e2eEnv = loadIsolatedE2eEnv();

  // Fail closed if environment does not point at isolated *_test / *-test / Redis DB 1 targets
  assertIsolatedTestEnvironment('playwright-global-setup', e2eEnv);

  // Prepare isolated test DB schema, seed baseline data, test bucket & flush Redis test DB 1
  execSync(`${process.platform === 'win32' ? 'npx.cmd' : 'npx'} tsx scripts/prepare-test-env.ts`, {
    cwd: serverDir,
    env: e2eEnv,
    stdio: 'inherit',
  });

  const workerLogPath = path.resolve(process.cwd(), 'e2e/artifacts/worker.log');
  fs.mkdirSync(path.dirname(workerLogPath), { recursive: true });
  fs.writeFileSync(workerLogPath, '');
  const appendWorkerLog = (chunk: string) => {
    try {
      fs.appendFileSync(workerLogPath, chunk);
    } catch {
      // ignore logging write failure
    }
  };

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
      appendWorkerLog(text);
      if (
        text.includes('Worker runtime & BullMQ cron schedules ready') ||
        text.includes('Registered repeatable BullMQ cron schedules')
      ) {
        resolve();
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', (d) => {
      const text = d.toString();
      process.stderr.write(`[worker] ${text}`);
      appendWorkerLog(`[stderr] ${text}`);
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code !== null && code !== 0) {
        reject(new Error(`E2E worker exited prematurely with code ${code}`));
      }
    });
    // Fallback readiness event if pino suppresses stdout in NODE_ENV=test
    // eslint-disable-next-line no-restricted-syntax
    setTimeout(resolve, 2500);
  });

  return async () => {
    if (!child.killed) {
      if (process.platform === 'win32' && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    }

    try {
      execSync(`${process.platform === 'win32' ? 'npx.cmd' : 'npx'} tsx scripts/cleanup-e2e.ts`, {
        cwd: serverDir,
        env: e2eEnv,
        stdio: 'inherit',
      });
    } catch (err) {
      console.warn('Best-effort E2E DB cleanup failed:', err);
    }
  };
}
