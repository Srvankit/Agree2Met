// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import {
  compressBuffer,
  discoverPrimaryFontPreload,
  isCompressibleExt,
  negotiateEncoding,
  tryResolveCompressedVariant,
  tryResolveStaticAsset,
} from '../../server-prod-utils.mjs';

describe('production HTTP compression negotiation & safety', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'a2m-compress-'));

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('negotiates br, gzip, identity, wildcards, and q-values per RFC 9110', () => {
    expect(negotiateEncoding(undefined)).toBe('identity');
    expect(negotiateEncoding('')).toBe('identity');
    expect(negotiateEncoding('identity')).toBe('identity');
    expect(negotiateEncoding('gzip')).toBe('gzip');
    expect(negotiateEncoding('br')).toBe('br');
    expect(negotiateEncoding('gzip, deflate, br')).toBe('br');
    expect(negotiateEncoding('br;q=0.5, gzip;q=1.0')).toBe('gzip');
    expect(negotiateEncoding('br;q=0, gzip;q=0')).toBe('identity');
    expect(negotiateEncoding('br;q=0, gzip;q=0.8')).toBe('gzip');
    expect(negotiateEncoding('*')).toBe('br');
    expect(negotiateEncoding('*, br;q=0')).toBe('gzip');
  });

  it('marks only eligible text/code extensions as compressible and excludes binary assets', () => {
    for (const ext of ['.js', '.mjs', '.css', '.json', '.svg', '.txt', '.html']) {
      expect(isCompressibleExt(ext)).toBe(true);
    }
    for (const ext of ['.woff2', '.woff', '.png', '.jpg', '.jpeg', '.webp', '.ico', '.wasm']) {
      expect(isCompressibleExt(ext)).toBe(false);
    }
  });

  it('compresses buffers round-trip identically only when >= 1024 bytes and smaller', () => {
    const small = Buffer.from('console.log("tiny");', 'utf8');
    const smallRes = compressBuffer(small, 'br');
    expect(smallRes.encoding).toBeNull();
    expect(smallRes.body.equals(small)).toBe(true);

    const payload = Buffer.from('export const greeting = "agree2met-compression-check";\n'.repeat(120), 'utf8');
    const brRes = compressBuffer(payload, 'br');
    expect(brRes.encoding).toBe('br');
    expect(brRes.body.byteLength).toBeLessThan(payload.byteLength);
    expect(zlib.brotliDecompressSync(brRes.body).equals(payload)).toBe(true);

    const gzRes = compressBuffer(payload, 'gzip');
    expect(gzRes.encoding).toBe('gzip');
    expect(gzRes.body.byteLength).toBeLessThan(payload.byteLength);
    expect(zlib.gunzipSync(gzRes.body).equals(payload)).toBe(true);
  });

  it('resolves smaller .br/.gz sidecars safely and rejects traversal', () => {
    const assetDir = path.join(tempRoot, 'assets');
    fs.mkdirSync(assetDir, { recursive: true });
    const rawPath = path.join(assetDir, 'bundle.js');
    const raw = Buffer.from('window.__a2m = "hello world";\n'.repeat(100), 'utf8');
    fs.writeFileSync(rawPath, raw);
    fs.writeFileSync(`${rawPath}.br`, zlib.brotliCompressSync(raw));
    fs.writeFileSync(`${rawPath}.gz`, zlib.gzipSync(raw));

    const resolved = tryResolveStaticAsset(tempRoot, '/assets/bundle.js');
    expect(resolved).not.toBeNull();
    const brVariant = tryResolveCompressedVariant(resolved!.fullPath, resolved!.size, 'br');
    expect(brVariant?.encoding).toBe('br');
    expect(brVariant!.size).toBeLessThan(raw.byteLength);
    expect(zlib.brotliDecompressSync(fs.readFileSync(brVariant!.fullPath)).equals(raw)).toBe(true);

    const gzVariant = tryResolveCompressedVariant(resolved!.fullPath, resolved!.size, 'gzip');
    expect(gzVariant?.encoding).toBe('gzip');
    expect(gzVariant!.size).toBeLessThan(raw.byteLength);
    expect(zlib.gunzipSync(fs.readFileSync(gzVariant!.fullPath)).equals(raw)).toBe(true);

    expect(tryResolveCompressedVariant(resolved!.fullPath, resolved!.size, 'identity')).toBeNull();
    expect(tryResolveStaticAsset(tempRoot, '/../bundle.js')).toBeNull();
  });

  it('discovers primary latin Inter Variable font preload dynamically without hardcoded hashes', () => {
    const assetDir = path.join(tempRoot, 'assets');
    fs.mkdirSync(assetDir, { recursive: true });
    fs.writeFileSync(path.join(assetDir, 'inter-latin-wght-normal-AbCd1234.woff2'), Buffer.from('font'));
    const header = discoverPrimaryFontPreload(tempRoot);
    expect(header).toBe('</assets/inter-latin-wght-normal-AbCd1234.woff2>; rel=preload; as=font; type=font/woff2; crossorigin');
  });
});
