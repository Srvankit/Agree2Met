import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';

export type PreflightStatus = 'PASS' | 'FAIL';

export interface PreflightCheckResult {
  name: string;
  status: PreflightStatus;
  detail: string;
}

export interface PreflightReport {
  passed: boolean;
  checks: PreflightCheckResult[];
}

export interface PreflightDependencies {
  checkDatabase: () => Promise<boolean>;
  getAppliedMigrations: () => Promise<string[]>;
  getLocalMigrations: () => string[];
  checkRedis: () => Promise<boolean>;
  verifyStorageBucket: (clientOrigin: string) => Promise<{ aclStatus: string; corsMatched: boolean }>;
  verifySmtp: (rawEnv: Record<string, string | undefined>) => Promise<boolean>;
  distRoot?: string;
}

export const FORBIDDEN_PROD_TEST_ENV_FLAGS = [
  'ENABLE_TEST_HELPERS',
  'E2E_TEST_HELPER',
  'ENABLE_DEV_ROUTES',
  'ALLOW_TEST_ENDPOINTS',
  'ALLOW_NON_TEST_RECOVERY',
  'VITE_ALLOW_DOCKER_HOST',
  'BYPASS_AUTH_FOR_TESTS',
  'VITEST',
] as const;

const WEAK_SECRET_PATTERNS = [
  'agree2met_super_secret',
  'changeme',
  'replace_with',
  'default',
  'secret',
  'example',
  'password',
  '123456',
  'dev-secret',
  'test-secret',
];

function isStrongSecret(secret: string | undefined): { valid: boolean; reason?: string } {
  const value = (secret ?? '').trim();
  if (value.length < 32) {
    return { valid: false, reason: 'must be at least 32 characters long' };
  }
  const lower = value.toLowerCase();
  for (const pattern of WEAK_SECRET_PATTERNS) {
    if (lower.includes(pattern)) {
      return { valid: false, reason: `contains placeholder or weak substring "${pattern}"` };
    }
  }
  if (/^(.)\1+$/.test(value) || new Set(value).size < 10) {
    return { valid: false, reason: 'insufficient character entropy' };
  }
  return { valid: true };
}

function isTruthyFlag(val: string | undefined): boolean {
  if (!val) return false;
  const normalized = val.trim().toLowerCase();
  return normalized !== '' && normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no';
}

