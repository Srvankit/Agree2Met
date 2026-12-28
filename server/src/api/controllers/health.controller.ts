import crypto from 'node:crypto';
import { Request, Response } from 'express';
import { env } from '../../config/env.js';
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

function isOpsAuthorized(req: Request): boolean {
  const configuredToken = (process.env.OPS_TOKEN || env.OPS_TOKEN || '').trim();
  if (!configuredToken) return false;

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
  const headerToken = bearerMatch?.[1]?.trim()
    || (typeof req.headers['x-ops-token'] === 'string' ? req.headers['x-ops-token'].trim() : '');

  if (!headerToken) return false;

  const expectedBuf = Buffer.from(configuredToken, 'utf8');
  const actualBuf = Buffer.from(headerToken, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Readiness probe: verifies critical stateful dependencies (PostgreSQL, Redis, S3 storage)
 * required to serve API traffic. SMTP outage is reported without failing readiness since
 * transactional emails use the durable PostgreSQL outbox + retry queue.
 *
 * Public callers receive only minimal readiness status; detailed dependency diagnostics
 * require a valid OPS_TOKEN (Bearer token or X-Ops-Token).
 */
export async function readinessController(req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const authorized = isOpsAuthorized(req);

  const [databaseHealthy, redisHealthy, storageHealthy, smtpHealthy] = await Promise.all([
    withHealthTimeout(checkDatabaseHealth()),
    withHealthTimeout(checkRedisHealth()),
    withHealthTimeout(storageService.checkStorageHealth()),
    authorized ? withHealthTimeout(emailService.checkSmtpHealth()) : Promise.resolve(true),
  ]);

  const ready = databaseHealthy && redisHealthy && storageHealthy;

  if (!authorized) {
    if (ready) {
      sendSuccess(res, { status: 'ready' }, 'Service is ready to receive traffic.', 200);
    } else {
      sendError(res, 'SERVICE_UNAVAILABLE', 'Service is not ready.', 503, []);
    }
    return;
  }

  const uptimeSeconds = Math.floor((Date.now() - START_TIME) / 1000);
  const emailProvider = emailService.getProvider();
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
    ...(emailProvider === 'brevo'
      ? {
          email: {
            provider: 'brevo',
            checkMode: 'config_only',
            configValid: smtpHealthy,
            connectivityVerified: false,
          },
        }
      : {}),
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
  const emailProvider = emailService.getProvider();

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
    ...(emailProvider === 'brevo'
      ? {
          email: {
            provider: 'brevo',
            checkMode: 'config_only',
            configValid: smtpHealthy,
            connectivityVerified: false,
          },
        }
      : {}),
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
