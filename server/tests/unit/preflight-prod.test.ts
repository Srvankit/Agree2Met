import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  FORBIDDEN_PROD_TEST_ENV_FLAGS,
  PreflightDependencies,
  evaluateProductionPreflight,
  formatPreflightChecklist,
  runProductionPreflight,
} from '../../src/ops/preflight.js';

function createValidProdEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    NODE_ENV: 'production',
    CLIENT_URL: 'https://app.example.com',
    COOKIE_DOMAIN: '.example.com',
    TRUST_PROXY: '1',
    JWT_ACCESS_SECRET: 'a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f09988',
    JWT_REFRESH_SECRET: '11223344556677889900aabbccddeeff00112233445566778899aabbccddeeff',
    SCANNER_MODE: 'clamav',
    SCANNER_ALLOW_SKIPPED_IN_PROD: 'false',
    PDF_ALLOW_NO_SANDBOX: 'false',
    PDF_ALLOW_NO_SANDBOX_IN_PROD: 'false',
    AI_PROVIDER: 'off',
    REGISTRATION_MODE: 'invite-only',
    SMTP_HOST: 'smtp.resend.com',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_FROM: 'Agree2Met <no-reply@example.com>',
    ...overrides,
  };
}

function createPassingDeps(
  overrides: Partial<PreflightDependencies> = {},
): PreflightDependencies {
  const migrations = ['20261126092610_init', '20261206163000_phase11d_gin_fastupdate_off'];
  return {
    checkDatabase: async () => true,
    getLocalMigrations: () => migrations,
    getAppliedMigrations: async () => [...migrations],
    checkRedis: async () => true,
    verifyStorageBucket: async () => ({ aclStatus: 'private-verified', corsMatched: true }),
    verifySmtp: async () => true,
    ...overrides,
  };
}

