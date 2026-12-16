import { describe, it, expect } from 'vitest';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

describe('Isolated Test Environment Guardrail', () => {
  const validTestEnv = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://agree2met:pass@localhost:5433/agree2met_test?schema=public',
    REDIS_URL: 'redis://localhost:6379/1',
    REDIS_KEY_PREFIX: 'agree2met_test',
    STORAGE_BUCKET: 'agree2met-test',
  };

  it('allows destructive test helpers when every target is isolated (*_test, *-test, Redis DB >= 1)', () => {
    const info = assertIsolatedTestEnvironment('unit-guard-check', validTestEnv);
    expect(info.dbName).toBe('agree2met_test');
    expect(info.bucket).toBe('agree2met-test');
    expect(info.redisDb).toBe(1);
    expect(info.redisPrefix).toBe('agree2met_test');
  });

  it('refuses to run when DATABASE_URL points at the dev or prod database (agree2met_db)', () => {
    expect(() =>
      assertIsolatedTestEnvironment('truncateTestDb', {
        ...validTestEnv,
        DATABASE_URL: 'postgresql://agree2met:pass@localhost:5433/agree2met_db?schema=public',
      }),
    ).toThrow(/TEST-GUARD.*must end with "_test"/);
  });

  it('refuses to run when STORAGE_BUCKET points at the dev bucket (agree2met-dev)', () => {
    expect(() =>
      assertIsolatedTestEnvironment('cleanupTestBucket', {
        ...validTestEnv,
        STORAGE_BUCKET: 'agree2met-dev',
      }),
    ).toThrow(/TEST-GUARD.*must end with "-test"/);
  });

  it('refuses to run when REDIS_URL uses DB 0 without a test prefix', () => {
    expect(() =>
      assertIsolatedTestEnvironment('flushTestRedis', {
        ...validTestEnv,
        REDIS_URL: 'redis://localhost:6379',
        REDIS_KEY_PREFIX: '',
      }),
    ).toThrow(/TEST-GUARD.*isolated DB index/);
  });

  it('refuses to run when NODE_ENV is development or production', () => {
    expect(() =>
      assertIsolatedTestEnvironment('resetDb', {
        ...validTestEnv,
        NODE_ENV: 'development',
      }),
    ).toThrow(/TEST-GUARD.*NODE_ENV must be "test"/);

    expect(() =>
      assertIsolatedTestEnvironment('resetDb', {
        ...validTestEnv,
        NODE_ENV: 'production',
      }),
    ).toThrow(/TEST-GUARD.*NODE_ENV must be "test"/);
  });
});
