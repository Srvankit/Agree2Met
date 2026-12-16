export interface TestEnvInput {
  NODE_ENV?: string;
  DATABASE_URL?: string;
  REDIS_URL?: string;
  REDIS_KEY_PREFIX?: string;
  STORAGE_BUCKET?: string;
}

/**
 * Validates that destructive test operations (schema resets, truncates, Redis flushes,
 * S3 bucket purges, E2E teardown, test clock/provider overrides, dev routes) ONLY run
 * against isolated test infrastructure.
 * Fails closed with an explicit error if targeting dev/prod databases, buckets, or Redis DB 0.
 */
export function assertIsolatedTestEnvironment(
  operation: string = 'test-operation',
  targetEnv: TestEnvInput = process.env,
): { dbName: string; bucket: string; redisDb: number; redisPrefix: string } {
  const errors: string[] = [];

  if (targetEnv.NODE_ENV !== 'test') {
    errors.push(`NODE_ENV must be "test" (got "${targetEnv.NODE_ENV ?? 'undefined'}")`);
  }

  let dbName = '';
  if (!targetEnv.DATABASE_URL) {
    errors.push('DATABASE_URL is missing');
  } else {
    try {
      const parsed = new URL(targetEnv.DATABASE_URL);
      dbName = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
      if (!dbName.endsWith('_test')) {
        errors.push(`DATABASE_URL database "${dbName}" must end with "_test"`);
      }
    } catch {
      errors.push('DATABASE_URL is not a valid URL');
    }
  }

  const bucket = targetEnv.STORAGE_BUCKET ?? '';
  if (!bucket.endsWith('-test')) {
    errors.push(`STORAGE_BUCKET "${bucket}" must end with "-test"`);
  }

  let redisDb = 0;
  const redisPrefix = (targetEnv.REDIS_KEY_PREFIX ?? '').trim();
  if (!targetEnv.REDIS_URL) {
    errors.push('REDIS_URL is missing');
  } else {
    try {
      const parsedRedis = new URL(targetEnv.REDIS_URL);
      const dbSegment = parsedRedis.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
      redisDb = dbSegment === '' ? 0 : Number.parseInt(dbSegment, 10);
      const hasIsolatedDb = Number.isInteger(redisDb) && redisDb >= 1;
      const hasIsolatedPrefix = /^agree2met_test|^test[:_]/i.test(redisPrefix);
      if (!hasIsolatedDb && !hasIsolatedPrefix) {
        errors.push(
          `REDIS_URL must select an isolated DB index (>= 1, got "/${Number.isNaN(redisDb) ? dbSegment : redisDb}") or REDIS_KEY_PREFIX must start with "test:" / "agree2met_test"`,
        );
      }
    } catch {
      errors.push('REDIS_URL is not a valid URL');
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `[TEST-GUARD] Refusing destructive operation "${operation}" outside an isolated test environment: ${errors.join('; ')}`,
    );
  }

  return { dbName, bucket, redisDb, redisPrefix };
}
