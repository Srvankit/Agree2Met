#!/usr/bin/env node
/**
 * Post-build processor for the Full-App Public Beta v2.0 real-mode static SPA
 * (client/dist-beta-v2/client).
 *
 * 1. Externalizes executable inline <script> blocks into /_beta-script/<sha256>.js
 *    so server/src/beta-app.ts keeps strict `script-src 'self'` with ZERO `'unsafe-inline'`.
 * 2. Fails if any demo-mode or hardcoded mock-session key leaked into the real bundle.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_CLIENT_DIR = path.resolve(__dirname, '..', 'dist-beta-v2', 'client');
const SCRIPT_OUT_DIR = path.join(DIST_CLIENT_DIR, '_beta-script');

const FORBIDDEN_LITERALS = [
  'Public Demonstration Mode',
  'http://localhost:5000/api/v1',
];

const SCRIPT_TAG_REGEX = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

function collectFiles(dir, ext) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectFiles(full, ext));
    else if (entry.isFile() && entry.name.endsWith(ext)) results.push(full);
  }
  return results;
}

function externalizeHtmlInlineScripts(htmlPath) {
  let html = fs.readFileSync(htmlPath, 'utf8');
  let extracted = 0;

  html = html.replace(SCRIPT_TAG_REGEX, (fullMatch, rawAttrs, body) => {
    const attrs = rawAttrs || '';
    if (/\bsrc\s*=/i.test(attrs)) return fullMatch;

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
    if (!code) return fullMatch;

    const hash = crypto.createHash('sha256').update(code, 'utf8').digest('hex');
    fs.mkdirSync(SCRIPT_OUT_DIR, { recursive: true });
    const outFile = path.join(SCRIPT_OUT_DIR, `${hash}.js`);
    if (!fs.existsSync(outFile)) {
      fs.writeFileSync(outFile, code, 'utf8');
    }
    extracted += 1;
    const normalizedAttrs = attrs.trim() ? ` ${attrs.trim()}` : '';
    return `<script${normalizedAttrs} src="/_beta-script/${hash}.js"></script>`;
  });

  fs.writeFileSync(htmlPath, html, 'utf8');
  return extracted;
}

if (!fs.existsSync(DIST_CLIENT_DIR)) {
  console.error(`[prepare-beta-v2-static] Missing output directory: ${DIST_CLIENT_DIR}`);
  process.exit(1);
}

const htmlFiles = collectFiles(DIST_CLIENT_DIR, '.html');
if (htmlFiles.length === 0) {
  console.error(`[prepare-beta-v2-static] No HTML shell found in ${DIST_CLIENT_DIR}`);
  process.exit(1);
}

let totalExtracted = 0;
for (const htmlFile of htmlFiles) {
  totalExtracted += externalizeHtmlInlineScripts(htmlFile);
}

const jsFiles = collectFiles(DIST_CLIENT_DIR, '.js');
if (jsFiles.length === 0) {
  console.error(`[prepare-beta-v2-static] No JS files found in ${DIST_CLIENT_DIR}`);
  process.exit(1);
}

const leaks = [];
for (const jsFile of jsFiles) {
  const content = fs.readFileSync(jsFile, 'utf8');
  const rel = path.relative(DIST_CLIENT_DIR, jsFile).replace(/\\/g, '/');
  for (const forbidden of FORBIDDEN_LITERALS) {
    if (content.includes(forbidden)) {
      leaks.push(`${rel}: contains forbidden literal "${forbidden}"`);
    }
  }
}

if (leaks.length > 0) {
  console.error(`[prepare-beta-v2-static] FAILED:\n - ${leaks.join('\n - ')}`);
  process.exit(1);
}

console.log(
  `[prepare-beta-v2-static] OK: ${htmlFiles.length} HTML shell(s), ${totalExtracted} inline script(s) externalized, ${jsFiles.length} JS file(s) scanned, 0 leaks.`,
);
