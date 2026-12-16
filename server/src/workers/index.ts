import fs from 'node:fs';
import { Worker } from 'bullmq';
import { createEmailWorker } from './email.worker.js';
import { createPdfWorker } from './pdf.worker.js';
import { createCronWorker, registerCronSchedules } from './cron.worker.js';
import { createIntegrityWorker } from './integrity.worker.js';
import { logger } from '../utils/logger.js';
import { prisma } from '../config/db.js';
import { redis } from '../config/redis.js';
import { closeQueues } from '../queues/index.js';

export type WorkerRole = 'pdf' | 'email' | 'cron-scheduler' | 'integrity';

const ALL_WORKER_ROLES: WorkerRole[] = ['pdf', 'email', 'cron-scheduler', 'integrity'];
const HEARTBEAT_PATH = '/tmp/worker-heartbeat';

export function resolveWorkerRoles(rawRole = process.env.WORKER_ROLE): Set<WorkerRole> {
  const normalized = (rawRole || 'all').trim().toLowerCase();
  if (!normalized || normalized === 'all') {
    return new Set(ALL_WORKER_ROLES);
  }
  const tokens = normalized
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const roles = new Set<WorkerRole>();
  for (const token of tokens) {
    if (token === 'all') {
      return new Set(ALL_WORKER_ROLES);
    }
    if (token === 'pdf' || token === 'email' || token === 'cron-scheduler' || token === 'integrity') {
      roles.add(token);
      continue;
    }
    throw new Error(
      `Unsupported WORKER_ROLE token "${token}". Allowed values: all, pdf, email, cron-scheduler, integrity.`,
    );
  }
  if (roles.size === 0) {
    return new Set(ALL_WORKER_ROLES);
  }
  return roles;
}

function writeHeartbeat() {
  try {
    fs.writeFileSync(HEARTBEAT_PATH, String(Date.now()), 'utf8');
  } catch {
    // Non-fatal if /tmp is unavailable on Windows host dev runs
  }
}

export async function startWorkerRuntime() {
  const roles = resolveWorkerRoles(process.env.WORKER_ROLE);
  const roleList = Array.from(roles);
  logger.info({ roles: roleList }, 'Initializing Agree2Met background worker runtime...');

  const activeWorkers: Worker[] = [];

  if (roles.has('email')) {
    activeWorkers.push(createEmailWorker());
  }
  if (roles.has('pdf')) {
    activeWorkers.push(createPdfWorker());
  }
  if (roles.has('integrity')) {
    activeWorkers.push(createIntegrityWorker());
  }
  if (roles.has('cron-scheduler')) {
    activeWorkers.push(createCronWorker());
    await registerCronSchedules()
      .then(() => {
        logger.info('Worker runtime & BullMQ cron schedules ready');
      })
      .catch((err) => {
        logger.error({ err }, 'Failed to register BullMQ repeatable cron schedules');
      });
  } else {
    logger.info({ roles: roleList }, 'Worker runtime ready');
  }

  writeHeartbeat();
  const heartbeatTimer = setInterval(writeHeartbeat, 15_000);
  heartbeatTimer.unref();

  let shuttingDown = false;
  async function handleShutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(heartbeatTimer);
    logger.info({ signal, roles: roleList }, `Received ${signal}. Shutting down worker process gracefully...`);
    try {
      await Promise.allSettled(activeWorkers.map((w) => w.close()));
      await closeQueues();
      await prisma.$disconnect();
      await redis.quit();
      logger.info('Worker process shutdown complete');
      process.exit(0);
    } catch (error) {
      logger.error({ error }, 'Error during worker graceful shutdown');
      process.exit(1);
    }
  }

  process.on('SIGTERM', () => void handleShutdown('SIGTERM'));
  process.on('SIGINT', () => void handleShutdown('SIGINT'));
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  /workers[\\/]index\.(ts|js|mjs|cjs)$/.test(process.argv[1]);

if (isEntrypoint) {
  void startWorkerRuntime();
}
