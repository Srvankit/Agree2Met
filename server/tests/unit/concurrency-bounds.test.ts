import { describe, it, expect } from 'vitest';
import {
  getArgon2ConcurrencyLimits,
  hashPassword,
  verifyPassword,
  dummyPasswordVerify,
} from '../../src/utils/password.util.js';
import { MAX_CONCURRENT_VAULT_UPLOADS } from '../../src/api/routes/vault.routes.js';

describe('Public Beta v1.0 — Server-side memory concurrency bounds', () => {
  it('enforces bounded Argon2id concurrency and queue limits without weakening parameters', async () => {
    const limits = getArgon2ConcurrencyLimits();
    expect(limits.maxConcurrent).toBe(2);
    expect(limits.maxQueued).toBe(16);

    const hash = await hashPassword('StrongBetaPassword!2026');
    expect(hash).toContain('$argon2id$');
    expect(hash).toContain('m=65536,t=3,p=4');
    expect(await verifyPassword(hash, 'StrongBetaPassword!2026')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPassword!2026')).toBe(false);

    // Firing 20 simultaneous dummy verifications should reject overflow with 503 AUTH_CAPACITY_EXCEEDED
    const settled = await Promise.allSettled(
      Array.from({ length: 20 }, () => dummyPasswordVerify()),
    );
    const rejected = settled.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(rejected.length).toBeGreaterThanOrEqual(2);
    for (const r of rejected) {
      expect(r.reason?.statusCode).toBe(503);
      expect(r.reason?.code).toBe('AUTH_CAPACITY_EXCEEDED');
    }

    // Subsequent verification succeeds cleanly after queue drains
    expect(await verifyPassword(hash, 'StrongBetaPassword!2026')).toBe(true);
  });

  it('caps concurrent vault uploads at 2 per process', () => {
    expect(MAX_CONCURRENT_VAULT_UPLOADS).toBe(2);
  });
});
