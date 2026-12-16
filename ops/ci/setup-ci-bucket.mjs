#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire('/app/server/package.json');
const {
  S3Client,
  HeadBucketCommand,
  CreateBucketCommand,
  PutBucketAclCommand,
  PutBucketCorsCommand,
  GetBucketCorsCommand,
} = require('@aws-sdk/client-s3');

const endpoint = `http://${process.env.STORAGE_ENDPOINT}:${process.env.STORAGE_PORT}`;
const bucket = process.env.STORAGE_BUCKET;
const clientOrigin = new URL(process.env.CLIENT_URL).origin;
const forcePathStyle = process.env.STORAGE_FORCE_PATH_STYLE !== 'false';

const s3 = new S3Client({
  endpoint,
  region: process.env.STORAGE_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.STORAGE_ACCESS_KEY,
    secretAccessKey: process.env.STORAGE_SECRET_KEY,
  },
  forcePathStyle,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

async function main() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    console.log(`[setup-ci-bucket] Bucket "${bucket}" already exists`);
  } catch (err) {
    const status = err?.$metadata?.httpStatusCode;
    if (status === 404 || err?.name === 'NotFound' || err?.Code === 'NoSuchBucket') {
      await s3.send(new CreateBucketCommand({ Bucket: bucket, ACL: 'private' }));
      console.log(`[setup-ci-bucket] Created private bucket "${bucket}"`);
    } else {
      throw err;
    }
  }

  try {
    await s3.send(new PutBucketAclCommand({ Bucket: bucket, ACL: 'private' }));
  } catch (err) {
    console.warn(`[setup-ci-bucket] PutBucketAcl note: ${err?.message || err}`);
  }

  const corsCmd = new PutBucketCorsCommand({
    Bucket: bucket,
    CORSConfiguration: {
      CORSRules: [
        {
          AllowedOrigins: [clientOrigin],
          AllowedMethods: ['GET', 'HEAD'],
          AllowedHeaders: ['*'],
          ExposeHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges'],
          MaxAgeSeconds: 300,
        },
      ],
    },
  });

  corsCmd.middlewareStack.add(
    (next) => async (args) => {
      if (args?.request?.body) {
        delete args.request.headers['x-amz-checksum-crc32'];
        delete args.request.headers['x-amz-sdk-checksum-algorithm'];
        args.request.headers['content-md5'] = createHash('md5')
          .update(args.request.body)
          .digest('base64');
      }
      return next(args);
    },
    { step: 'build', priority: 'low' },
  );

  await s3.send(corsCmd);
  const verified = await s3.send(new GetBucketCorsCommand({ Bucket: bucket }));
  console.log(
    `[setup-ci-bucket] CORS verified for ${clientOrigin}:`,
    JSON.stringify(verified.CORSRules || []),
  );
}

main().catch((err) => {
  console.error('[setup-ci-bucket] FAILED:', err);
  process.exit(1);
});
