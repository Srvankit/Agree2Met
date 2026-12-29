// Owner-operated local Docker ClamAV scanning worker for Agree2Met Public Beta v1.0.
// Runs on the owner's workstation against local clamd (default 127.0.0.1:3310).
// Never runs on scheduled GitHub Actions runners with private user documents.
//
// Responsibilities (strict fail-closed):
//   1. Fetches PENDING_SCAN items from BETA_API_URL using SCANNER_WORKER_TOKEN.
//   2. Downloads object from private Tigris quarantine prefix.
//   3. Verifies SHA-256 matches the database record before scanning.
//   4. Streams bytes through local ClamAV TCP INSTREAM.
//   5. CLEAN   -> uploads to cleanKey, deletes quarantineKey, reports CLEAN.
//   6. INFECTED -> deletes quarantineKey immediately, reports INFECTED.
//   7. ERROR   -> leaves quarantineKey untouched, reports SCAN_ERROR.

import net from 'node:net';
import crypto from 'node:crypto';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} = require('@aws-sdk/client-s3');

export function scanBufferWithClamAv(
  buffer,
  { host = '127.0.0.1', port = 3310, timeoutMs = 15_000 } = {},
) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    const socket = net.createConnection({ host, port });
    const chunks = [];
    socket.setTimeout(timeoutMs, () => {
      finish({ status: 'SCAN_ERROR', detail: 'ClamAV scan timed out' });
    });

    socket.on('error', () => {
      finish({ status: 'SCAN_ERROR', detail: 'ClamAV daemon unreachable' });
    });

    socket.on('data', (d) => chunks.push(d));
    socket.on('end', () => {
      const response = Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim();
      if (/stream:\s*OK$/i.test(response)) {
        finish({ status: 'CLEAN', detail: 'ClamAV stream OK' });
      } else if (/FOUND$/i.test(response)) {
        const sig = response.replace(/^stream:\s*/i, '').replace(/\s*FOUND$/i, '').slice(0, 120);
        finish({ status: 'INFECTED', detail: `Malware detected: ${sig}` });
      } else {
        finish({ status: 'SCAN_ERROR', detail: `Unexpected ClamAV response` });
      }
    });

    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const chunkSize = 64 * 1024;
      for (let offset = 0; offset < buffer.length; offset += chunkSize) {
        const slice = buffer.subarray(offset, offset + chunkSize);
        const lenBuf = Buffer.alloc(4);
        lenBuf.writeUInt32BE(slice.length, 0);
        socket.write(lenBuf);
        socket.write(slice);
      }
      const zeroBuf = Buffer.alloc(4);
      socket.write(zeroBuf);
    });
  });
}

async function streamToBuffer(body) {
  const parts = [];
  for await (const chunk of Readable.from(body)) {
    parts.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
  }
  return Buffer.concat(parts);
}

export async function processPendingItem(item, { s3, bucket, scanFn, reportFn }) {
  const getRes = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: item.quarantineKey }));
  const buffer = await streamToBuffer(getRes.Body);
  const actualSha = crypto.createHash('sha256').update(buffer).digest('hex');

  if (actualSha.toLowerCase() !== String(item.sha256 || '').toLowerCase()) {
    await reportFn(item.id, {
      status: 'SCAN_ERROR',
      detail: 'Quarantine object SHA-256 mismatch',
    });
    return { id: item.id, status: 'SCAN_ERROR', reason: 'sha256_mismatch' };
  }

  const scanResult = await scanFn(buffer);

  if (scanResult.status === 'CLEAN') {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: item.cleanKey,
        Body: buffer,
        ContentType: item.mimeType || 'application/octet-stream',
      }),
    );
    await reportFn(item.id, {
      status: 'CLEAN',
      sha256: actualSha,
      cleanKey: item.cleanKey,
      detail: scanResult.detail,
    });
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: item.quarantineKey }));
    return { id: item.id, status: 'CLEAN' };
  }

  if (scanResult.status === 'INFECTED') {
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: item.quarantineKey }));
    await reportFn(item.id, {
      status: 'INFECTED',
      detail: scanResult.detail,
    });
    return { id: item.id, status: 'INFECTED' };
  }

  await reportFn(item.id, {
    status: 'SCAN_ERROR',
    detail: scanResult.detail,
  });
  return { id: item.id, status: 'SCAN_ERROR' };
}

export async function runOnce(rawEnv = process.env) {
  const apiUrl = (rawEnv.BETA_API_URL || '').trim().replace(/\/+$/, '');
  const workerToken = (rawEnv.SCANNER_WORKER_TOKEN || '').trim();
  const bucket = (rawEnv.STORAGE_BUCKET || '').trim();
  const endpoint = (rawEnv.STORAGE_ENDPOINT || 'https://t3.storage.dev').trim();
  const region = (rawEnv.STORAGE_REGION || 'auto').trim();
  const accessKeyId = (rawEnv.STORAGE_ACCESS_KEY || '').trim();
  const secretAccessKey = (rawEnv.STORAGE_SECRET_KEY || '').trim();
  const forcePathStyle = String(rawEnv.STORAGE_FORCE_PATH_STYLE || 'false').toLowerCase() === 'true';
  const clamHost = (rawEnv.CLAMAV_HOST || '127.0.0.1').trim();
  const clamPort = Number(rawEnv.CLAMAV_PORT || 3310);

  if (!apiUrl || !workerToken || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('Missing required scanner worker environment variables.');
  }

  const s3 = new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  try {
    const results = [];
    const scanQueues = [
      { kind: 'vault', listPath: '/api/v1/ops/vault/pending-scans?limit=10', reportBase: '/api/v1/ops/vault' },
      { kind: 'attachment', listPath: '/api/v1/ops/attachments/pending-scans?limit=10', reportBase: '/api/v1/ops/attachments' },
    ];

    for (const q of scanQueues) {
      const listRes = await fetch(`${apiUrl}${q.listPath}`, {
        headers: { authorization: `Bearer ${workerToken}` },
        redirect: 'error',
      });
      if (!listRes.ok) {
        if (q.kind === 'attachment' && listRes.status === 404) {
          continue; // Backward compatible with v1.0 deployments
        }
        throw new Error(`Failed to fetch pending ${q.kind} scans (HTTP ${listRes.status})`);
      }
      const listJson = await listRes.json();
      const items = listJson?.data?.items ?? [];

      for (const item of items) {
        const outcome = await processPendingItem(item, {
          s3,
          bucket,
          scanFn: (buf) => scanBufferWithClamAv(buf, { host: clamHost, port: clamPort }),
          reportFn: async (docId, payload) => {
            const rep = await fetch(`${apiUrl}${q.reportBase}/${docId}/scan-result`, {
              method: 'POST',
              headers: {
                authorization: `Bearer ${workerToken}`,
                'content-type': 'application/json',
                'x-requested-with': 'XMLHttpRequest',
              },
              body: JSON.stringify(payload),
              redirect: 'error',
            });
            if (!rep.ok) {
              throw new Error(`Failed to report ${q.kind} scan result for ${docId} (HTTP ${rep.status})`);
            }
          },
        });
        results.push({ kind: q.kind, ...outcome });
      }
    }

    return results;
  } finally {
    s3.destroy();
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runOnce()
    .then((results) => {
      process.stdout.write(JSON.stringify({ processed: results.length, results }) + '\n');
      process.exit(0);
    })
    .catch((err) => {
      process.stderr.write(`VAULT SCAN WORKER FAIL: ${err?.message || String(err)}\n`);
      process.exit(1);
    });
}
