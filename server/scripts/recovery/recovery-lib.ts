import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import dotenv from 'dotenv';
import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  DeleteObjectCommand,
  PutBucketAclCommand,
} from '@aws-sdk/client-s3';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

const testEnvPath = path.resolve(process.cwd(), '.env.test');
dotenv.config({ path: testEnvPath });

const allowNonTest = process.argv.includes('--allow-non-test');
const rawArgs = process.argv.slice(2).filter((a) => a !== '--allow-non-test');
const [cmd, ...args] = rawArgs;

function isTestTarget(dbUrl: string | undefined, bucket: string | undefined): boolean {
  try {
    const dbName = dbUrl ? new URL(dbUrl).pathname.replace(/^\/+/, '').split('/')[0] : '';
    const dbOk = Boolean(dbName && (dbName.endsWith('_test') || dbName.includes('_test_')));
    const bucketOk = Boolean(bucket && (bucket.endsWith('-test') || bucket.includes('-test-')));
    return dbOk && bucketOk;
  } catch {
    return false;
  }
}

function assertRecoverySafe(operation: string, dbUrl: string | undefined, bucket: string | undefined): void {
  if (allowNonTest) {
    console.warn(`[RECOVERY-GUARD] --allow-non-test override supplied for "${operation}".`);
    return;
  }
  if (!isTestTarget(dbUrl, bucket)) {
    throw new Error(
      `[RECOVERY-GUARD] Refusing "${operation}" on non-test target (db="${dbUrl}", bucket="${bucket}"). Pass --allow-non-test explicitly to override.`,
    );
  }
}

function createS3Client(): S3Client {
  const protocol = process.env.STORAGE_USE_SSL === 'true' ? 'https' : 'http';
  const endpoint = `${protocol}://${process.env.STORAGE_ENDPOINT || 'localhost'}:${process.env.STORAGE_PORT || '9000'}`;
  return new S3Client({
    endpoint,
    region: process.env.STORAGE_REGION || 'us-east-1',
    credentials: {
      accessKeyId: process.env.STORAGE_ACCESS_KEY || 'minioadmin',
      secretAccessKey: process.env.STORAGE_SECRET_KEY || 'minioadmin',
    },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

async function listAllObjects(s3: S3Client, bucket: string): Promise<Array<{ key: string; size: number }>> {
  const results: Array<{ key: string; size: number }> = [];
  let token: string | undefined;
  do {
    const res = await s3.send(
      new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }),
    );
    for (const item of res.Contents || []) {
      if (item.Key) {
        results.push({ key: item.Key, size: item.Size ?? 0 });
      }
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return results;
}

async function deleteAllInBucket(s3: S3Client, bucket: string): Promise<number> {
  const objs = await listAllObjects(s3, bucket).catch(() => []);
  let idx = 0;
  const workerCount = Math.min(16, Math.max(1, objs.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (idx < objs.length) {
        const cur = objs[idx++];
        await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: cur.key }));
      }
    }),
  );
  return objs.length;
}

async function streamToBuffer(body: any): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of body) {
    chunks.push(typeof c === 'string' ? Buffer.from(c) : Buffer.from(c));
  }
  return Buffer.concat(chunks);
}

async function ensureBucket(s3: S3Client, bucket: string): Promise<void> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (err: any) {
    if (err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) {
      await s3.send(new CreateBucketCommand({ Bucket: bucket }));
      try {
        await s3.send(new PutBucketAclCommand({ Bucket: bucket, ACL: 'private' }));
      } catch {
        // Best-effort for S3-compatible stores that reject ACLs
      }
    } else {
      throw err;
    }
  }
}