function getDefaultLocalMigrations(): string[] {
  const migrationsDir = fs.existsSync(path.resolve(process.cwd(), 'prisma/migrations'))
    ? path.resolve(process.cwd(), 'prisma/migrations')
    : path.resolve(process.cwd(), 'server/prisma/migrations');
  if (!fs.existsSync(migrationsDir)) {
    return [];
  }
  return fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

async function createDefaultDependencies(): Promise<PreflightDependencies> {
  const [{ prisma, checkDatabaseHealth }, { checkRedisHealth }, { storageService }] = await Promise.all([
    import('../config/db.js'),
    import('../config/redis.js'),
    import('../services/storage.service.js'),
  ]);

  const distRoot = path.basename(__dirname) === 'ops'
    ? path.resolve(__dirname, '..')
    : undefined;

  return {
    checkDatabase: checkDatabaseHealth,
    getAppliedMigrations: async () => {
      const rows = await prisma.$queryRawUnsafe<
        Array<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>
      >(
        'SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
      );
      return rows.map((r) => r.migration_name);
    },
    getLocalMigrations: getDefaultLocalMigrations,
    checkRedis: checkRedisHealth,
    verifyStorageBucket: (origin: string) => storageService.verifyProductionBucketSecurity(origin),
    verifySmtp: async (rawEnv) => {
      const transporter = nodemailer.createTransport({
        host: rawEnv.SMTP_HOST,
        port: Number(rawEnv.SMTP_PORT || 587),
        secure: rawEnv.SMTP_SECURE === 'true',
        auth:
          rawEnv.SMTP_USER && rawEnv.SMTP_PASS
            ? { user: rawEnv.SMTP_USER, pass: rawEnv.SMTP_PASS }
            : undefined,
        tls: { rejectUnauthorized: true },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
      });
      await transporter.verify();
      return true;
    },
    distRoot,
  };
}

function cookieDomainMatchesHost(cookieDomain: string, clientHost: string): boolean {
  const cleanDomain = cookieDomain.trim().replace(/^\.+/, '').toLowerCase();
  const cleanHost = clientHost.trim().toLowerCase();
  return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
}

export async function evaluateProductionPreflight(
  rawEnv: Record<string, string | undefined> = process.env,
  deps?: PreflightDependencies,
): Promise<PreflightReport> {
  const { parseTrustProxy } = await import('../config/env.js');
  const resolvedDeps = deps ?? (await createDefaultDependencies());
  const checks: PreflightCheckResult[] = [];

  const record = (name: string, ok: boolean, detail: string) => {
    checks.push({ name, status: ok ? 'PASS' : 'FAIL', detail });
  };

  // 1. NODE_ENV=production
  record(
    'node_env',
    rawEnv.NODE_ENV === 'production',
    rawEnv.NODE_ENV === 'production'
      ? 'NODE_ENV is set to production'
      : `NODE_ENV must be "production" (got "${rawEnv.NODE_ENV ?? 'undefined'}")`,
  );

  // 2. Strong non-default JWT secrets
  const accessCheck = isStrongSecret(rawEnv.JWT_ACCESS_SECRET);
  const refreshCheck = isStrongSecret(rawEnv.JWT_REFRESH_SECRET);
  const secretsDistinct =
    Boolean(rawEnv.JWT_ACCESS_SECRET) &&
    rawEnv.JWT_ACCESS_SECRET !== rawEnv.JWT_REFRESH_SECRET;
  record(
    'jwt_secrets',
    accessCheck.valid && refreshCheck.valid && secretsDistinct,
    !accessCheck.valid
      ? `JWT_ACCESS_SECRET ${accessCheck.reason}`
      : !refreshCheck.valid
        ? `JWT_REFRESH_SECRET ${refreshCheck.reason}`
        : !secretsDistinct
          ? 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different'
          : 'JWT secrets meet entropy and distinctness requirements',
  );

  // 3. HTTPS CLIENT_URL & Secure COOKIE_DOMAIN
  let parsedClientUrl: URL | null = null;
  let clientOrigin = '';
  try {
    if (!rawEnv.CLIENT_URL) throw new Error('missing');
    parsedClientUrl = new URL(rawEnv.CLIENT_URL);
    clientOrigin = parsedClientUrl.origin;
  } catch {
    parsedClientUrl = null;
  }

  const cookieDomain = (rawEnv.COOKIE_DOMAIN ?? '').trim();
  const cookieDomainValid =
    cookieDomain.length > 0 &&
    !/^\d+\.\d+\.\d+\.\d+$/.test(cookieDomain) &&
    parsedClientUrl !== null &&
    cookieDomainMatchesHost(cookieDomain, parsedClientUrl.hostname);

  const httpsClientValid = parsedClientUrl !== null && parsedClientUrl.protocol === 'https:';
  record(
    'client_url_and_cookies',
    httpsClientValid && cookieDomainValid,
    !httpsClientValid
      ? `CLIENT_URL must be an https:// URL in production (got "${rawEnv.CLIENT_URL ?? ''}")`
      : !cookieDomainValid
        ? `COOKIE_DOMAIN ("${cookieDomain}") must be non-empty and match CLIENT_URL host (${parsedClientUrl?.hostname ?? 'unknown'})`
        : `CLIENT_URL is HTTPS (${clientOrigin}) with Secure cookie domain (${cookieDomain})`,
  );

  // 4. TRUST_PROXY configured
  const parsedTrustProxy = parseTrustProxy(rawEnv.TRUST_PROXY);
  const trustProxyValid = parsedTrustProxy !== false && parsedTrustProxy !== 0 && parsedTrustProxy !== '';
  record(
    'trust_proxy',
    trustProxyValid,
    trustProxyValid
      ? `TRUST_PROXY enabled (${String(parsedTrustProxy)})`
      : `TRUST_PROXY must be enabled behind reverse proxy (got "${rawEnv.TRUST_PROXY ?? 'false'}")`,
  );

  // 5. SCANNER_MODE=clamav (SkippedScanner refused)
  const scannerOk =
    rawEnv.SCANNER_MODE === 'clamav' && rawEnv.SCANNER_ALLOW_SKIPPED_IN_PROD !== 'true';
  record(
    'malware_scanner',
    scannerOk,
    scannerOk
      ? 'Malware scanner configured for ClamAV with skipped fallback disabled'
      : `SCANNER_MODE must be "clamav" and SCANNER_ALLOW_SKIPPED_IN_PROD must be "false" (got mode=${rawEnv.SCANNER_MODE ?? 'undefined'}, allowSkipped=${rawEnv.SCANNER_ALLOW_SKIPPED_IN_PROD ?? 'false'})`,
  );

  // 6. PDF Chromium sandbox enforced
  const pdfSandboxOk =
    rawEnv.PDF_ALLOW_NO_SANDBOX !== 'true' && rawEnv.PDF_ALLOW_NO_SANDBOX_IN_PROD !== 'true';
  record(
    'pdf_sandbox',
    pdfSandboxOk,
    pdfSandboxOk
      ? 'Chromium PDF sandbox is enforced'
      : 'PDF_ALLOW_NO_SANDBOX and PDF_ALLOW_NO_SANDBOX_IN_PROD must be false in production',
  );

  // 7. Test helpers / dev routes / fake AI provider refused
  const activeTestFlags = FORBIDDEN_PROD_TEST_ENV_FLAGS.filter((flag) => isTruthyFlag(rawEnv[flag]));
  const fakeAiActive = (rawEnv.AI_PROVIDER ?? '').trim().toLowerCase() === 'fake';
  const compiledTestArtifacts: string[] = [];
  if (resolvedDeps.distRoot) {
    for (const rel of ['test-support', 'api/routes/dev.routes.js']) {
      if (fs.existsSync(path.join(resolvedDeps.distRoot, rel))) {
        compiledTestArtifacts.push(rel);
      }
    }
  }
  const testHelpersClean =
    activeTestFlags.length === 0 && !fakeAiActive && compiledTestArtifacts.length === 0;
  record(
    'test_helpers_disabled',
    testHelpersClean,
    testHelpersClean
      ? 'Zero test-helper flags, fake providers, or dev routes active'
      : [
          activeTestFlags.length > 0 ? `forbidden flags set: ${activeTestFlags.join(', ')}` : '',
          fakeAiActive ? 'AI_PROVIDER=fake is forbidden in production' : '',
          compiledTestArtifacts.length > 0
            ? `test artifacts present in dist: ${compiledTestArtifacts.join(', ')}`
            : '',
        ]
          .filter(Boolean)
          .join('; '),
  );

  // 8. REGISTRATION_MODE valid
  const regMode = (rawEnv.REGISTRATION_MODE ?? 'invite-only').trim();
  const regModeValid = regMode === 'open' || regMode === 'invite-only' || regMode === 'closed';
  record(
    'registration_mode',
    regModeValid,
    regModeValid
      ? `REGISTRATION_MODE="${regMode}"`
      : `Invalid REGISTRATION_MODE "${regMode}" (expected open|invite-only|closed)`,
  );

  // 9. Database connectivity & applied Prisma migrations
  let dbReachable = false;
  try {
    dbReachable = await resolvedDeps.checkDatabase();
  } catch {
    dbReachable = false;
  }
  record(
    'database_connectivity',
    dbReachable,
    dbReachable ? 'PostgreSQL reachable' : 'PostgreSQL connection check failed',
  );

  if (dbReachable) {
    try {
      const localMigrations = resolvedDeps.getLocalMigrations();
      const applied = new Set(await resolvedDeps.getAppliedMigrations());
      const missing = localMigrations.filter((name) => !applied.has(name));
      const migrationsOk = localMigrations.length > 0 && missing.length === 0;
      record(
        'database_migrations',
        migrationsOk,
        localMigrations.length === 0
          ? 'No Prisma migration directories found to verify'
          : missing.length > 0
            ? `Unapplied Prisma migrations: ${missing.join(', ')}`
            : `All ${localMigrations.length} Prisma migrations applied`,
      );
    } catch (err: any) {
      record(
        'database_migrations',
        false,
        `Failed to query _prisma_migrations: ${err?.message ?? String(err)}`,
      );
    }
  } else {
    record('database_migrations', false, 'Skipped because PostgreSQL is unreachable');
  }

  // 10. Redis connectivity
  let redisReachable = false;
  try {
    redisReachable = await resolvedDeps.checkRedis();
  } catch {
    redisReachable = false;
  }
  record(
    'redis_connectivity',
    redisReachable,
    redisReachable ? 'Redis reachable' : 'Redis connection check failed',
  );

  // 11. Storage bucket private & CORS configured
  if (!clientOrigin) {
    record('storage_bucket_security', false, 'Skipped because CLIENT_URL is invalid');
  } else {
    try {
      const bucketInfo = await resolvedDeps.verifyStorageBucket(clientOrigin);
      record(
        'storage_bucket_security',
        true,
        `Storage bucket reachable & private (${bucketInfo.aclStatus}); CORS verified for ${clientOrigin}`,
      );
    } catch (err: any) {
      record(
        'storage_bucket_security',
        false,
        `Storage bucket verification failed: ${err?.message ?? String(err)}`,
      );
    }
  }

  // 12. Email transport configured & verified (SMTP default, or Brevo HTTPS API)
  const emailProvider = (rawEnv.EMAIL_PROVIDER ?? 'smtp').trim().toLowerCase();
  const smtpFrom = (rawEnv.SMTP_FROM ?? '').trim();
  if (emailProvider === 'brevo') {
    const brevoKey = (rawEnv.BREVO_API_KEY ?? '').trim();
    const brevoUrl = (rawEnv.BREVO_API_URL ?? 'https://api.brevo.com/v3/smtp/email').trim();
    let brevoApprovedUrl = false;
    try {
      const parsed = new URL(brevoUrl);
      brevoApprovedUrl =
        parsed.protocol === 'https:' &&
        parsed.hostname.toLowerCase() === 'api.brevo.com' &&
        (parsed.port === '' || parsed.port === '443') &&
        parsed.pathname === '/v3/smtp/email' &&
        parsed.username === '' &&
        parsed.password === '' &&
        parsed.search === '' &&
        parsed.hash === '';
    } catch {
      brevoApprovedUrl = false;
    }

    if (!brevoKey || brevoKey.toUpperCase().includes('REPLACE_WITH')) {
      record(
        'email_configured',
        false,
        'BREVO_API_KEY must be configured with a valid non-placeholder value when EMAIL_PROVIDER=brevo',
      );
    } else if (!brevoApprovedUrl) {
      record(
        'email_configured',
        false,
        'BREVO_API_URL must match the approved endpoint https://api.brevo.com/v3/smtp/email',
      );
    } else if (!smtpFrom || !smtpFrom.includes('@')) {
      record(
        'email_configured',
        false,
        'SMTP_FROM must contain a verified sender email address when EMAIL_PROVIDER=brevo',
      );
    } else {
      // Restricted transactional-only Brevo keys cannot always call /v3/account;
      // validate allowlisted HTTPS configuration locally without claiming live connectivity.
      record(
        'email_configured',
        true,
        'Brevo HTTPS config valid (endpoint allowlisted, key present, sender formatted); live connectivity/delivery NOT probed',
      );
    }
  } else if (emailProvider === 'smtp') {
    const smtpHost = (rawEnv.SMTP_HOST ?? '').trim();
    const smtpPlaceholder =
      !smtpHost ||
      smtpHost.toUpperCase().includes('REPLACE_WITH') ||
      !smtpFrom ||
      !smtpFrom.includes('@');
    if (smtpPlaceholder) {
      record(
        'email_configured',
        false,
        `SMTP_HOST ("${smtpHost}") and SMTP_FROM ("${smtpFrom}") must be configured with valid values`,
      );
    } else {
      try {
        const smtpOk = await resolvedDeps.verifySmtp(rawEnv);
        record(
          'email_configured',
          smtpOk,
          smtpOk ? `SMTP verified (${smtpHost})` : `SMTP verification returned false for ${smtpHost}`,
        );
      } catch (err: any) {
        record(
          'email_configured',
          false,
          `SMTP verification failed for ${smtpHost}: ${err?.message ?? String(err)}`,
        );
      }
    }
  } else {
    record(
      'email_configured',
      false,
      `Unsupported EMAIL_PROVIDER "${emailProvider}" (expected "smtp" or "brevo")`,
    );
  }

  return {
    passed: checks.every((c) => c.status === 'PASS'),
    checks,
  };
}

export function formatPreflightChecklist(checks: PreflightCheckResult[]): string {
  const lines = ['=== Agree2Met Production Preflight Checklist ==='];
  for (const check of checks) {
    lines.push(`[${check.status}] ${check.name}: ${check.detail}`);
  }
  const passCount = checks.filter((c) => c.status === 'PASS').length;
  lines.push(`Summary: ${passCount}/${checks.length} checks passed`);
  return lines.join('\n');
}

export async function runProductionPreflight(
  options: { exitOnFailure?: boolean; logOutput?: boolean } = {},
  rawEnv: Record<string, string | undefined> = process.env,
  deps?: PreflightDependencies,
): Promise<PreflightCheckResult[]> {
  const report = await evaluateProductionPreflight(rawEnv, deps);
  const formatted = formatPreflightChecklist(report.checks);
  if (options.logOutput !== false) {
    const { logger } = await import('../utils/logger.js');
    if (report.passed) {
      logger.info({ checks: report.checks }, 'Production preflight checks passed');
    } else {
      logger.error({ checks: report.checks }, 'Production preflight checks FAILED');
    }
    console.log(formatted);
  }

  if (!report.passed) {
    const failedNames = report.checks
      .filter((c) => c.status === 'FAIL')
      .map((c) => `${c.name} (${c.detail})`)
      .join('; ');
    if (options.exitOnFailure) {
      process.exit(1);
    }
    throw new Error(`Production preflight failed: ${failedNames}`);
  }

  return report.checks;
}

if (typeof require !== 'undefined' && require.main === module) {
  runProductionPreflight({ exitOnFailure: false, logOutput: true })
    .then(async () => {
      const [{ prisma }, { redis }] = await Promise.all([
        import('../config/db.js'),
        import('../config/redis.js'),
      ]);
      await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
      process.exit(0);
    })
    .catch(async (err) => {
      if (err instanceof Error && err.message.startsWith('Environment validation failed:')) {
        console.error(
          formatPreflightChecklist([
            { name: 'configuration', status: 'FAIL', detail: 'Invalid environment configuration' },
          ]),
        );
        process.exit(1);
      }
      console.error(err instanceof Error ? err.message : String(err));
      try {
        const [{ prisma }, { redis }] = await Promise.all([
          import('../config/db.js'),
          import('../config/redis.js'),
        ]);
        await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
      } catch {
        // Ignore cleanup errors when database/redis never connected
      }
      process.exit(1);
    });
}
