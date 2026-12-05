import { describe, it, expect } from 'vitest';
import { S3Client, GetBucketCorsCommand } from '@aws-sdk/client-s3';
import { StorageService, storageService } from '../../src/services/storage.service.js';
import { env } from '../../src/config/env.js';

describe('StorageService Integration (S3 / MinIO)', () => {
  const testKey = `test-phase1-${Date.now()}.txt`;
  const testContent = 'Phase 1 S3 storage verification payload';

  it('verifies storage health and bucket existence', async () => {
    const isHealthy = await storageService.checkStorageHealth();
    expect(isHealthy).toBe(true);
  });

  it('uploads, retrieves, presigns, and deletes an object in the private bucket', async () => {
    // 1. Put object
    await storageService.putObject(testKey, testContent, 'text/plain');

    // 2. Get object and verify content
    const retrievedBuffer = await storageService.getObject(testKey);
    expect(retrievedBuffer.toString('utf-8')).toBe(testContent);

    // 3. Generate presigned download URL
    const presignedUrl = await storageService.getPresignedUrl(testKey, 300);
    expect(presignedUrl).toContain(`http://localhost:9000/${env.STORAGE_BUCKET}/` + testKey);
    expect(presignedUrl).toContain('X-Amz-Signature');

    // 4. Delete object
    await storageService.deleteObject(testKey);

    // 5. Verify deletion
    await expect(storageService.getObject(testKey)).rejects.toThrow();
  });

  it('configures bucket CORS on ensureBucket so browser pdfjs-dist fetches from CLIENT_URL succeed', async () => {
    const freshStorage = new StorageService();
    await freshStorage.ensureBucket();

    const protocol = env.STORAGE_USE_SSL ? 'https' : 'http';
    const endpoint = `${protocol}://${env.STORAGE_ENDPOINT}:${env.STORAGE_PORT}`;
    const s3 = new S3Client({
      endpoint,
      region: env.STORAGE_REGION,
      credentials: { accessKeyId: env.STORAGE_ACCESS_KEY, secretAccessKey: env.STORAGE_SECRET_KEY },
      forcePathStyle: true,
    });
    const cors = await s3.send(new GetBucketCorsCommand({ Bucket: env.STORAGE_BUCKET }));
    const origins = (cors.CORSRules || []).flatMap((r) => r.AllowedOrigins || []);
    expect(origins).toContain(env.CLIENT_URL);
    expect((cors.CORSRules || []).flatMap((r) => r.AllowedMethods || [])).toEqual(
      expect.arrayContaining(['GET', 'HEAD']),
    );
  });
});
