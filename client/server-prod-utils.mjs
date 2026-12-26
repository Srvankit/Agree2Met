import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const DEFAULT_MAX_SSR_SCRIPTS = 512;
export const MIN_COMPRESS_BYTES = 1024;
export const COMPRESSIBLE_EXTS = new Set(['.js', '.mjs', '.css', '.json', '.svg', '.txt', '.html']);

export const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.wasm', 'application/wasm'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

export const STATIC_ASSET_EXTS = new Set([
  '.css',
  '.js',
  '.mjs',
  '.woff',
  '.woff2',
  '.wasm',
  '.map',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.ico',
  '.br',
  '.gz',
]);

/**
 * Returns true for paths that unambiguously request a static asset so missing
 * hashed files return 404 instead of falling through to SSR HTML (text/html).
 */
export function isStaticAssetRequestPath(pathname) {
  if (!pathname || typeof pathname !== 'string') return false;
  if (pathname.startsWith('/assets/') || pathname.startsWith('/_ssr-script/')) {
    return true;
  }
  if (pathname.startsWith('/sign/')) {
    return false;
  }
  const ext = path.extname(pathname).toLowerCase();
  return STATIC_ASSET_EXTS.has(ext);
}

/**
 * Resolves a request pathname to an existing file strictly under rootDir.
 */
export function tryResolveStaticAsset(rootDir, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const cleanRel = decoded.replace(/^\/+/, '');
  if (!cleanRel || cleanRel.endsWith('/')) return null;
  const normalizedRoot = path.resolve(rootDir);
  const fullPath = path.resolve(normalizedRoot, cleanRel);
  if (!fullPath.startsWith(normalizedRoot + path.sep)) return null;
  try {
    const st = fs.statSync(fullPath);
    if (!st.isFile()) return null;
    return { fullPath, size: st.size };
  } catch {
    return null;
  }
}

const SCRIPT_TAG_REGEX = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

/**
 * Replaces executable inline <script> elements in SSR HTML with external
 * /_ssr-script/<sha256>.js references stored in a bounded LRU-like map so
 * strict CSP `script-src 'self'` works without 'unsafe-inline'.
 */
export function externalizeInlineScripts(
  html,
  scriptStore,
  maxEntries = DEFAULT_MAX_SSR_SCRIPTS,
) {
  return html.replace(SCRIPT_TAG_REGEX, (fullMatch, rawAttrs, body) => {
    const attrs = rawAttrs || '';
    if (/\bsrc\s*=/i.test(attrs)) {
      return fullMatch;
    }

    const typeMatch = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const scriptType = (typeMatch?.[1] || typeMatch?.[2] || typeMatch?.[3] || '').trim().toLowerCase();
    if (
      scriptType &&
      scriptType !== 'text/javascript' &&
      scriptType !== 'application/javascript' &&
      scriptType !== 'module'
    ) {
      return fullMatch;
    }

    const code = (body || '').trim();
    if (!code) {
      return fullMatch;
    }

    const hash = crypto.createHash('sha256').update(code, 'utf8').digest('hex');
    if (scriptStore.has(hash)) {
      scriptStore.delete(hash);
    } else if (scriptStore.size >= maxEntries) {
      const oldestKey = scriptStore.keys().next().value;
      if (oldestKey !== undefined) {
        scriptStore.delete(oldestKey);
      }
    }
    scriptStore.set(hash, code);

    const normalizedAttrs = attrs.trim() ? ` ${attrs.trim()}` : '';
    return `<script${normalizedAttrs} src="/_ssr-script/${hash}.js"></script>`;
  });
}

/**
 * RFC 9110 Accept-Encoding negotiation supporting br, gzip, identity, *, and q-values.
 * Returns 'br' | 'gzip' | 'identity'.
 */
