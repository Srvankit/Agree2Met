import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { Writable } from 'node:stream';
import pino from 'pino';
import { app } from '../../src/app.js';
import * as dbConfig from '../../src/config/db.js';
import * as redisConfig from '../../src/config/redis.js';
import { storageService } from '../../src/services/storage.service.js';
import { emailService } from '../../src/services/email.service.js';
import { transactionalEmailQueue } from '../../src/queues/index.js';
import { getRequestId, runWithRequestId } from '../../src/utils/request-context.js';

describe('GET /api/v1/health Integration', () => {
  it('returns 200 with all dependencies healthy', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('healthy');
    expect(response.body.data.version).toBe('1.0.0');
    expect(typeof response.body.data.uptimeSeconds).toBe('number');
    expect(response.body.data.services).toEqual({
      database: true,
      redis: true,
      storage: true,
      smtp: true,
    });
  });

  it('returns 503 when a dependency check fails', async () => {
    const dbSpy = vi.spyOn(dbConfig, 'checkDatabaseHealth').mockResolvedValueOnce(false);

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(503);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(response.body.error.details[0].services.database).toBe(false);

    dbSpy.mockRestore();
  });

  it('liveness (/health/live) returns 200 even when database, redis, and storage are down', async () => {
    const dbSpy = vi.spyOn(dbConfig, 'checkDatabaseHealth').mockResolvedValue(false);
    const redisSpy = vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue(false);
    const storageSpy = vi.spyOn(storageService, 'checkStorageHealth').mockResolvedValue(false);

    const resApi = await request(app).get('/api/v1/health/live');
    const resRoot = await request(app).get('/health/live');

    expect(resApi.status).toBe(200);
    expect(resApi.body.data.status).toBe('alive');
    expect(typeof resApi.body.data.pid).toBe('number');
    expect(resRoot.status).toBe(200);
    expect(resRoot.body.data.status).toBe('alive');

    dbSpy.mockRestore();
    redisSpy.mockRestore();
    storageSpy.mockRestore();
  });

  it('readiness (/health/ready) stays minimal publicly and exposes detailed services only with valid OPS_TOKEN', async () => {
    const prevOps = process.env.OPS_TOKEN;
    process.env.OPS_TOKEN = 'test-ops-token-health-readiness-64bytes-check';
    try {
      const publicOkRes = await request(app).get('/api/v1/health/ready');
      expect(publicOkRes.status).toBe(200);
      expect(publicOkRes.headers['x-api-version']).toBe('1.0.0');
      expect(publicOkRes.body.data).toEqual({ status: 'ready' });
      expect(publicOkRes.body.data.services).toBeUndefined();

      const wrongTokRes = await request(app)
        .get('/health/ready')
        .set('Authorization', 'Bearer wrong-token');
      expect(wrongTokRes.status).toBe(200);
      expect(wrongTokRes.body.data).toEqual({ status: 'ready' });
      expect(wrongTokRes.body.data.services).toBeUndefined();

      const smtpDownPublic = vi.spyOn(emailService, 'checkSmtpHealth').mockResolvedValueOnce(false);
      const degSmtpPublicRes = await request(app).get('/health/ready');
      expect(degSmtpPublicRes.status).toBe(200);
      expect(degSmtpPublicRes.body.data).toEqual({ status: 'ready' });
      smtpDownPublic.mockRestore();

      const smtpDown = vi.spyOn(emailService, 'checkSmtpHealth').mockResolvedValueOnce(false);
      const degSmtpOpsRes = await request(app)
        .get('/health/ready')
        .set('Authorization', `Bearer ${process.env.OPS_TOKEN}`);
      expect(degSmtpOpsRes.status).toBe(200);
      expect(degSmtpOpsRes.body.data.status).toBe('ready_degraded_smtp');
      expect(degSmtpOpsRes.body.data.services.smtp).toBe(false);
      smtpDown.mockRestore();

      const redisDownPublic = vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValueOnce(false);
      const notReadyPublicRes = await request(app).get('/api/v1/health/ready');
      expect(notReadyPublicRes.status).toBe(503);
      expect(notReadyPublicRes.body.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(notReadyPublicRes.body.error.details).toEqual([]);
      redisDownPublic.mockRestore();

      const redisDownOps = vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValueOnce(false);
      const notReadyOpsRes = await request(app)
        .get('/api/v1/health/ready')
        .set('Authorization', `Bearer ${process.env.OPS_TOKEN}`);
      expect(notReadyOpsRes.status).toBe(503);
      expect(notReadyOpsRes.body.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(notReadyOpsRes.body.error.details[0].status).toBe('not_ready');
      expect(notReadyOpsRes.body.error.details[0].services.redis).toBe(false);
      redisDownOps.mockRestore();
    } finally {
      if (prevOps === undefined) delete process.env.OPS_TOKEN;
      else process.env.OPS_TOKEN = prevOps;
    }
  });

  it('propagates X-Request-Id from HTTP API into BullMQ job data and worker Pino log context', async () => {
    const traceId = `req-11g-trace-${Date.now()}`;
    const addSpy = vi.spyOn(transactionalEmailQueue, 'add').mockResolvedValue({ id: 'job-trace-1' } as any);

    const apiRes = await request(app)
      .post('/api/v1/dev/test-email')
      .set('X-Request-Id', traceId)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ to: 'trace-check@example.com', name: 'Trace Probe' });

    expect(apiRes.status).toBe(200);
    expect(apiRes.headers['x-request-id']).toBe(traceId);
    expect(addSpy).toHaveBeenCalledTimes(1);
    const enqueuedData = addSpy.mock.calls[0][1] as any;
    expect(enqueuedData.requestId).toBe(traceId);

    // Verify Pino mixin emits requestId inside worker AsyncLocalStorage context
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString('utf8'));
        cb();
      },
    });
    const probeLogger = pino(
      {
        level: 'info',
        mixin() {
          const rid = getRequestId();
          return rid ? { requestId: rid } : {};
        },
      },
      sink,
    );

    await runWithRequestId(enqueuedData.requestId, async () => {
      expect(getRequestId()).toBe(traceId);
      probeLogger.info({ jobId: 'job-trace-1' }, 'Simulated worker log with propagated requestId');
    });

    const parsed = JSON.parse(lines[0]);
    expect(parsed.requestId).toBe(traceId);
    expect(parsed.jobId).toBe('job-trace-1');
    addSpy.mockRestore();
  });
});
