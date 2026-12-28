import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
  PutBucketAclCommand,
  PutBucketCorsCommand,
  GetBucketAclCommand,
  GetBucketCorsCommand,
  GetPublicAccessBlockCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHash } from 'crypto';
import { env } from '../config/env.js';
import { logger, sanitizeErrorForLog } from '../utils/logger.js';
import { Readable } from 'stream';

export function buildS3EndpointUrl(endpoint: string, useSsl: boolean, port: number): string {
  const trimmed = (endpoint || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const protocol = useSsl ? 'https' : 'http';
  const isDefaultPort = (useSsl && port === 443) || (!useSsl && port === 80) || !port;
  return isDefaultPort ? `${protocol}://${trimmed}` : `${protocol}://${trimmed}:${port}`;
}

export function resolveStorageForcePathStyle(forcePathStyle: boolean): boolean {
  return forcePathStyle;
}

export function shouldSendCannedPrivateAcl(region: string, sendAclFlag?: string): boolean {
  if (sendAclFlag === 'false') return false;
  if (sendAclFlag === 'true') return true;
  // Cloudflare R2 uses region "auto" and bucket-level private access without S3 ACL headers
  return region.trim().toLowerCase() !== 'auto';
}

export class StorageService {
  private client: S3Client;
  private presignClient: S3Client;
  private bucket: string;
  private bucketChecked: boolean = false;
  private sendPrivateAcl: boolean;

  constructor() {
    this.bucket = env.STORAGE_BUCKET;
    const endpoint = buildS3EndpointUrl(env.STORAGE_ENDPOINT, env.STORAGE_USE_SSL, env.STORAGE_PORT);
    const forcePathStyle = resolveStorageForcePathStyle(env.STORAGE_FORCE_PATH_STYLE);
    this.sendPrivateAcl = shouldSendCannedPrivateAcl(env.STORAGE_REGION, env.STORAGE_SEND_ACL);

    this.client = new S3Client({
      endpoint,
      region: env.STORAGE_REGION,
      credentials: {
        accessKeyId: env.STORAGE_ACCESS_KEY,
        secretAccessKey: env.STORAGE_SECRET_KEY,
      },
      forcePathStyle,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });

    if (env.STORAGE_PUBLIC_ENDPOINT?.trim()) {
      const publicEndpoint = buildS3EndpointUrl(env.STORAGE_PUBLIC_ENDPOINT, env.STORAGE_USE_SSL, env.STORAGE_PORT);
      this.presignClient = new S3Client({
        endpoint: publicEndpoint,
        region: env.STORAGE_REGION,
        credentials: {
          accessKeyId: env.STORAGE_ACCESS_KEY,
          secretAccessKey: env.STORAGE_SECRET_KEY,
        },
        forcePathStyle,
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      });
    } else {
      this.presignClient = this.client;
    }
  }

  public async ensureBucket(): Promise<void> {
    if (this.bucketChecked) return;
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      await this.ensureCorsBestEffort();
      this.bucketChecked = true;
    } catch (err: any) {
      if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
        logger.info(`Bucket '${this.bucket}' not found. Creating private bucket...`);
        try {
          await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
          if (this.sendPrivateAcl) {
            try {
              await this.client.send(
                new PutBucketAclCommand({ Bucket: this.bucket, ACL: 'private' }),
              );
            } catch {
              // Ignore if ACL command is unsupported on provider (e.g., Cloudflare R2 / mock server)
            }
          }
          await this.ensureCorsBestEffort();
          this.bucketChecked = true;
          logger.info(`Private bucket '${this.bucket}' created successfully.`);
        } catch (createErr) {
          logger.error({ err: sanitizeErrorForLog(createErr) }, `Failed to create bucket '${this.bucket}'`);
          throw createErr;
        }
      } else {
        logger.error({ err: sanitizeErrorForLog(err) }, `Error checking bucket '${this.bucket}'`);
      }
    }
  }

  /**
   * Verifies that the configured object storage bucket exists, is not publicly
   * exposed via ACL or PublicAccessBlock overrides, and has non-wildcard CORS
   * matching clientOrigin.
   */
  public async verifyProductionBucketSecurity(clientOrigin: string): Promise<{
    aclStatus: string;
    corsMatched: boolean;
  }> {
    const normalizedClientOrigin = clientOrigin.trim().replace(/\/+$/, '');
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));

    let aclStatus = 'private-verified';
    try {
      const acl = await this.client.send(new GetBucketAclCommand({ Bucket: this.bucket }));
      const publicGrant = (acl.Grants ?? []).find((grant) => {
        const uri = grant.Grantee?.URI ?? '';
        return uri.includes('AllUsers') || uri.includes('AuthenticatedUsers');
      });
      if (publicGrant) {
        throw new Error(
          `Bucket "${this.bucket}" has non-private ACL grant (${publicGrant.Grantee?.URI ?? 'unknown'})`,
        );
      }
    } catch (err: any) {
      const code = err?.name || err?.Code || '';
      const status = err?.$metadata?.httpStatusCode;
      if (
        code === 'NotImplemented' ||
        code === 'AccessControlListNotSupported' ||
        status === 501
      ) {
        aclStatus = 'acl-unsupported-provider';
      } else {
        throw err;
      }
    }

    try {
      const pab = await this.client.send(
        new GetPublicAccessBlockCommand({ Bucket: this.bucket }),
      );
      const cfg = pab.PublicAccessBlockConfiguration;
      if (
        cfg &&
        (cfg.BlockPublicAcls === false ||
          cfg.BlockPublicPolicy === false ||
          cfg.IgnorePublicAcls === false ||
          cfg.RestrictPublicBuckets === false)
      ) {
        throw new Error(`Bucket "${this.bucket}" PublicAccessBlock has public access enabled`);
      }
    } catch (err: any) {
      const code = err?.name || err?.Code || '';
      const status = err?.$metadata?.httpStatusCode;
      if (
        code !== 'NoSuchPublicAccessBlockConfiguration' &&
        code !== 'NotImplemented' &&
        status !== 404 &&
        status !== 501
      ) {
        throw err;
      }
    }

    const cors = await this.client.send(new GetBucketCorsCommand({ Bucket: this.bucket }));
    const rules = cors.CORSRules ?? [];
    if (rules.length === 0) {
      throw new Error(`Bucket "${this.bucket}" has no CORS rules configured`);
    }

    const hasWildcard = rules.some((rule) =>
      (rule.AllowedOrigins ?? []).some((origin) => origin.trim() === '*'),
    );
    if (hasWildcard) {
      throw new Error(`Bucket "${this.bucket}" CORS configuration must not allow wildcard "*" in production`);
    }

    const corsMatched = rules.some((rule) =>
      (rule.AllowedOrigins ?? []).some(
        (origin) => origin.trim().replace(/\/+$/, '') === normalizedClientOrigin,
      ),
    );
    if (!corsMatched) {
      throw new Error(
        `Bucket "${this.bucket}" CORS AllowedOrigins does not include ${normalizedClientOrigin}`,
      );
    }

    return { aclStatus, corsMatched: true };
  }

  private async ensureCorsBestEffort(): Promise<void> {
    try {
      const originCandidates =
        env.NODE_ENV === 'production'
          ? [env.CLIENT_URL]
          : [env.CLIENT_URL, 'http://localhost:5173', 'http://127.0.0.1:5173'];
      const origins = Array.from(
        new Set(originCandidates.filter(Boolean).map((o) => String(o).trim().replace(/\/+$/, ''))),
      );
      const corsCmd = new PutBucketCorsCommand({
        Bucket: this.bucket,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: origins,
              AllowedMethods: ['GET', 'HEAD'],
              AllowedHeaders: ['*'],
              ExposeHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges'],
              MaxAgeSeconds: 300,
            },
          ],
        },
      });
      // Zenko CloudServer requires Content-MD5 and rejects flexible CRC32 trailers on PutBucketCors
      corsCmd.middlewareStack.add(
        (next) => async (args: any) => {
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
      await this.client.send(corsCmd);
    } catch (corsErr) {
      logger.debug({ err: sanitizeErrorForLog(corsErr) }, 'Best-effort S3 bucket CORS configuration skipped');
    }
  }

  public async putObject(
    key: string,
    data: Buffer | Uint8Array | string,
    contentType: string = 'application/octet-stream',
  ): Promise<void> {
    await this.ensureBucket();
    const body = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ...(this.sendPrivateAcl ? { ACL: 'private' } : {}),
    });
    await this.client.send(command);
  }

  public async putStream(
    key: string,
    stream: Readable,
    contentLength: number,
    contentType: string = 'application/octet-stream',
    abortSignal?: AbortSignal,
  ): Promise<void> {
    await this.ensureBucket();
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: stream,
      ContentLength: contentLength,
      ContentType: contentType,
      ...(this.sendPrivateAcl ? { ACL: 'private' } : {}),
    });
    await this.client.send(command, abortSignal ? { abortSignal } : undefined);
  }

  public async getObjectStream(key: string): Promise<Readable> {
    await this.ensureBucket();
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    const response = await this.client.send(command);
    if (!response.Body) {
      throw new Error(`Empty body returned for object key: ${key}`);
    }
    return response.Body as Readable;
  }

  public async getObject(key: string): Promise<Buffer> {
    const stream = await this.getObjectStream(key);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks);
  }

  public async deleteObject(key: string): Promise<void> {
    await this.ensureBucket();
    const command = new DeleteObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    await this.client.send(command);
  }

  public async getPresignedUrl(
    key: string,
    expiresInSeconds: number = 300,
    options?: {
      responseContentType?: string;
      responseContentDisposition?: string;
    },
  ): Promise<string> {
    await this.ensureBucket();
    const ttl = Math.min(Math.max(Math.floor(expiresInSeconds), 1), 300);
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ...(options?.responseContentType ? { ResponseContentType: options.responseContentType } : {}),
      ...(options?.responseContentDisposition
        ? { ResponseContentDisposition: options.responseContentDisposition }
        : {}),
    });
    return getSignedUrl(this.presignClient, command, { expiresIn: ttl });
  }

  public async getPresignedUploadUrl(
    key: string,
    expiresInSeconds: number = 300,
    contentType: string = 'application/octet-stream',
  ): Promise<string> {
    await this.ensureBucket();
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ...(this.sendPrivateAcl ? { ACL: 'private' } : {}),
    });
    return getSignedUrl(this.presignClient, command, { expiresIn: expiresInSeconds });
  }

  public async checkStorageHealth(): Promise<boolean> {
    try {
      await this.ensureBucket();
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return true;
    } catch (error) {
      logger.error({ err: sanitizeErrorForLog(error) }, 'Storage health check failed');
      return false;
    }
  }
}

export const storageService = new StorageService();
