import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import { readinessController } from '../../src/api/controllers/health.controller.js';
import * as dbConfig from '../../src/config/db.js';
import * as redisConfig from '../../src/config/redis.js';
import { storageService } from '../../src/services/storage.service.js';
import { emailService } from '../../src/services/email.service.js';

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any = null;
  const res = {
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = val;
      return this;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      body = payload;
      return this;
    },
  } as unknown as Response;

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeader: (k: string) => headers[k.toLowerCase()],
  };
}

describe('12E.1 — Public vs OPS_TOKEN-authenticated /health/ready diagnostics', () => {
  const origOpsToken = process.env.OPS_TOKEN;

  beforeEach(() => {
    process.env.OPS_TOKEN = 'unit-test-ops-token-64bytes-secret-value';
    vi.spyOn(dbConfig, 'checkDatabaseHealth').mockResolvedValue(true);
    vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue(true);
    vi.spyOn(storageService, 'checkStorageHealth').mockResolvedValue(true);
    vi.spyOn(emailService, 'checkSmtpHealth').mockResolvedValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (origOpsToken === undefined) delete process.env.OPS_TOKEN;
    else process.env.OPS_TOKEN = origOpsToken;
  });

  it('returns only minimal { status: "ready" } to public callers even when SMTP degrades', async () => {
    vi.spyOn(emailService, 'checkSmtpHealth').mockResolvedValue(false);
    const mock = createMockRes();
    const req = { headers: {} } as unknown as Request;

    await readinessController(req, mock.res);

    expect(mock.getStatus()).toBe(200);
    expect(mock.getHeader('cache-control')).toBe('no-store');
    expect(mock.getBody().data).toEqual({ status: 'ready' });
    expect(mock.getBody().data.services).toBeUndefined();
    expect(mock.getBody().data.version).toBeUndefined();
    expect(mock.getBody().data.uptimeSeconds).toBeUndefined();
  });

  it('returns minimal 503 with empty details when a critical dependency fails for public or wrong-token callers', async () => {
    vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue(false);

    for (const headers of [{}, { authorization: 'Bearer wrong-token' }]) {
      const mock = createMockRes();
      const req = { headers } as unknown as Request;

      await readinessController(req, mock.res);

      expect(mock.getStatus()).toBe(503);
      expect(mock.getBody().error.code).toBe('SERVICE_UNAVAILABLE');
      expect(mock.getBody().error.details).toEqual([]);
    }
  });

  it('returns full dependency breakdown when valid Authorization: Bearer OPS_TOKEN or X-Ops-Token is supplied', async () => {
    vi.spyOn(emailService, 'checkSmtpHealth').mockResolvedValue(false);

    const mockBearer = createMockRes();
    await readinessController(
      { headers: { authorization: `Bearer ${process.env.OPS_TOKEN}` } } as unknown as Request,
      mockBearer.res,
    );
    expect(mockBearer.getStatus()).toBe(200);
    expect(mockBearer.getBody().data.status).toBe('ready_degraded_smtp');
    expect(mockBearer.getBody().data.services).toEqual({
      database: true,
      redis: true,
      storage: true,
      smtp: false,
    });
    expect(typeof mockBearer.getBody().data.uptimeSeconds).toBe('number');

    vi.spyOn(dbConfig, 'checkDatabaseHealth').mockResolvedValue(false);
    const mockHeader = createMockRes();
    await readinessController(
      { headers: { 'x-ops-token': process.env.OPS_TOKEN } } as unknown as Request,
      mockHeader.res,
    );
    expect(mockHeader.getStatus()).toBe(503);
    expect(mockHeader.getBody().error.details[0].status).toBe('not_ready');
    expect(mockHeader.getBody().error.details[0].services.database).toBe(false);
  });

  it('fails closed when OPS_TOKEN is empty or whitespace even if caller sends an auth header', async () => {
    process.env.OPS_TOKEN = '';
    const mockEmpty = createMockRes();
    await readinessController(
      { headers: { authorization: 'Bearer ', 'x-ops-token': 'anything' } } as unknown as Request,
      mockEmpty.res,
    );
    expect(mockEmpty.getStatus()).toBe(200);
    expect(mockEmpty.getBody().data).toEqual({ status: 'ready' });
    expect(mockEmpty.getBody().data.services).toBeUndefined();

    process.env.OPS_TOKEN = '   ';
    const mockWhitespace = createMockRes();
    await readinessController(
      { headers: { 'x-ops-token': '   ' } } as unknown as Request,
      mockWhitespace.res,
    );
    expect(mockWhitespace.getStatus()).toBe(200);
    expect(mockWhitespace.getBody().data).toEqual({ status: 'ready' });
    expect(mockWhitespace.getBody().data.services).toBeUndefined();
  });

  it('rejects mismatched-length and invalid X-Ops-Token headers without leaking diagnostics', async () => {
    const mockShort = createMockRes();
    await readinessController(
      { headers: { 'x-ops-token': 'short' } } as unknown as Request,
      mockShort.res,
    );
    expect(mockShort.getStatus()).toBe(200);
    expect(mockShort.getBody().data).toEqual({ status: 'ready' });
    expect(mockShort.getBody().data.services).toBeUndefined();
  });
});
