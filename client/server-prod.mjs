import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import ssrApp from './dist/server/server.js';
import {
  DEFAULT_MAX_SSR_SCRIPTS,
  MIME_TYPES,
  buildSsrScriptPreloadHeader,
  compressBuffer,
  discoverPrimaryFontPreload,
  externalizeInlineScripts,
  isCompressibleExt,
  isStaticAssetRequestPath,
  negotiateEncoding,
  tryResolveCompressedVariant,
  tryResolveStaticAsset,
} from './server-prod-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, 'dist', 'client');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const SSR_SCRIPT_ROUTE = /^\/_ssr-script\/([a-f0-9]{64})\.js$/;
const PRIMARY_FONT_PRELOAD = discoverPrimaryFontPreload(CLIENT_DIST);
const ssrScriptStore = new Map();
const ssrCompressedCache = new Map();

function getCompressedSsrScript(hash, scriptBody, encoding) {
  const rawBuf = Buffer.from(scriptBody, 'utf8');
  if (encoding !== 'br' && encoding !== 'gzip') {
    return { body: rawBuf, encoding: null };
  }
  const cacheKey = `${hash}:${encoding}`;
  const cached = ssrCompressedCache.get(cacheKey);
  if (cached) return cached;
  const result = compressBuffer(rawBuf, encoding);
  if (ssrCompressedCache.size >= DEFAULT_MAX_SSR_SCRIPTS * 2) {
    const oldest = ssrCompressedCache.keys().next().value;
    if (oldest !== undefined) ssrCompressedCache.delete(oldest);
  }
  ssrCompressedCache.set(cacheKey, result);
  return result;
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (reqUrl.pathname === '/healthz' || reqUrl.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end('{"status":"ok","service":"client"}');
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      const preferredEnc = negotiateEncoding(req.headers['accept-encoding']);
      const ssrScriptMatch = SSR_SCRIPT_ROUTE.exec(reqUrl.pathname);
      if (ssrScriptMatch) {
        const hash = ssrScriptMatch[1];
        const scriptBody = ssrScriptStore.get(hash);
        if (!scriptBody) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        const { body, encoding } = getCompressedSsrScript(hash, scriptBody, preferredEnc);
        const headers = {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Content-Length': String(body.byteLength),
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Vary': 'Accept-Encoding',
          'X-Content-Type-Options': 'nosniff',
        };
        if (encoding) headers['Content-Encoding'] = encoding;
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : body);
        return;
      }

      const staticAsset = tryResolveStaticAsset(CLIENT_DIST, reqUrl.pathname);
      if (staticAsset) {
        const ext = path.extname(staticAsset.fullPath).toLowerCase();
        const contentType = MIME_TYPES.get(ext) || 'application/octet-stream';
        const isImmutableAsset = reqUrl.pathname.startsWith('/assets/');
        const headers = {
          'Content-Type': contentType,
          'Cache-Control': isImmutableAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        };

        // Never serve sidecars directly if a client explicitly asks for .br/.gz,
        // and never compress already-compressed binary formats (woff2, png, wasm, etc.).
        let sendPath = staticAsset.fullPath;
        let sendSize = staticAsset.size;
        if (isCompressibleExt(ext) && !reqUrl.pathname.endsWith('.br') && !reqUrl.pathname.endsWith('.gz')) {
          headers['Vary'] = 'Accept-Encoding';
          const variant = tryResolveCompressedVariant(staticAsset.fullPath, staticAsset.size, preferredEnc);
          if (variant) {
            sendPath = variant.fullPath;
            sendSize = variant.size;
            headers['Content-Encoding'] = variant.encoding;
          }
        }
        headers['Content-Length'] = String(sendSize);
        res.writeHead(200, headers);
        if (req.method === 'HEAD') {
          res.end();
        } else {
          fs.createReadStream(sendPath).pipe(res);
        }
        return;
      }

      if (isStaticAssetRequestPath(reqUrl.pathname)) {
        res.writeHead(404, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(req.method === 'HEAD' ? undefined : 'Not Found');
        return;
      }
    }

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) {
        for (const item of v) headers.append(k, item);
      } else if (v !== undefined) {
        headers.set(k, v);
      }
    }

    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const webRequest = new Request(reqUrl.toString(), {
      method: req.method || 'GET',
      headers,
      ...(hasBody ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
    });

    const webResponse = await ssrApp.fetch(webRequest, {}, {});
    const resHeaders = {};
    webResponse.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') return;
      resHeaders[key.toLowerCase()] = value;
    });
    const setCookies = typeof webResponse.headers.getSetCookie === 'function'
      ? webResponse.headers.getSetCookie()
      : [];
    if (setCookies.length > 0) {
      res.setHeader('Set-Cookie', setCookies);
    }

    const contentType = (resHeaders['content-type'] || '').toLowerCase();
    if (contentType.includes('text/html') && webResponse.body) {
      const rawHtml = await webResponse.text();
      const cspSafeHtml = externalizeInlineScripts(
        rawHtml,
        ssrScriptStore,
        DEFAULT_MAX_SSR_SCRIPTS,
      );
      delete resHeaders['transfer-encoding'];
      delete resHeaders['content-encoding'];
      const htmlBuf = Buffer.from(cspSafeHtml, 'utf8');
      resHeaders['content-length'] = String(htmlBuf.byteLength);
      const scriptPreload = buildSsrScriptPreloadHeader(cspSafeHtml, 4);
      const preloads = [PRIMARY_FONT_PRELOAD, scriptPreload].filter(Boolean);
      if (preloads.length > 0) {
        const joined = preloads.join(', ');
        resHeaders['link'] = resHeaders['link']
          ? `${resHeaders['link']}, ${joined}`
          : joined;
      }
      res.writeHead(webResponse.status, resHeaders);
      res.end(req.method === 'HEAD' ? undefined : htmlBuf);
      return;
    }

    res.writeHead(webResponse.status, resHeaders);
    if (!webResponse.body || req.method === 'HEAD') {
      res.end();
      return;
    }
    Readable.fromWeb(webResponse.body).pipe(res);
  } catch (err) {
    console.error('[client-ssr] Unhandled server error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Server Error');
  }
});

server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

server.listen(PORT, HOST, () => {
  console.log(`Agree2Met Client SSR running on http://${HOST}:${PORT}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down client server gracefully...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
