import { Request, Response } from 'express';
import { checkDatabaseHealth } from '../../config/db.js';
import { checkRedisHealth } from '../../config/redis.js';
import { storageService } from '../../services/storage.service.js';
import { emailService } from '../../services/email.service.js';
import { sendSuccess, sendError } from '../../utils/response.js';

const START_TIME = Date.now();

async function withHealthTimeout(probe: Promise<boolean>, timeoutMs = 2500): Promise<boolean> {
  return Promise.race([
    probe.catch(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs).unref()),
  ]);
}

/**
 * Liveness probe: confirms the Node.js process and HTTP event loop are up.
 * Never depends on downstream DB/Redis/S3/SMTP connectivity.
 */
export async function livenessController(_req: Request, res: Response): Promise<void> {
  const uptimeSeconds = Math.floor((Date.now() - START_TIME) / 1000);
  sendSuccess(
    res,
    {
      status: 'alive',
      version: '1.0.0',
      uptimeSeconds,
      pid: process.pid,
      timestamp: new Date().toISOString(),
    },
    'Service process is alive.',
    200,
  );
}

/**
 * Readiness probe: verifies critical stateful dependencies (PostgreSQL, Redis, S3 storage)
 * required to serve API traffic. SMTP outage is reported without failing readiness since
 * transactional emails use the durable PostgreSQL outbox + retry queue.
 */
export async function readinessController(_req: Request, res: Response): Promise<void> {
  const [databaseHealthy, redisHealthy, storageHealthy, smtpHealthy] = await Promise.all([
    withHealthTimeout(checkDatabaseHealth()),
    withHealthTimeout(checkRedisHealth()),
    withHealthTimeout(storageService.checkStorageHealth()),
    withHealthTimeout(emailService.checkSmtpHealth()),
  ]);

  const ready = databaseHealthy && redisHealthy && storageHealthy;
  const uptimeSeconds = Math.floor((Date.now() - START_TIME) / 1000);

  const payload = {
    status: ready ? (smtpHealthy ? 'ready' : 'ready_degraded_smtp') : 'not_ready',
    version: '1.0.0',
    uptimeSeconds,
    timestamp: new Date().toISOString(),
    services: {
      database: databaseHealthy,
      redis: redisHealthy,
      storage: storageHealthy,
      smtp: smtpHealthy,
    },
  };

  if (ready) {
    sendSuccess(res, payload, 'Service is ready to receive traffic.', 200);
  } else {
    sendError(
      res,
      'SERVICE_UNAVAILABLE',
      'One or more critical dependencies are not ready.',
      503,
      [payload],
    );
  }
}

export async function healthCheckController(_req: Request, res: Response): Promise<void> {
  const [databaseHealthy, redisHealthy, storageHealthy, smtpHealthy] = await Promise.all([
    withHealthTimeout(checkDatabaseHealth()),
    withHealthTimeout(checkRedisHealth()),
    withHealthTimeout(storageService.checkStorageHealth()),
    withHealthTimeout(emailService.checkSmtpHealth()),
  ]);

  const allHealthy = databaseHealthy && redisHealthy && storageHealthy && smtpHealthy;
  const uptimeSeconds = Math.floor((Date.now() - START_TIME) / 1000);

  const payload = {
    status: allHealthy ? 'healthy' : 'degraded',
    version: '1.0.0',
    uptimeSeconds,
    timestamp: new Date().toISOString(),
    services: {
      database: databaseHealthy,
      redis: redisHealthy,
      storage: storageHealthy,
      smtp: smtpHealthy,
    },
  };

  if (allHealthy) {
    sendSuccess(res, payload, 'All system services operational.', 200);
  } else {
    // Per requirements: Return 503 if any dependency is unhealthy
    sendError(
      res,
      'SERVICE_UNAVAILABLE',
      'One or more system services are unhealthy.',
      503,
      [payload],
    );
  }
}
