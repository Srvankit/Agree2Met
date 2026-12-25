// @vitest-environment node
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_SSR_SCRIPTS,
  buildSsrScriptPreloadHeader,
  externalizeInlineScripts,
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
});
