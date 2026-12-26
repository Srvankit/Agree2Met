import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const serverDir = process.cwd();
const repoRoot = path.resolve(serverDir, '..');
const emptyCwd = fs.mkdtempSync(path.join(os.tmpdir(), 'a2m-ops-cli-test-'));
const cleanProdEnv: NodeJS.ProcessEnv = {
  PATH: process.env.PATH,
  NODE_ENV: 'production',
};

function runNodeScript(scriptPath: string, args: string[], env: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: emptyCwd,
    env,
    encoding: 'utf8',
    timeout: 10_000,
  });
}

describe('production ops CLI help & config validation regression (12A)', () => {
  afterAll(() => {
    fs.rmSync(emptyCwd, { recursive: true, force: true });
  });
  it('supports --help and -h on create-initial-owner without DATABASE_URL or REDIS_URL', () => {
    const wrapper = path.join(repoRoot, 'ops', 'create-initial-owner.mjs');
    for (const flag of ['--help', '-h']) {
      const res = runNodeScript(wrapper, [flag], cleanProdEnv);
      expect(res.status, `${flag} stderr: ${res.stderr}`).toBe(0);
      expect(res.stdout).toContain('Usage: node ops/create-initial-owner.mjs');
      expect(res.stderr).not.toContain('CONFIG ERROR');
      expect(res.stderr).not.toContain('DATABASE_URL');
      expect(res.stderr).not.toContain('REDIS_URL');
    }
  });

  it('supports --help and -h on requeue-failed-jobs without DATABASE_URL or REDIS_URL', () => {
    const wrapper = path.join(repoRoot, 'ops', 'requeue-failed-jobs.mjs');
    for (const flag of ['--help', '-h']) {
      const res = runNodeScript(wrapper, [flag], cleanProdEnv);
      expect(res.status, `${flag} stderr: ${res.stderr}`).toBe(0);
      expect(res.stdout).toContain('Usage: node ops/requeue-failed-jobs.mjs');
      expect(res.stderr).not.toContain('CONFIG ERROR');
      expect(res.stderr).not.toContain('DATABASE_URL');
      expect(res.stderr).not.toContain('REDIS_URL');
    }
  });

  it('still rejects missing DATABASE_URL and REDIS_URL during operational CLI execution', () => {
    const owner = runNodeScript(
      path.join(repoRoot, 'ops', 'create-initial-owner.mjs'),
      ['--skip-if-exists'],
      cleanProdEnv,
    );
    expect(owner.status).toBe(1);
    expect(owner.stderr).toContain('DATABASE_URL: Required');
    expect(owner.stderr).toContain('REDIS_URL: Required');

    const requeue = runNodeScript(
      path.join(repoRoot, 'ops', 'requeue-failed-jobs.mjs'),
      ['--list', '--json'],
      cleanProdEnv,
    );
    expect(requeue.status).toBe(1);
    expect(requeue.stderr).toContain('DATABASE_URL: Required');
    expect(requeue.stderr).toContain('REDIS_URL: Required');

    const preflight = runNodeScript(
      path.join(serverDir, 'dist', 'ops', 'preflight.js'),
      [],
      cleanProdEnv,
    );
    expect(preflight.status).toBe(1);
    expect(preflight.stderr).toContain('Agree2Met Production Preflight Checklist');
    expect(preflight.stderr).toContain('[FAIL] configuration: Invalid environment configuration');
  });

  it('still rejects invalid configuration across all three ops CLIs', () => {
    const invalidEnv: NodeJS.ProcessEnv = {
      ...cleanProdEnv,
      DATABASE_URL: 'postgresql://u:p@127.0.0.1:1/db',
      REDIS_URL: 'redis://127.0.0.1:1/0',
      CLIENT_URL: 'not-a-valid-url',
    };

    const owner = runNodeScript(
      path.join(repoRoot, 'ops', 'create-initial-owner.mjs'),
      ['--skip-if-exists'],
      invalidEnv,
    );
    expect(owner.status).toBe(1);
    expect(owner.stderr).toContain('CLIENT_URL');

    const requeue = runNodeScript(
      path.join(repoRoot, 'ops', 'requeue-failed-jobs.mjs'),
      ['--list'],
      invalidEnv,
    );
    expect(requeue.status).toBe(1);
    expect(requeue.stderr).toContain('CLIENT_URL');

    const preflight = runNodeScript(
      path.join(serverDir, 'dist', 'ops', 'preflight.js'),
      [],
      invalidEnv,
    );
    expect(preflight.status).toBe(1);
    expect(preflight.stderr).toContain('[FAIL] configuration: Invalid environment configuration');
  });

  it('keeps ops/ci/verify-images.sh enforcing --network none, usage output, and preflight exit=1', () => {
    const script = fs.readFileSync(
      path.join(repoRoot, 'ops', 'ci', 'verify-images.sh'),
      'utf8',
    );
    expect(script).toContain('--network none');
    expect(script).toContain('Usage: node ops/create-initial-owner.mjs');
    expect(script).toContain('Usage: node ops/requeue-failed-jobs.mjs');
    expect(script).toContain('test "$rc" -eq 1');
    expect(script).toContain('[FAIL] configuration: Invalid environment configuration');
    expect(script).toContain('Agree2Met Production Preflight Checklist');
  });
});