describe('production preflight checks and startup refusals (12B.2 + Req 1c)', () => {
  const tmpDirs: string[] = [];

  afterAll(() => {
    for (const dir of tmpDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('passes all checks when every production requirement is satisfied', async () => {
    const report = await evaluateProductionPreflight(createValidProdEnv(), createPassingDeps());
    expect(report.passed).toBe(true);
    expect(report.checks.every((c) => c.status === 'PASS')).toBe(true);

    const checklist = formatPreflightChecklist(report.checks);
    expect(checklist).toContain('Agree2Met Production Preflight Checklist');
    expect(checklist).not.toContain('a9b8c7d6e5f4');
    expect(checklist).not.toContain('112233445566');
  });

  it('refuses non-production NODE_ENV', async () => {
    const report = await evaluateProductionPreflight(
      createValidProdEnv({ NODE_ENV: 'development' }),
      createPassingDeps(),
    );
    expect(report.passed).toBe(false);
    expect(report.checks.find((c) => c.name === 'node_env')?.status).toBe('FAIL');
  });

  it('refuses default, placeholder, identical, or short JWT secrets', async () => {
    for (const badEnv of [
      { JWT_ACCESS_SECRET: 'too-short' },
      { JWT_ACCESS_SECRET: 'agree2met_super_secret_jwt_access_key_min_32_characters!' },
      { JWT_REFRESH_SECRET: 'REPLACE_WITH_128_HEX_CHARS_REFRESH_SECRET_00000000' },
      {
        JWT_ACCESS_SECRET: 'f1e2d3c4b5a69788796a5b4c3d2e1f001122334455667788',
        JWT_REFRESH_SECRET: 'f1e2d3c4b5a69788796a5b4c3d2e1f001122334455667788',
      },
    ]) {
      const report = await evaluateProductionPreflight(
        createValidProdEnv(badEnv),
        createPassingDeps(),
      );
      expect(report.passed).toBe(false);
      expect(report.checks.find((c) => c.name === 'jwt_secrets')?.status).toBe('FAIL');
    }
  });

  it('refuses non-https CLIENT_URL and missing or mismatched COOKIE_DOMAIN', async () => {
    const httpReport = await evaluateProductionPreflight(
      createValidProdEnv({ CLIENT_URL: 'http://app.example.com' }),
      createPassingDeps(),
    );
    expect(httpReport.checks.find((c) => c.name === 'client_url_and_cookies')?.status).toBe('FAIL');

    const mismatchCookie = await evaluateProductionPreflight(
      createValidProdEnv({ COOKIE_DOMAIN: '.other.com' }),
      createPassingDeps(),
    );
    expect(mismatchCookie.checks.find((c) => c.name === 'client_url_and_cookies')?.status).toBe(
      'FAIL',
    );

    const missingCookie = await evaluateProductionPreflight(
      createValidProdEnv({ COOKIE_DOMAIN: '' }),
      createPassingDeps(),
    );
    expect(missingCookie.checks.find((c) => c.name === 'client_url_and_cookies')?.status).toBe(
      'FAIL',
    );
  });

  it('refuses disabled TRUST_PROXY', async () => {
    for (const badTrust of ['false', '0', '']) {
      const report = await evaluateProductionPreflight(
        createValidProdEnv({ TRUST_PROXY: badTrust }),
        createPassingDeps(),
      );
      expect(report.checks.find((c) => c.name === 'trust_proxy')?.status).toBe('FAIL');
    }
  });

  it('refuses SkippedScanner or SCANNER_ALLOW_SKIPPED_IN_PROD=true', async () => {
    const r1 = await evaluateProductionPreflight(
      createValidProdEnv({ SCANNER_MODE: 'skipped' }),
      createPassingDeps(),
    );
    expect(r1.checks.find((c) => c.name === 'malware_scanner')?.status).toBe('FAIL');

    const r2 = await evaluateProductionPreflight(
      createValidProdEnv({ SCANNER_ALLOW_SKIPPED_IN_PROD: 'true' }),
      createPassingDeps(),
    );
    expect(r2.checks.find((c) => c.name === 'malware_scanner')?.status).toBe('FAIL');
  });

  it('refuses Chrome no-sandbox flags in production', async () => {
    const r1 = await evaluateProductionPreflight(
      createValidProdEnv({ PDF_ALLOW_NO_SANDBOX: 'true' }),
      createPassingDeps(),
    );
    expect(r1.checks.find((c) => c.name === 'pdf_sandbox')?.status).toBe('FAIL');

    const r2 = await evaluateProductionPreflight(
      createValidProdEnv({ PDF_ALLOW_NO_SANDBOX_IN_PROD: 'true' }),
      createPassingDeps(),
    );
    expect(r2.checks.find((c) => c.name === 'pdf_sandbox')?.status).toBe('FAIL');
  });

  it('refuses ANY test-helper env flag, AI_PROVIDER=fake, or test artifacts in dist (Req 1c)', async () => {
    for (const flag of FORBIDDEN_PROD_TEST_ENV_FLAGS) {
      const report = await evaluateProductionPreflight(
        createValidProdEnv({ [flag]: 'true' }),
        createPassingDeps(),
      );
      const check = report.checks.find((c) => c.name === 'test_helpers_disabled');
      expect(check?.status).toBe('FAIL');
      expect(check?.detail).toContain(flag);
    }

    const fakeAiReport = await evaluateProductionPreflight(
      createValidProdEnv({ AI_PROVIDER: 'fake' }),
      createPassingDeps(),
    );
    expect(fakeAiReport.checks.find((c) => c.name === 'test_helpers_disabled')?.status).toBe('FAIL');

    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'a2m-dist-artifact-'));
    tmpDirs.push(tmpDist);
    fs.mkdirSync(path.join(tmpDist, 'test-support'), { recursive: true });
    const artifactReport = await evaluateProductionPreflight(
      createValidProdEnv(),
      createPassingDeps({ distRoot: tmpDist }),
    );
    expect(artifactReport.checks.find((c) => c.name === 'test_helpers_disabled')?.status).toBe('FAIL');
  });

  it('refuses unreachable database, missing migrations, unreachable Redis, insecure storage, or bad SMTP', async () => {
    const unappliedMigrations = await evaluateProductionPreflight(
      createValidProdEnv(),
      createPassingDeps({ getAppliedMigrations: async () => ['20261126092610_init'] }),
    );
    expect(unappliedMigrations.checks.find((c) => c.name === 'database_migrations')?.status).toBe(
      'FAIL',
    );

    const dbDown = await evaluateProductionPreflight(
      createValidProdEnv(),
      createPassingDeps({ checkDatabase: async () => false }),
    );
    expect(dbDown.checks.find((c) => c.name === 'database_connectivity')?.status).toBe('FAIL');

    const redisDown = await evaluateProductionPreflight(
      createValidProdEnv(),
      createPassingDeps({ checkRedis: async () => false }),
    );
    expect(redisDown.checks.find((c) => c.name === 'redis_connectivity')?.status).toBe('FAIL');

    const storageBad = await evaluateProductionPreflight(
      createValidProdEnv(),
      createPassingDeps({
        verifyStorageBucket: async () => {
          throw new Error('Bucket CORS allows wildcard "*"');
        },
      }),
    );
    expect(storageBad.checks.find((c) => c.name === 'storage_bucket_security')?.status).toBe('FAIL');

    const smtpBad = await evaluateProductionPreflight(
      createValidProdEnv({ SMTP_HOST: '' }),
      createPassingDeps(),
    );
    expect(smtpBad.checks.find((c) => c.name === 'email_configured')?.status).toBe('FAIL');

    await expect(
      runProductionPreflight(
        { exitOnFailure: false, logOutput: false },
        createValidProdEnv({ NODE_ENV: 'test' }),
        createPassingDeps(),
      ),
    ).rejects.toThrow('Production preflight failed');
  });
});
