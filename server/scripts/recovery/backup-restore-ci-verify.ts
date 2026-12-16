import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

const mode = process.argv[2] || '';
const targetFile = process.argv[3] || '';

assertIsolatedTestEnvironment('12D CI backup-restore drill verification');

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}

function buildS3(): { client: S3Client; bucket: string } {
  const endpointRaw = process.env.PRIMARY_STORAGE_ENDPOINT || process.env.STORAGE_ENDPOINT || '127.0.0.1';
  const port = process.env.PRIMARY_STORAGE_PORT || process.env.STORAGE_PORT || '9000';
  const useSsl = (process.env.PRIMARY_STORAGE_USE_SSL || process.env.STORAGE_USE_SSL || 'false') === 'true';
  const endpoint = /^https?:\/\//i.test(endpointRaw)
    ? endpointRaw
    : `${useSsl ? 'https' : 'http'}://${endpointRaw}:${port}`;

  const bucket = process.env.PRIMARY_STORAGE_BUCKET || process.env.STORAGE_BUCKET || '';
  if (!bucket) throw new Error('PRIMARY_STORAGE_BUCKET/STORAGE_BUCKET is required');

  const client = new S3Client({
    endpoint,
    region: process.env.PRIMARY_STORAGE_REGION || process.env.STORAGE_REGION || 'us-east-1',
    credentials: {
      accessKeyId: process.env.PRIMARY_STORAGE_ACCESS_KEY || process.env.STORAGE_ACCESS_KEY || 'minioadmin',
      secretAccessKey: process.env.PRIMARY_STORAGE_SECRET_KEY || process.env.STORAGE_SECRET_KEY || 'minioadmin',
    },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { client, bucket };
}

async function collectCounts(prisma: PrismaClient) {
  const [
    users,
    organizations,
    agreements,
    agreementVersions,
    agreementDocuments,
    agreementAttachments,
    auditEvents,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.organization.count(),
    prisma.agreement.count(),
    prisma.agreementVersion.count(),
    prisma.agreementDocument.count({ where: { status: 'READY' } }),
    prisma.agreementAttachment.count({ where: { deletedAt: null } }),
    prisma.auditEvent.count(),
  ]);
  return {
    users,
    organizations,
    agreements,
    agreementVersions,
    agreementDocuments,
    agreementAttachments,
    auditEvents,
  };
}

async function streamToBuffer(body: any): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of body) {
    chunks.push(typeof c === 'string' ? Buffer.from(c) : Buffer.from(c));
  }
  return Buffer.concat(chunks);
}

async function main() {
  const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  try {
    if (mode === 'snapshot-counts') {
      if (!targetFile) throw new Error('Expected output JSON path for snapshot-counts');
      const counts = await collectCounts(prisma);
      if (counts.users < 1 || counts.agreements < 1 || counts.agreementDocuments < 1 || counts.agreementAttachments < 1 || counts.auditEvents < 1) {
        throw new Error(`Expected seeded non-zero counts before backup, got: ${JSON.stringify(counts)}`);
      }
      await fs.mkdir(path.dirname(path.resolve(targetFile)), { recursive: true });
      await fs.writeFile(targetFile, JSON.stringify(counts, null, 2));
      console.log('Pre-wipe counts:', JSON.stringify(counts));
      return;
    }

    if (mode === 'verify-after-restore') {
      if (!targetFile) throw new Error('Expected pre-wipe JSON path for verify-after-restore');
      const expected = JSON.parse(await fs.readFile(targetFile, 'utf8')) as Record<string, number>;
      const actual = await collectCounts(prisma);

      for (const [k, expVal] of Object.entries(expected)) {
        if ((actual as Record<string, number>)[k] !== expVal) {
          throw new Error(
            `Restored count mismatch for ${k}: expected ${expVal}, got ${(actual as Record<string, number>)[k]}`,
          );
        }
      }

      const { auditService } = await import('../../src/services/audit.service.js');
      const allAgreements = await prisma.agreement.findMany({
        select: { id: true, referenceNumber: true },
        orderBy: { createdAt: 'asc' },
      });

      const brokenChains: Array<{ id: string; referenceNumber: string; error?: string }> = [];
      for (const ag of allAgreements) {
        const res = await auditService.verifyChain(ag.id);
        if (!res.isValid) {
          brokenChains.push({
            id: ag.id,
            referenceNumber: ag.referenceNumber,
            error: res.reason || 'verifyChain returned isValid=false',
          });
        }
      }
      if (brokenChains.length > 0) {
        throw new Error(`Audit chain verification failed after restore: ${JSON.stringify(brokenChains)}`);
      }

      const { client, bucket } = buildS3();
      const docs = await prisma.agreementDocument.findMany({
        where: { status: 'READY' },
        select: { id: true, storageKey: true, sha256: true },
      });
      const atts = await prisma.agreementAttachment.findMany({
        where: { deletedAt: null },
        select: { id: true, storageKey: true, sha256: true },
      });

      for (const doc of docs) {
        if (!doc.storageKey) throw new Error(`Document ${doc.id} missing storageKey`);
        const obj = await client.send(new GetObjectCommand({ Bucket: bucket, Key: doc.storageKey }));
        const buf = await streamToBuffer(obj.Body);
        const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
        if (doc.sha256 && actualSha !== doc.sha256) {
          throw new Error(`Document ${doc.id} SHA-256 mismatch: expected ${doc.sha256}, got ${actualSha}`);
        }
      }

      for (const att of atts) {
        const obj = await client.send(new GetObjectCommand({ Bucket: bucket, Key: att.storageKey }));
        const buf = await streamToBuffer(obj.Body);
        const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
        if (actualSha !== att.sha256) {
          throw new Error(`Attachment ${att.id} SHA-256 mismatch: expected ${att.sha256}, got ${actualSha}`);
        }
      }

      const summary = {
        ok: true,
        restoredCounts: actual,
        verifiedAgreements: allAgreements.length,
        verifiedDocuments: docs.length,
        verifiedAttachments: atts.length,
      };
      console.log('RESTORE_DRILL_VERIFIED:', JSON.stringify(summary, null, 2));
      return;
    }

    throw new Error(`Unknown mode '${mode}' (expected snapshot-counts or verify-after-restore)`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
