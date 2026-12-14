import { describe, it, expect } from 'vitest';
import {
  buildS3EndpointUrl,
  shouldSendCannedPrivateAcl,
} from '../../src/services/storage.service.js';

describe('S3 / Cloudflare R2 Storage Configuration Helpers (12A.3)', () => {
  it('normalizes HTTPS R2 endpoints without appending :443 and preserves custom ports', () => {
    expect(buildS3EndpointUrl('abc123.r2.cloudflarestorage.com', true, 443)).toBe(
      'https://abc123.r2.cloudflarestorage.com',
    );
    expect(buildS3EndpointUrl('https://abc123.r2.cloudflarestorage.com/', true, 443)).toBe(
      'https://abc123.r2.cloudflarestorage.com',
    );
    expect(buildS3EndpointUrl('storage', false, 8000)).toBe('http://storage:8000');
    expect(buildS3EndpointUrl('localhost', false, 9000)).toBe('http://localhost:9000');
  });

  it('disables canned private ACL headers automatically for Cloudflare R2 region=auto while keeping private ACL for S3', () => {
    expect(shouldSendCannedPrivateAcl('auto')).toBe(false);
    expect(shouldSendCannedPrivateAcl('AUTO')).toBe(false);
    expect(shouldSendCannedPrivateAcl('us-east-1')).toBe(true);
    expect(shouldSendCannedPrivateAcl('us-east-1', 'false')).toBe(false);
    expect(shouldSendCannedPrivateAcl('auto', 'true')).toBe(true);
  });
});
