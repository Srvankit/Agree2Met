import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import * as envModule from '../../src/config/env.js';
import { collaborationService } from '../../src/services/collaboration.service.js';
import { notificationService, systemClock } from '../../src/services/notification.service.js';
import { reminderService } from '../../src/services/reminder.service.js';
import { aiService } from '../../src/services/ai/ai.service.js';
import * as scannerService from '../../src/services/scanner.service.js';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

describe('Production Isolation & Unreachable Test Code (Req 1)', () => {
  const originalEnvNode = envModule.env.NODE_ENV;
  const originalProcessNode = process.env.NODE_ENV;

  afterEach(() => {
    (envModule.env as any).NODE_ENV = originalEnvNode;
    process.env.NODE_ENV = originalProcessNode;
  });

  it('returns 404 for test/dev/e2e helper routes when NODE_ENV=production', async () => {
    (envModule.env as any).NODE_ENV = 'production';
    process.env.NODE_ENV = 'production';
    const prodApp = createApp();

    for (const candidate of [
      '/api/v1/dev/test-email',
      '/api/v1/e2e/expire-agreement',
      '/api/v1/e2e/inspect-signing-state',
      '/api/v1/e2e/set-ai-enabled',
      '/api/v1/e2e/reset-notification-prefs',
      '/api/v1/e2e/trigger-due-reminder',
    ]) {
      const res = await request(prodApp).post(candidate).set('X-Requested-With', 'XMLHttpRequest').send({});
      expect(res.status, `${candidate} in prod`).toBe(404);
    }
  });

  it('removes public clock setters and test hooks from production service instances', () => {
    for (const svc of [collaborationService, notificationService, reminderService, aiService]) {
      expect('setClock' in svc).toBe(false);
      expect('resetClock' in svc).toBe(false);
      expect(typeof (svc as any).setClock).toBe('undefined');
      expect(typeof (svc as any).resetClock).toBe('undefined');
    }
    expect('setProviderForTests' in aiService).toBe(false);
    expect('setRetryDelayMsForTests' in aiService).toBe(false);
    expect('resetCircuitBreakerForTests' in aiService).toBe(false);
    expect('clearRateLimitCacheForTests' in aiService).toBe(false);
    expect('setCustomScannerForTests' in scannerService).toBe(false);

    const nowDelta = Math.abs(systemClock.now().getTime() - Date.now());
    expect(nowDelta).toBeLessThan(5000);
  });

  it('fails closed when test guard is checked with production environment', () => {
    expect(() =>
      assertIsolatedTestEnvironment('prod-probe', {
        NODE_ENV: 'production',
        DATABASE_URL: process.env.DATABASE_URL,
        REDIS_URL: process.env.REDIS_URL,
        REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX,
        STORAGE_BUCKET: process.env.STORAGE_BUCKET,
      }),
    ).toThrow(/TEST-GUARD.*NODE_ENV must be "test"/);
  });

  it('excludes all test-only helpers and setters from compiled server/dist output', () => {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (!fs.existsSync(distDir)) {
      throw new Error('server/dist directory must exist (run npm --prefix server run build first)');
    }

    const forbiddenIdentifiers = [
      'inspect-signing-state',
      'set-ai-enabled',
      'reset-notification-prefs',
      'trigger-due-reminder',
      'expire-agreement',
      'tamper-agreement',
      'setClock',
      'resetClock',
      'e2e-test-helper',
      'prepare-test-env',
      'setCustomScannerForTests',
      'setProviderForTests',
      'test-overrides',
    ];

    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(js|mjs|cjs)$/.test(entry.name)) files.push(full);
      }
    };
    walk(distDir);
    expect(files.length).toBeGreaterThan(10);

    const hits: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const token of forbiddenIdentifiers) {
        if (content.includes(token)) {
          hits.push(`${path.relative(distDir, file)}: ${token}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
