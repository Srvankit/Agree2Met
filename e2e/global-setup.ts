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
  };
}
