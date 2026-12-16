import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_MAX_SSR_SCRIPTS = 512;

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