export function negotiateEncoding(acceptEncodingHeader) {
  if (!acceptEncodingHeader || typeof acceptEncodingHeader !== 'string') {
    return 'identity';
  }
  const prefs = new Map();
  for (const rawPart of acceptEncodingHeader.split(',')) {
    const part = rawPart.trim();
    if (!part) continue;
    const [rawName, ...params] = part.split(';');
    const name = (rawName || '').trim().toLowerCase();
    if (!name) continue;
    let q = 1;
    for (const param of params) {
      const m = /^q\s*=\s*([0-9.]+)$/i.exec(param.trim());
      if (m) {
        const parsed = Number(m[1]);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
          q = parsed;
        }
      }
    }
    prefs.set(name, q);
  }

  const qualityFor = (enc) => {
    if (prefs.has(enc)) return prefs.get(enc);
    if (prefs.has('*')) return prefs.get('*');
    return 0;
  };

  const brQ = qualityFor('br');
  const gzipQ = qualityFor('gzip');
  const candidates = [];
  if (brQ > 0) candidates.push({ enc: 'br', q: brQ, rank: 2 });
  if (gzipQ > 0) candidates.push({ enc: 'gzip', q: gzipQ, rank: 1 });
  if (candidates.length === 0) return 'identity';
  candidates.sort((a, b) => (b.q !== a.q ? b.q - a.q : b.rank - a.rank));
  return candidates[0].enc;
}

export function isCompressibleExt(ext) {
  return COMPRESSIBLE_EXTS.has(String(ext || '').toLowerCase());
}

/**
 * Compresses a Buffer with Brotli or Gzip only when strictly smaller than raw.
 */
export function compressBuffer(rawBuf, encoding) {
  if (!Buffer.isBuffer(rawBuf) || rawBuf.byteLength < MIN_COMPRESS_BYTES) {
    return { body: rawBuf, encoding: null };
  }
  if (encoding === 'br') {
    const compressed = zlib.brotliCompressSync(rawBuf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
    });
    if (compressed.byteLength < rawBuf.byteLength) {
      return { body: compressed, encoding: 'br' };
    }
  } else if (encoding === 'gzip') {
    const compressed = zlib.gzipSync(rawBuf, { level: 6 });
    if (compressed.byteLength < rawBuf.byteLength) {
      return { body: compressed, encoding: 'gzip' };
    }
  }
  return { body: rawBuf, encoding: null };
}

/**
 * Resolves a precompressed sidecar (.br / .gz) strictly under rootDir when valid and smaller.
 */
export function tryResolveCompressedVariant(fullPath, rawSize, encoding) {
  if (encoding !== 'br' && encoding !== 'gzip') return null;
  const sidecarPath = `${fullPath}.${encoding === 'br' ? 'br' : 'gz'}`;
  try {
    const st = fs.statSync(sidecarPath);
    if (st.isFile() && st.size > 0 && st.size < rawSize) {
      return { fullPath: sidecarPath, size: st.size, encoding };
    }
  } catch {
    // Sidecar not present
  }
  return null;
}

const SSR_SCRIPT_SRC_REGEX = /src="(\/_ssr-script\/[a-f0-9]{64}\.js)"/g;

/**
 * Builds an RFC 8288 HTTP Link preload header for up to maxPreloads unique
 * CSP-externalized SSR scripts so the browser discovers them alongside HTML headers.
 */
export function buildSsrScriptPreloadHeader(html, maxPreloads = 4) {
  if (!html || typeof html !== 'string') return null;
  const seen = new Set();
  const entries = [];
  for (const match of html.matchAll(SSR_SCRIPT_SRC_REGEX)) {
    const url = match[1];
    if (!url || seen.has(url)) continue;
    seen.add(url);
    entries.push(`<${url}>; rel=preload; as=script`);
    if (entries.length >= maxPreloads) break;
  }
  return entries.length > 0 ? entries.join(', ') : null;
}

/**
 * Discovers the primary latin Inter Variable woff2 asset path from dist/client/assets
 * without hardcoding hashed filenames, for HTTP Link font preload headers.
 */
export function discoverPrimaryFontPreload(clientDistDir) {
  try {
    const assetsDir = path.join(path.resolve(clientDistDir), 'assets');
    const files = fs.readdirSync(assetsDir);
    const match = files.find((f) => /^inter-latin-wght-normal-.*\.woff2$/i.test(f));
    return match ? `</assets/${match}>; rel=preload; as=font; type=font/woff2; crossorigin` : null;
  } catch {
    return null;
  }
}
