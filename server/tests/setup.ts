import { env } from '../src/config/env.js';
import { assertIsolatedTestEnvironment } from '../test-support/test-guard.js';

// Enforce strict isolation before ANY test file runs so tests cannot accidentally
// write to or wipe development/production databases, buckets, or Redis DB 0.
assertIsolatedTestEnvironment('vitest-setup', {
  NODE_ENV: process.env.NODE_ENV ?? env.NODE_ENV,
  DATABASE_URL: env.DATABASE_URL,
  REDIS_URL: env.REDIS_URL,
  REDIS_KEY_PREFIX: env.REDIS_KEY_PREFIX,
  STORAGE_BUCKET: env.STORAGE_BUCKET,
});
