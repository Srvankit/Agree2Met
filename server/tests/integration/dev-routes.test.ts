import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import * as envModule from '../../src/config/env.js';

describe('Dev / Test Routes Environment Protection', () => {
  const originalEnv = envModule.env.NODE_ENV;
  const originalProcEnv = process.env.NODE_ENV;

  afterEach(() => {
    (envModule.env as any).NODE_ENV = originalEnv;
    process.env.NODE_ENV = originalProcEnv;
  });

  it('returns 404 when NODE_ENV is production (never mounted)', async () => {
    (envModule.env as any).NODE_ENV = 'production';
    process.env.NODE_ENV = 'production';
    const prodApp = createApp();

    const response = await request(prodApp)
      .post('/api/v1/dev/test-email')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ to: 'prod-test@example.com' });

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 404 when NODE_ENV is development (not mounted unless NODE_ENV=test and isolated)', async () => {
    (envModule.env as any).NODE_ENV = 'development';
    process.env.NODE_ENV = 'development';
    const devApp = createApp();

    const response = await request(devApp)
      .post('/api/v1/dev/test-email')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ to: 'dev-test@example.com' });

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('mounts and responds ONLY when NODE_ENV is test and isolated test guard passes', async () => {
    (envModule.env as any).NODE_ENV = 'test';
    process.env.NODE_ENV = 'test';
    const testApp = createApp();

    const response = await request(testApp)
      .post('/api/v1/dev/test-email')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ to: 'isolated-test@example.com' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.queue).toBe('transactional-email-queue');
  });
});