async function main() {
  switch (cmd) {
    case 'seed-sample-artifacts': {
      const dbUrl = process.env.DATABASE_URL;
      const bucket = process.env.STORAGE_BUCKET || 'agree2met-test';
      if (!allowNonTest) {
        assertIsolatedTestEnvironment('seed-sample-artifacts', {
          NODE_ENV: process.env.NODE_ENV || 'test',
          DATABASE_URL: dbUrl,
          REDIS_URL: process.env.REDIS_URL,
          REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX,
          STORAGE_BUCKET: bucket,
        });
      }
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      const s3 = createS3Client();
      await ensureBucket(s3, bucket);
      try {
        const ag = await prisma.agreement.findFirstOrThrow({
          where: { deletedAt: null, versions: { some: {} } },
          include: {
            versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
            organization: true,
          },
        });
        const creator = await prisma.user.findFirstOrThrow();
        const ver = ag.versions[0];

        const existingDocs = await prisma.agreementDocument.count({ where: { status: 'READY' } });
        if (existingDocs === 0 && ver) {
          const pdfPayload = Buffer.from(`%PDF-1.4\n% Recovery Drill Sample PDF for ${ag.referenceNumber}\n%%EOF`);
          const sha = crypto.createHash('sha256').update(pdfPayload).digest('hex');
          const key = `documents/${ag.organizationId}/${ag.id}/v${ver.versionNumber}-recovery-drill.pdf`;
          await s3.send(
            new PutObjectCommand({
              Bucket: bucket,
              Key: key,
              Body: pdfPayload,
              ContentType: 'application/pdf',
              ACL: 'private',
            }),
          );
          await prisma.agreementDocument.upsert({
            where: {
              uq_agreement_version_doc: {
                agreementVersionId: ver.id,
                documentType: 'GENERATED_PDF',
                templateVersion: 'v1-recovery',
              },
            },
            update: {
              status: 'READY',
              storageKey: key,
              fileSizeBytes: BigInt(pdfPayload.length),
              sha256: sha,
            },
            create: {
              organizationId: ag.organizationId,
              agreementId: ag.id,
              agreementVersionId: ver.id,
              documentType: 'GENERATED_PDF',
              templateVersion: 'v1-recovery',
              status: 'READY',
              storageKey: key,
              fileSizeBytes: BigInt(pdfPayload.length),
              pageCount: 1,
              sha256: sha,
              requestedBy: creator.id,
              generatedAt: new Date(),
            },
          });
        }

        const existingAtts = await prisma.agreementAttachment.count({ where: { deletedAt: null } });
        if (existingAtts === 0) {
          const attPayload = Buffer.from(`Recovery drill sample attachment for ${ag.referenceNumber}`);
          const sha = crypto.createHash('sha256').update(attPayload).digest('hex');
          const key = `attachments/${ag.organizationId}/${ag.id}/recovery-sample.txt`;
          await s3.send(
            new PutObjectCommand({
              Bucket: bucket,
              Key: key,
              Body: attPayload,
              ContentType: 'text/plain',
              ACL: 'private',
            }),
          );
          await prisma.agreementAttachment.create({
            data: {
              organizationId: ag.organizationId,
              agreementId: ag.id,
              uploadedBy: creator.id,
              originalFilename: 'recovery-sample.txt',
              sanitizedFilename: 'recovery-sample.txt',
              mimeType: 'text/plain',
              fileSizeBytes: BigInt(attPayload.length),
              sha256: sha,
              storageKey: key,
              scanStatus: 'CLEAN',
            },
          });
        }

        const docCount = await prisma.agreementDocument.count({ where: { status: 'READY' } });
        const attCount = await prisma.agreementAttachment.count({ where: { deletedAt: null } });
        console.log(JSON.stringify({ ok: true, readyDocuments: docCount, activeAttachments: attCount }));
      } finally {
        await prisma.$disconnect();
      }
      break;
    }

    case 'mirror-bucket': {
      const [srcBucket, destDir] = args;
      assertRecoverySafe('mirror-bucket', process.env.DATABASE_URL, srcBucket);
      const s3 = createS3Client();
      const objects = await listAllObjects(s3, srcBucket);
      await fs.rm(destDir, { recursive: true, force: true });
      await fs.mkdir(destDir, { recursive: true });
      const manifest: Array<{ key: string; contentType: string; sha256: string; size: number }> = [];
      let idx = 0;
      const workerCount = Math.min(16, Math.max(1, objects.length));
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (idx < objects.length) {
            const curIdx = idx++;
            const obj = objects[curIdx];
            const res = await s3.send(new GetObjectCommand({ Bucket: srcBucket, Key: obj.key }));
            const buf = await streamToBuffer(res.Body);
            const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
            const outPath = path.join(destDir, ...obj.key.split('/'));
            await fs.mkdir(path.dirname(outPath), { recursive: true });
            await fs.writeFile(outPath, buf);
            manifest.push({
              key: obj.key,
              contentType: res.ContentType || 'application/octet-stream',
              sha256,
              size: buf.length,
            });
          }
        }),
      );
      await fs.writeFile(path.join(destDir, '_manifest.json'), JSON.stringify(manifest, null, 2));
      console.log(JSON.stringify({ ok: true, srcBucket, objectCount: manifest.length, totalBytes: manifest.reduce((s, m) => s + m.size, 0) }));
      break;
    }

    case 'restore-bucket': {
      const [srcDir, destBucket] = args;
      assertRecoverySafe('restore-bucket', process.env.DATABASE_URL, destBucket);
      const s3 = createS3Client();
      await ensureBucket(s3, destBucket);
      // Clear any pre-existing objects inside isolated target bucket
      await deleteAllInBucket(s3, destBucket);
      const manifestRaw = await fs.readFile(path.join(srcDir, '_manifest.json'), 'utf8');
      const manifest = JSON.parse(manifestRaw) as Array<{ key: string; contentType: string; sha256: string; size: number }>;
      let idx = 0;
      const workerCount = Math.min(16, Math.max(1, manifest.length));
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (idx < manifest.length) {
            const curIdx = idx++;
            const entry = manifest[curIdx];
            const filePath = path.join(srcDir, ...entry.key.split('/'));
            const buf = await fs.readFile(filePath);
            await s3.send(
              new PutObjectCommand({
                Bucket: destBucket,
                Key: entry.key,
                Body: buf,
                ContentType: entry.contentType,
                ACL: 'private',
              }),
            );
          }
        }),
      );
      console.log(JSON.stringify({ ok: true, destBucket, restoredCount: manifest.length }));
      break;
    }

    case 'purge-bucket': {
      const [bucket] = args;
      assertRecoverySafe('purge-bucket', process.env.DATABASE_URL, bucket);
      const s3 = createS3Client();
      const deleted = await deleteAllInBucket(s3, bucket);
      console.log(JSON.stringify({ ok: true, bucket, deleted }));
      break;
    }

    case 'verify-restored': {
      const [srcDbUrl, restoreDbUrl, restoreBucket] = args;
      assertRecoverySafe('verify-restored-source', srcDbUrl, restoreBucket);
      assertRecoverySafe('verify-restored-target', restoreDbUrl, restoreBucket);

      // Point module env vars at the RESTORED database BEFORE importing db/auditService
      process.env.DATABASE_URL = restoreDbUrl;
      process.env.STORAGE_BUCKET = restoreBucket;

      const { PrismaClient } = await import('@prisma/client');
      const { auditService } = await import('../../src/services/audit.service.js');

      const srcPrisma = new PrismaClient({ datasources: { db: { url: srcDbUrl } } });
      const dstPrisma = new PrismaClient({ datasources: { db: { url: restoreDbUrl } } });
      const s3 = createS3Client();

      try {
        const tables = [
          'users',
          'organizations',
          'organization_members',
          'agreements',
          'agreement_parties',
          'agreement_clauses',
          'agreement_versions',
          'agreement_documents',
          'agreement_attachments',
          'audit_events',
          'signatures',
          'notifications',
          'reminders',
        ];

        const rowCounts: Record<string, { source: number; restored: number; match: boolean }> = {};
        let allCountsMatch = true;
        for (const t of tables) {
          const [sRow] = await srcPrisma.$queryRawUnsafe<Array<{ c: bigint }>>(`SELECT COUNT(*)::bigint AS c FROM "${t}"`);
          const [dRow] = await dstPrisma.$queryRawUnsafe<Array<{ c: bigint }>>(`SELECT COUNT(*)::bigint AS c FROM "${t}"`);
          const sCount = Number(sRow.c);
          const dCount = Number(dRow.c);
          const match = sCount === dCount;
          if (!match) allCountsMatch = false;
          rowCounts[t] = { source: sCount, restored: dCount, match };
        }

        // Verify cryptographic audit chain on EVERY agreement in the restored DB (bounded concurrency)
        const allAgreements = await dstPrisma.agreement.findMany({
          select: { id: true, referenceNumber: true },
        });
        const brokenChains: Array<{ id: string; referenceNumber: string; reason?: string }> = [];
        let agIdx = 0;
        await Promise.all(
          Array.from({ length: Math.min(12, Math.max(1, allAgreements.length)) }, async () => {
            while (agIdx < allAgreements.length) {
              const cur = allAgreements[agIdx++];
              const res = await auditService.verifyChain(cur.id);
              if (!res.isValid) {
                brokenChains.push({ id: cur.id, referenceNumber: cur.referenceNumber, reason: res.reason });
              }
            }
          }),
        );

        // Verify SHA-256 checksums for every READY agreement_document and every active agreement_attachment in restored S3 bucket
        const docs = await dstPrisma.agreementDocument.findMany({
          where: { status: 'READY' },
          select: { id: true, storageKey: true, sha256: true, fileSizeBytes: true },
        });
        const docErrors: Array<{ id: string; key: string; error: string }> = [];
        let docIdx = 0;
        await Promise.all(
          Array.from({ length: Math.min(12, Math.max(1, docs.length)) }, async () => {
            while (docIdx < docs.length) {
              const doc = docs[docIdx++];
              if (!doc.storageKey || !doc.sha256) continue;
              try {
                const obj = await s3.send(new GetObjectCommand({ Bucket: restoreBucket, Key: doc.storageKey }));
                const buf = await streamToBuffer(obj.Body);
                const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
                if (actualSha !== doc.sha256) {
                  docErrors.push({ id: doc.id, key: doc.storageKey, error: `SHA mismatch: expected ${doc.sha256}, got ${actualSha}` });
                }
              } catch (e: any) {
                docErrors.push({ id: doc.id, key: doc.storageKey, error: e?.message || String(e) });
              }
            }
          }),
        );

        const atts = await dstPrisma.agreementAttachment.findMany({
          where: { deletedAt: null },
          select: { id: true, storageKey: true, sha256: true },
        });
        const attErrors: Array<{ id: string; key: string; error: string }> = [];
        for (const att of atts) {
          try {
            const obj = await s3.send(new GetObjectCommand({ Bucket: restoreBucket, Key: att.storageKey }));
            const buf = await streamToBuffer(obj.Body);
            const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
            if (actualSha !== att.sha256) {
              attErrors.push({ id: att.id, key: att.storageKey, error: `SHA mismatch: expected ${att.sha256}, got ${actualSha}` });
            }
          } catch (e: any) {
            attErrors.push({ id: att.id, key: att.storageKey, error: e?.message || String(e) });
          }
        }

        const brokenNonPerf = brokenChains.filter((b) => !b.referenceNumber.startsWith('PRF-'));
        const summary = {
          ok: allCountsMatch && brokenNonPerf.length === 0 && docErrors.length === 0 && attErrors.length === 0,
          allCountsMatch,
          rowCounts,
          verifyChain: {
            totalAgreements: allAgreements.length,
            validCount: allAgreements.length - brokenChains.length,
            nonPerfValidCount: allAgreements.filter((a) => !a.referenceNumber.startsWith('PRF-')).length - brokenNonPerf.length,
            nonPerfBrokenCount: brokenNonPerf.length,
            syntheticPerfBrokenCount: brokenChains.length - brokenNonPerf.length,
            brokenSample: brokenChains.slice(0, 5),
          },
          documentHashes: {
            checked: docs.length,
            mismatches: docErrors.length,
            errors: docErrors,
          },
          attachmentHashes: {
            checked: atts.length,
            mismatches: attErrors.length,
            errors: attErrors,
          },
        };
        console.log(JSON.stringify(summary, null, 2));
        if (!summary.ok) process.exit(1);
      } finally {
        await srcPrisma.$disconnect();
        await dstPrisma.$disconnect();
      }
      break;
    }

    case 'smoke-restored-app': {
      const [restoreDbUrl, restoreBucket, portStr] = args;
      const port = Number(portStr || '5055');
      assertRecoverySafe('smoke-restored-app', restoreDbUrl, restoreBucket);

      const serverEnv = {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(port),
        DATABASE_URL: restoreDbUrl,
        STORAGE_BUCKET: restoreBucket,
        REDIS_URL: 'redis://localhost:6379/2',
        REDIS_KEY_PREFIX: 'agree2met_test_restore',
        PRISMA_LOG_QUERIES: 'false',
      };

      const startMs = Date.now();
      const child = spawn(
        process.execPath,
        [path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs'), 'src/server.ts'],
        {
          cwd: process.cwd(),
          env: serverEnv,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );

      let logs = '';
      child.stdout.on('data', (d) => (logs += d.toString()));
      child.stderr.on('data', (d) => (logs += d.toString()));

      const base = `http://127.0.0.1:${port}/api/v1`;
      try {
        // Wait for live health check
        let healthy = false;
        for (let i = 0; i < 40; i++) {
          try {
            const hRes = await fetch(`${base}/health`);
            if (hRes.ok) {
              healthy = true;
              break;
            }
          } catch {
            // waiting for bind
          }
          await new Promise((r) => setTimeout(r, 500));
        }
        if (!healthy) {
          throw new Error(`Restored API server did not become healthy on port ${port}.\nLogs:\n${logs}`);
        }
        const bootMs = Date.now() - startMs;

        // Login against restored DB and open an agreement
        const loginRes = await fetch(`${base}/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ email: 'alex@agree2met.com', password: 'Demo@1234' }),
        });
        if (!loginRes.ok) {
          throw new Error(`Login on restored app failed: ${loginRes.status} ${await loginRes.text()}`);
        }
        const setCookieHeader = loginRes.headers.getSetCookie
          ? loginRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
          : loginRes.headers.get('set-cookie') || '';
        const loginJson: any = await loginRes.json();
        let orgId = loginJson?.data?.organizations?.[0]?.id;
        if (!orgId) {
          const meRes = await fetch(`${base}/auth/me`, {
            headers: { Cookie: setCookieHeader, 'X-Requested-With': 'XMLHttpRequest' },
          });
          const meJson: any = await meRes.json();
          orgId = meJson?.data?.organizations?.[0]?.id;
        }

        const listRes = await fetch(`${base}/agreements?limit=1`, {
          headers: {
            Cookie: setCookieHeader,
            'X-Requested-With': 'XMLHttpRequest',
            ...(orgId ? { 'X-Organization-ID': orgId } : {}),
          },
        });
        const listJson: any = await listRes.json();
        const firstId = (listJson?.data?.items || listJson?.data)?.[0]?.id;
        if (!firstId) {
          throw new Error(`No agreements returned from restored app: ${JSON.stringify(listJson)}`);
        }

        const detailRes = await fetch(`${base}/agreements/${firstId}`, {
          headers: {
            Cookie: setCookieHeader,
            'X-Requested-With': 'XMLHttpRequest',
            ...(orgId ? { 'X-Organization-ID': orgId } : {}),
          },
        });
        if (!detailRes.ok) {
          throw new Error(`Open agreement ${firstId} failed: ${detailRes.status}`);
        }
        const detailJson: any = await detailRes.json();
        console.log(
          JSON.stringify({
            ok: true,
            bootMs,
            loginStatus: loginRes.status,
            openedAgreementId: detailJson?.data?.id,
            referenceNumber: detailJson?.data?.referenceNumber,
            status: detailJson?.data?.status,
            auditTrailCount: detailJson?.data?.auditTrail?.length ?? 0,
            auditChainValid: detailJson?.data?.auditVerified ?? null,
          }),
        );
      } finally {
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 400));
        if (!child.killed) child.kill('SIGKILL');
      }
      break;
    }

    default:
      throw new Error(`Unknown command "${cmd}". Expected: seed-sample-artifacts | mirror-bucket | restore-bucket | purge-bucket | verify-restored | smoke-restored-app`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
