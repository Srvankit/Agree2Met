import { spawn } from 'node:child_process';
import path from 'node:path';
import dotenv from 'dotenv';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

const serverDir = process.cwd();
dotenv.config({ path: path.resolve(serverDir, '.env.test'), override: true });
process.env.NODE_ENV = 'test';

const PORT = 5057;
const DATABASE_URL = process.env.DATABASE_URL!;
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379/1';
const BULLMQ_PREFIX = process.env.REDIS_KEY_PREFIX || 'agree2met_test';
const STORAGE_BUCKET = process.env.STORAGE_BUCKET || 'agree2met-test';

assertIsolatedTestEnvironment('B3 live requestId trace');

const traceId = `trace-11g-${Date.now()}`;

function spawnService(entryRel: string, label: string, extraEnv: Record<string, string>) {
  const logs: string[] = [];
  const child = spawn(process.execPath, [path.join(serverDir, entryRel)], {
    cwd: serverDir,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL,
      REDIS_URL,
      BULLMQ_PREFIX,
      STORAGE_BUCKET,
      PORT: String(PORT),
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  const collect = (chunk: Buffer) => {
    buf += chunk.toString('utf8');
    const parts = buf.split(/\r?\n/);
    buf = parts.pop() || '';
    for (const line of parts) {
      if (line.trim()) logs.push(`[${label}] ${line}`);
    }
  };
  child.stdout?.on('data', collect);
  child.stderr?.on('data', collect);
  return { child, logs };
}

async function waitForReady(apiLogs: string[]) {
  let lastErr = '';
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/health/ready`);
      if (res.ok) return;
      lastErr = `HTTP ${res.status}: ${await res.text()}`;
    } catch (err: any) {
      lastErr = err?.message || String(err);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  console.error('API logs before timeout:', apiLogs.slice(-20));
  throw new Error(`Timed out waiting for API /health/ready (${lastErr})`);
}

async function main() {
  const api = spawnService('dist/server.js', 'API', {});
  const worker = spawnService('dist/workers/index.js', 'WORKER', {});

  try {
    await waitForReady(api.logs);

    const res = await fetch(`http://127.0.0.1:${PORT}/api/v1/dev/test-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Request-Id': traceId,
      },
      body: JSON.stringify({ to: 'b3-trace@example.com', name: 'B3 Trace' }),
    });

    const body = await res.json();
    console.log('HTTP_STATUS:', res.status);
    console.log('HTTP_RESPONSE_REQUEST_ID_HEADER:', res.headers.get('x-request-id'));
    console.log('HTTP_BODY:', JSON.stringify(body));

    // Wait up to 8s for worker log containing traceId & 'completed'
    for (let i = 0; i < 32; i++) {
      if (worker.logs.some((l) => l.includes(traceId) && l.includes('Email job completed successfully'))) {
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    const redis = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
    const queue = new Queue('transactional-email-queue', {
      connection: redis,
      prefix: BULLMQ_PREFIX,
    });
    const completed = await queue.getCompleted(0, 20);
    const matchingJob = completed.find((j) => (j.data as any)?.requestId === traceId);
    console.log(
      'BULLMQ_JOB:',
      matchingJob
        ? JSON.stringify({ id: matchingJob.id, name: matchingJob.name, data: matchingJob.data })
        : 'NOT_FOUND',
    );
    await queue.close();
    await redis.quit();

    console.log('--- MATCHING TRACE LOGS ---');
    for (const line of [...api.logs, ...worker.logs]) {
      if (line.includes(traceId)) {
        console.log(line);
      }
    }
  } finally {
    api.child.kill('SIGTERM');
    worker.child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 1000));
    if (!api.child.killed) api.child.kill('SIGKILL');
    if (!worker.child.killed) worker.child.kill('SIGKILL');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
