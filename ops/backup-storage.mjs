#!/usr/bin/env node
/**
 * Agree2Met backup/restore S3 storage helper (12D).
 * Modes:
 *   --mode manifest --out <dir> [--mirror]   Exports storage-manifest.json (and downloads objects when --mirror)
 *   --mode restore  --from <dir>             Restores objects from <dir>/objects and validates manifest SHA-256
 *   --mode clear                             Deletes all objects in PRIMARY_STORAGE_BUCKET (used in CI wipe test)
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function loadAwsSdk() {
  const candidates = [
    path.join(repoRoot, 'server', 'package.json'),
    path.join(process.cwd(), 'package.json'),
    '/app/package.json',
  ];
  for (const pkgPath of candidates) {
    try {
      const req = createRequire(pkgPath);
      return req('@aws-sdk/client-s3');
    } catch {
      // try next candidate
    }
  }
  throw new Error('Could not resolve @aws-sdk/client-s3 from server/node_modules or /app/node_modules');
}

const {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  DeleteObjectCommand,
} = loadAwsSdk();

function parseArgs(argv) {
  const opts = { mode: '', out: '', from: '', mirror: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--mode') opts.mode = argv[++i] || '';
    else if (arg === '--out') opts.out = argv[++i] || '';
    else if (arg === '--from') opts.from = argv[++i] || '';
    else if (arg === '--mirror') opts.mirror = true;
  }
  return opts;
}

function buildS3Client() {
  const endpointRaw = (process.env.PRIMARY_STORAGE_ENDPOINT || process.env.STORAGE_ENDPOINT || 'localhost').trim();
  const port = (process.env.PRIMARY_STORAGE_PORT || process.env.STORAGE_PORT || '').trim();
  const useSsl = (process.env.PRIMARY_STORAGE_USE_SSL || process.env.STORAGE_USE_SSL || 'false') === 'true';
  const region = (process.env.PRIMARY_STORAGE_REGION || process.env.STORAGE_REGION || 'us-east-1').trim();
  const accessKeyId = process.env.PRIMARY_STORAGE_ACCESS_KEY || process.env.STORAGE_ACCESS_KEY || '';
  const secretAccessKey = process.env.PRIMARY_STORAGE_SECRET_KEY || process.env.STORAGE_SECRET_KEY || '';
  const bucket = process.env.PRIMARY_STORAGE_BUCKET || process.env.STORAGE_BUCKET || '';

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('PRIMARY_STORAGE_BUCKET/ACCESS_KEY/SECRET_KEY (or STORAGE_*) env vars are required.');
  }

  let endpoint = endpointRaw;
  if (!/^https?:\/\//i.test(endpoint)) {
    const protocol = useSsl ? 'https' : 'http';
    endpoint = port ? `${protocol}://${endpoint}:${port}` : `${protocol}://${endpoint}`;
  }

  const forcePathStyle = (process.env.PRIMARY_STORAGE_FORCE_PATH_STYLE || process.env.STORAGE_FORCE_PATH_STYLE || 'true') === 'true';

  const client = new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  return { client, bucket };
}

async function listAll(client, bucket) {
  const items = [];
  let token;
  do {
    const res = await client.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }));
    for (const obj of res.Contents || []) {
      if (obj.Key) {
        items.push({
          key: obj.Key,
          size: obj.Size ?? 0,
          etag: (obj.ETag || '').replace(/"/g, ''),
          lastModified: obj.LastModified ? obj.LastModified.toISOString() : null,
        });
      }
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return items;
}

async function streamToBuffer(body) {
  const chunks = [];
  for await (const chunk of body) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function runManifest(opts) {
  if (!opts.out) throw new Error('--out directory is required for manifest mode');
  const { client, bucket } = buildS3Client();
  const listed = await listAll(client, bucket);
  await fs.mkdir(opts.out, { recursive: true });
  const objectsDir = path.join(opts.out, 'objects');
  if (opts.mirror) {
    await fs.mkdir(objectsDir, { recursive: true });
  }

  const manifestEntries = [];
  for (const item of listed) {
    const entry = {
      key: item.key,
      size: item.size,
      etag: item.etag,
      lastModified: item.lastModified,
      sha256: null,
      contentType: null,
    };

    if (opts.mirror) {
      const obj = await client.send(new GetObjectCommand({ Bucket: bucket, Key: item.key }));
      const buf = await streamToBuffer(obj.Body);
      entry.sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      entry.contentType = obj.ContentType || 'application/octet-stream';
      const rel = item.key.replace(/^\/+/, '');
      const destFile = path.resolve(objectsDir, rel);
      if (!destFile.startsWith(objectsDir + path.sep)) {
        throw new Error(`Unsafe object key detected: ${item.key}`);
      }
      await fs.mkdir(path.dirname(destFile), { recursive: true });
      await fs.writeFile(destFile, buf);
    }
    manifestEntries.push(entry);
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    bucket,
    mirroredObjects: opts.mirror,
    objectCount: manifestEntries.length,
    totalBytes: manifestEntries.reduce((acc, e) => acc + e.size, 0),
    objects: manifestEntries,
  };
  await fs.writeFile(path.join(opts.out, 'storage-manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify({ ok: true, mode: 'manifest', bucket, objectCount: manifest.objectCount, mirrored: opts.mirror }));
}

async function runRestore(opts) {
  if (!opts.from) throw new Error('--from directory is required for restore mode');
  const { client, bucket } = buildS3Client();

  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
  }

  const manifestRaw = await fs.readFile(path.join(opts.from, 'storage-manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  const objectsDir = path.join(opts.from, 'objects');
  let restored = 0;

  if (manifest.mirroredObjects) {
    for (const entry of manifest.objects || []) {
      const rel = String(entry.key || '').replace(/^\/+/, '');
      const srcFile = path.resolve(objectsDir, rel);
      if (!srcFile.startsWith(objectsDir + path.sep)) {
        throw new Error(`Unsafe manifest key: ${entry.key}`);
      }
      const buf = await fs.readFile(srcFile);
      const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
      if (entry.sha256 && actualSha !== entry.sha256) {
        throw new Error(`Restored object SHA-256 mismatch for ${entry.key}: expected ${entry.sha256}, got ${actualSha}`);
      }
      const sendAcl = (process.env.PRIMARY_STORAGE_SEND_ACL ?? process.env.STORAGE_SEND_ACL ?? 'true') !== 'false';
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: entry.key,
          Body: buf,
          ContentType: entry.contentType || 'application/octet-stream',
          ...(sendAcl ? { ACL: 'private' } : {}),
        }),
      );
      restored += 1;
    }
  }

  console.log(JSON.stringify({ ok: true, mode: 'restore', bucket, manifestObjects: manifest.objectCount, restoredObjects: restored }));
}

async function runClear() {
  const { client, bucket } = buildS3Client();
  const listed = await listAll(client, bucket);
  for (const item of listed) {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: item.key }));
  }
  console.log(JSON.stringify({ ok: true, mode: 'clear', bucket, deletedObjects: listed.length }));
}

const opts = parseArgs(process.argv.slice(2));
if (opts.mode === 'manifest') await runManifest(opts);
else if (opts.mode === 'restore') await runRestore(opts);
else if (opts.mode === 'clear') await runClear();
else {
  console.error('Usage: ops/backup-storage.mjs --mode manifest|restore|clear [--out dir] [--from dir] [--mirror]');
  process.exit(2);
}
