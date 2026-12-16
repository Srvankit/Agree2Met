import dotenv from 'dotenv';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { assertIsolatedTestEnvironment } from '../test-support/test-guard.js';

// Must run BEFORE importing @prisma/client so Prisma's auto-dotenv loader does not inject dev .env
const testEnvPath = path.resolve(process.cwd(), '.env.test');
dotenv.config({ path: testEnvPath });

const runtimeEnv = {
  NODE_ENV: process.env.NODE_ENV || 'test',
  DATABASE_URL: process.env.DATABASE_URL || '',
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379/1',
  REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX || 'agree2met_test',
  STORAGE_BUCKET: process.env.STORAGE_BUCKET || 'agree2met-test',
};

async function ensureTestDatabaseExists(databaseUrl: string, targetDbName: string): Promise<void> {
  const { PrismaClient } = await import('@prisma/client');
  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = '/postgres';
  adminUrl.search = '';

  const adminPrisma = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
  try {
    const existing = await adminPrisma.$queryRawUnsafe<Array<{ datname: string }>>(
      `SELECT datname FROM pg_database WHERE datname = $1`,
      targetDbName,
    );
    if (existing.length === 0) {
      if (!/^[a-zA-Z0-9_]+$/.test(targetDbName)) {
        throw new Error(`Unsafe database identifier: ${targetDbName}`);
      }
      await adminPrisma.$executeRawUnsafe(`CREATE DATABASE "${targetDbName}"`);
      console.log(`[test-prep] Created PostgreSQL database "${targetDbName}".`);
    } else {
      console.log(`[test-prep] PostgreSQL database "${targetDbName}" already exists.`);
    }
  } finally {
    await adminPrisma.$disconnect();
  }
}

async function ensureTestBucketExists(bucket: string): Promise<void> {
  const { storageService } = await import('../src/services/storage.service.js');
  await storageService.ensureBucket();
  console.log(`[test-prep] Ensured isolated S3 test bucket "${bucket}" with CORS.`);
}

async function main() {
  const verified = assertIsolatedTestEnvironment('prepare-test-env', runtimeEnv);

  await ensureTestDatabaseExists(runtimeEnv.DATABASE_URL, verified.dbName);

  const childEnv = {
    ...process.env,
    ...runtimeEnv,
  };

  console.log(`[test-prep] Running Prisma migrations on ${verified.dbName}...`);
  execSync('npx prisma migrate deploy', {
    cwd: process.cwd(),
    env: childEnv,
    stdio: 'inherit',
  });

  console.log(`[test-prep] Seeding baseline fixture data in ${verified.dbName}...`);
  execSync('npx tsx prisma/seed.ts', {
    cwd: process.cwd(),
    env: childEnv,
    stdio: 'inherit',
  });

  await ensureTestBucketExists(verified.bucket);

  const { Redis } = await import('ioredis');
  const redis = new Redis(runtimeEnv.REDIS_URL, { maxRetriesPerRequest: 1 });
  try {
    await redis.flushdb();
    console.log(`[test-prep] Flushed Redis test DB /${verified.redisDb} cleanly.`);
  } finally {
    await redis.quit();
  }

  console.log('[test-prep] Isolated test environment is ready.');
}

main().catch((err) => {
  console.error('[test-prep] Failed:', err);
  process.exit(1);
});
