import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_SSR_SCRIPTS,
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
});
