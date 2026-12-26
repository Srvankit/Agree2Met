// @vitest-environment node
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_SSR_SCRIPTS,
  buildSsrScriptPreloadHeader,
  externalizeInlineScripts,
  isStaticAssetRequestPath,
  tryResolveStaticAsset,
} from '../../server-prod-utils.mjs';

describe('production client SSR CSP script externalization & static path resolution', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'a2m-client-prod-'));

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('externalizes inline executable scripts without unsafe-inline and preserves attributes', () => {
    const store = new Map<string, string>();
    const sampleHtml = [
      '<!doctype html><html><head>',
      '<script type="module" src="/assets/index-123.js"></script>',
      '<script>(function(){window.__scroll=true;})();</script>',
      '<script data-tsr-stream-part="">self.$R=self.$R||{};</script>',
      '<script type="application/json" id="__DATA__">{"ok":true}</script>',
      '</head><body>',
      '<script>document.currentScript.remove();/*$tsr-stream-boundary*/</script>',
      '</body></html>',
    ].join('');

    const transformed = externalizeInlineScripts(sampleHtml, store, DEFAULT_MAX_SSR_SCRIPTS);

    expect(transformed).toContain('<script type="module" src="/assets/index-123.js"></script>');
    expect(transformed).toContain('<script type="application/json" id="__DATA__">{"ok":true}</script>');

    // No executable inline scripts remain
    expect(transformed).not.toContain('window.__scroll');
    expect(transformed).not.toContain('self.$R=');
    expect(transformed).not.toContain('document.currentScript.remove()');

    // Three external script URLs emitted with SHA-256 hashes and stored in memory
    const matches = Array.from(
      transformed.matchAll(/src="\/_ssr-script\/([a-f0-9]{64})\.js"/g),
    ) as RegExpMatchArray[];
    expect(matches).toHaveLength(3);
    expect(store.size).toBe(3);

    expect(transformed).toContain('data-tsr-stream-part="" src="/_ssr-script/');
    for (const m of matches) {
      expect(store.get(m[1]!)).toBeTruthy();
    }
  });

  it('evicts oldest scripts when bounded store reaches maxEntries', () => {
    const store = new Map<string, string>();
    for (let i = 0; i < 5; i += 1) {
      externalizeInlineScripts(`<script>window.__k=${i};</script>`, store, 3);
    }
    expect(store.size).toBe(3);
  });

  it('rejects directory traversal in tryResolveStaticAsset', () => {
    const targetFile = path.join(tempRoot, 'assets', 'app.js');
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, 'console.log(1);');

    expect(tryResolveStaticAsset(tempRoot, '/assets/app.js')).not.toBeNull();
    expect(tryResolveStaticAsset(tempRoot, '/../etc/passwd')).toBeNull();
    expect(tryResolveStaticAsset(tempRoot, '/%2e%2e/package.json')).toBeNull();
    expect(tryResolveStaticAsset(tempRoot, '/assets/')).toBeNull();
  });

  it('externalizes all executable SSR inline scripts on built /, /login, and /register routes with zero external origins', async () => {
    const serverEntry = path.resolve(process.cwd(), 'dist', 'server', 'server.js');
    if (!fs.existsSync(serverEntry)) {
      return;
    }

    const { pathToFileURL } = await import('node:url');
    const mod = await import(/* @vite-ignore */ pathToFileURL(serverEntry).href);
    const ssrApp = mod.default;

    for (const pathname of ['/', '/login', '/register']) {
      const res = await ssrApp.fetch(new Request(`https://app.agree2met.localhost${pathname}`), {}, {});
      expect(res.status).toBe(200);
      const html = await res.text();
      if (pathname === '/') {
        expect(html).toContain('Clear agreements, from first draft to signature.');
      }

      const store = new Map<string, string>();
      const transformed = externalizeInlineScripts(html, store, DEFAULT_MAX_SSR_SCRIPTS);

      // Every <script> tag in transformed HTML must either carry src= or type="application/json"
      const scriptTags = Array.from(transformed.matchAll(/<script\b([^>]*)>/gi)) as RegExpMatchArray[];
      for (const match of scriptTags) {
        const attrs = match[1] ?? '';
        const hasSrc = /\bsrc\s*=/.test(attrs);
        const isJsonData = /\btype\s*=\s*["']application\/json["']/i.test(attrs);
        expect(hasSrc || isJsonData, `Unexpected inline script in ${pathname}: <script${attrs}>`).toBe(true);
        if (hasSrc) {
          expect(attrs).not.toMatch(/src\s*=\s*["']https?:\/\//i);
        }
      }

      // No external stylesheet/font/CDN links or inline event attributes
      expect(transformed).not.toMatch(/\shref\s*=\s*["']https?:\/\//i);
      expect(transformed).not.toMatch(/\sonclick\s*=|\sonload\s*=|\sonerror\s*=/i);
    }
  }, 20_000);

  it('builds deduplicated capped HTTP Link preload headers for externalized SSR scripts', () => {
    const h1 = 'a'.repeat(64);
    const h2 = 'b'.repeat(64);
    const h3 = 'c'.repeat(64);
    const html = [
      `<script src="/_ssr-script/${h1}.js"></script>`,
      `<script src="/_ssr-script/${h1}.js"></script>`,
      `<script src="/_ssr-script/${h2}.js"></script>`,
      `<script src="/_ssr-script/${h3}.js"></script>`,
    ].join('');
    const header = buildSsrScriptPreloadHeader(html, 2);
    expect(header).toBe(
      `</_ssr-script/${h1}.js>; rel=preload; as=script, </_ssr-script/${h2}.js>; rel=preload; as=script`,
    );
    expect(buildSsrScriptPreloadHeader('<html><body>no scripts</body></html>')).toBeNull();
  });

  it('identifies static asset paths so missing hashed files return 404 instead of SSR HTML', () => {
    expect(isStaticAssetRequestPath('/assets/styles-missing.css')).toBe(true);
    expect(isStaticAssetRequestPath('/assets/index-missing.js')).toBe(true);
    expect(isStaticAssetRequestPath('/_ssr-script/missing.js')).toBe(true);
    expect(isStaticAssetRequestPath('/favicon.ico')).toBe(true);
    expect(isStaticAssetRequestPath('/missing.woff2')).toBe(true);
    expect(isStaticAssetRequestPath('/')).toBe(false);
    expect(isStaticAssetRequestPath('/login')).toBe(false);
    expect(isStaticAssetRequestPath('/app')).toBe(false);
    expect(isStaticAssetRequestPath('/sign')).toBe(false);
    expect(isStaticAssetRequestPath('/sign/header.payload.sig')).toBe(false);
    expect(isStaticAssetRequestPath('/does-not-exist')).toBe(false);
  });

  it('serves matching client stylesheets with text/css, negotiates br, returns 404 for missing assets, and keeps SPA 404 for unknown routes', async () => {
    const serverProdScript = path.resolve(process.cwd(), 'server-prod.mjs');
    const serverEntry = path.resolve(process.cwd(), 'dist', 'server', 'server.js');
    if (!fs.existsSync(serverProdScript) || !fs.existsSync(serverEntry)) {
      return;
    }

    const { spawn } = await import('node:child_process');
    const http = await import('node:http');
    const port = 3400 + Math.floor(Math.random() * 500);
    const proc = spawn(process.execPath, [serverProdScript], {
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'ignore'],
    });

    const base = `http://127.0.0.1:${port}`;
    try {
      await new Promise<void>((resolve, reject) => {
        const onData = (chunk: Buffer) => {
          if (chunk.toString('utf8').includes('Agree2Met Client SSR running')) {
            proc.stdout?.off('data', onData);
            resolve();
          }
        };
        proc.stdout?.on('data', onData);
        proc.once('error', reject);
        proc.once('exit', (code) => reject(new Error(`server-prod.mjs exited early with code ${code}`)));
      });

      const seenCss = new Set<string>();
      for (const route of ['/', '/login', '/app', '/sign', '/sign/invalid-tok']) {
        const res = await fetch(`${base}${route}`);
        expect(res.status, `route ${route}`).toBe(200);
        const html = await res.text();
        const links = Array.from(
          html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/gi),
        ) as RegExpMatchArray[];
        expect(links.length, `expected stylesheet links on ${route}`).toBeGreaterThan(0);

        for (const match of links) {
          const href = match[1]!;
          expect(href.startsWith('/assets/'), `unexpected CSS href ${href} on ${route}`).toBe(true);
          seenCss.add(href);
        }
      }

      for (const href of seenCss) {
        const cssHeaders = await new Promise<Record<string, string | string[] | undefined>>((resolve, reject) => {
          const req = http.get(
            `${base}${href}`,
            { headers: { 'Accept-Encoding': 'br, gzip' } },
            (res) => {
              expect(res.statusCode, `CSS ${href}`).toBe(200);
              res.resume();
              res.on('end', () => resolve(res.headers));
            },
          );
          req.on('error', reject);
        });
        expect(String(cssHeaders['content-type'] || '')).toContain('text/css');
        expect(cssHeaders['content-encoding']).toBe('br');
        expect(cssHeaders['vary']).toBe('Accept-Encoding');
        expect(String(cssHeaders['cache-control'] || '')).toContain('immutable');
      }

      const missingAsset = await fetch(`${base}/assets/styles-nonexistent-000000.css`);
      expect(missingAsset.status).toBe(404);
      expect(missingAsset.headers.get('content-type')).toContain('text/plain');
      expect(missingAsset.headers.get('content-type')).not.toContain('text/html');

      const missingRoute = await fetch(`${base}/route-does-not-exist-rc4`);
      expect(missingRoute.headers.get('content-type')).toContain('text/html');
      const notFoundHtml = await missingRoute.text();
      expect(notFoundHtml).toContain('Page not found');
    } finally {
      proc.kill('SIGTERM');
      await new Promise((resolve) => proc.once('exit', () => resolve(undefined)));
    }
  }, 20_000);
});
