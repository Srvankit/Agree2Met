import { describe, it, expect } from 'vitest';
import { resolveWorkerRoles } from '../../src/workers/index.js';

describe('Worker Role Split Resolution (12A.1)', () => {
  it('defaults to all roles when WORKER_ROLE is unset or "all"', () => {
    expect(Array.from(resolveWorkerRoles(undefined)).sort()).toEqual(['cron-scheduler', 'email', 'integrity', 'pdf']);
    expect(Array.from(resolveWorkerRoles('all')).sort()).toEqual(['cron-scheduler', 'email', 'integrity', 'pdf']);
  });

  it('supports isolated single and comma-separated worker roles', () => {
    expect(Array.from(resolveWorkerRoles('pdf'))).toEqual(['pdf']);
    expect(Array.from(resolveWorkerRoles('email'))).toEqual(['email']);
    expect(Array.from(resolveWorkerRoles('cron-scheduler'))).toEqual(['cron-scheduler']);
    expect(Array.from(resolveWorkerRoles('cron-scheduler,integrity')).sort()).toEqual(['cron-scheduler', 'integrity']);
  });

  it('rejects unknown WORKER_ROLE values cleanly', () => {
    expect(() => resolveWorkerRoles('invalid-role')).toThrow(/Unsupported WORKER_ROLE/);
  });
});
