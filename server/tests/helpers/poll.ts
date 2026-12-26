import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { prisma } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { redis } from '../../src/config/redis.js';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

export interface PollOptions {
  timeoutMs?: number;
  intervalMs?: number;
  description?: string;
}

/**
 * Deterministic condition polling helper for async background workers, queues, and Mailpit delivery.
 * Avoids flaky blind sleeps and centralizes timer cleanup.
 */
export async function pollUntil<T>(
  predicate: () => Promise<T | null | false | undefined> | T | null | false | undefined,
  options: PollOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const intervalMs = options.intervalMs ?? 150;
  const deadline = Date.now() + timeoutMs;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const result = await predicate();
    if (result) {
      return result;
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `Timed out after ${timeoutMs}ms waiting for condition${options.description ? `: ${options.description}` : ''}`,
      );
    }
    // eslint-disable-next-line no-restricted-syntax
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/**
 * Flushes ONLY the isolated test Redis DB after asserting test-environment guardrails.
 */
export async function flushTestRedis(): Promise<void> {
  assertIsolatedTestEnvironment('flushTestRedis', {
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: env.DATABASE_URL,
    REDIS_URL: env.REDIS_URL,
    REDIS_KEY_PREFIX: env.REDIS_KEY_PREFIX,
    STORAGE_BUCKET: env.STORAGE_BUCKET,
  });

  if (redis.status === 'wait') {
    await redis.connect();
  }
  await redis.flushdb();
}

/**
 * Removes all uploaded objects from the isolated `-test` S3 bucket.
 */
export async function cleanupTestBucket(prefix = ''): Promise<number> {
  const { bucket } = assertIsolatedTestEnvironment('cleanupTestBucket', {
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: env.DATABASE_URL,
    REDIS_URL: env.REDIS_URL,
    REDIS_KEY_PREFIX: env.REDIS_KEY_PREFIX,
    STORAGE_BUCKET: env.STORAGE_BUCKET,
  });

  const protocol = env.STORAGE_USE_SSL ? 'https' : 'http';
  const s3 = new S3Client({
    region: env.STORAGE_REGION,
    endpoint: `${protocol}://${env.STORAGE_ENDPOINT}:${env.STORAGE_PORT}`,
    credentials: {
      accessKeyId: env.STORAGE_ACCESS_KEY,
      secretAccessKey: env.STORAGE_SECRET_KEY,
    },
    forcePathStyle: true,
  });

  let deletedCount = 0;
  let continuationToken: string | undefined;
  do {
    const listed = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix || undefined,
        ContinuationToken: continuationToken,
      }),
    );
    const objects = (listed.Contents ?? [])
      .map((item) => item.Key)
      .filter((k): k is string => Boolean(k))
      .map((Key) => ({ Key }));
    if (objects.length > 0) {
      await s3.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: objects },
        }),
      );
      deletedCount += objects.length;
    }
    continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (continuationToken);

  return deletedCount;
}

/**
 * Guarded clean-up helper for temporary agreement graphs created inside a test suite.
 */
export async function deleteTestAgreementsByIds(agreementIds: string[]): Promise<void> {
  if (agreementIds.length === 0) return;
  assertIsolatedTestEnvironment('deleteTestAgreementsByIds', {
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: env.DATABASE_URL,
    REDIS_URL: env.REDIS_URL,
    REDIS_KEY_PREFIX: env.REDIS_KEY_PREFIX,
    STORAGE_BUCKET: env.STORAGE_BUCKET,
  });

  await prisma.notification.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.reminder.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.integrityCheck.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.agreementAttachment.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.agreementDocument.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.reviewResponse.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.signature.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.signatureRequest.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.auditEvent.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.agreementVersion.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.agreementClause.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.agreementParty.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.agreementPaymentTerm.deleteMany({ where: { agreementId: { in: agreementIds } } });
  await prisma.agreement.deleteMany({ where: { id: { in: agreementIds } } });
}
