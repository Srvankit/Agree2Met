#!/usr/bin/env node
/**
 * Post-build processor for the isolated Public Demonstration static SPA (client/dist-demo/client).
 *
 * 1. Verifies the output directory exists and contains built HTML + JS.
 * 2. Externalizes any executable inline <script> blocks into /_demo-script/<sha256>.js
 *    so Netlify Free can enforce strict `script-src 'self'` with ZERO `'unsafe-inline'`.
 * 3. Ensures `<meta name="robots" content="noindex, nofollow">` is present in every HTML shell.
 * 4. Fails if any real backend/cloud endpoint literal leaked into the demo bundle.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_CLIENT_DIR = path.resolve(__dirname, '..', 'dist-demo', 'client');
const SCRIPT_OUT_DIR = path.join(DEMO_CLIENT_DIR, '_demo-script');

const FORBIDDEN_DEMO_BACKEND_LITERALS = [
  '.supabase.co',
  '.pooler.supabase.com',
  '.upstash.io',
  'smtp-relay.brevo.com',
  '.r2.cloudflarestorage.com',
  '.onrender.com',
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
    return `<script${normalizedAttrs} src="/_demo-script/${hash}.js"></script>`;
  });

  if (!/name=["']robots["']/i.test(html)) {
    html = html.replace(
      /<head([^>]*)>/i,
      '<head$1><meta name="robots" content="noindex, nofollow">',
    );
  }

  fs.writeFileSync(htmlPath, html, 'utf8');
  return extracted;
}

if (!fs.existsSync(DEMO_CLIENT_DIR)) {
  console.error(`[prepare-demo-static] Missing demo output directory: ${DEMO_CLIENT_DIR}`);
  process.exit(1);
}

const htmlFiles = collectFiles(DEMO_CLIENT_DIR, '.html');
if (htmlFiles.length === 0) {
  console.error(`[prepare-demo-static] No HTML shell found in ${DEMO_CLIENT_DIR}`);
  process.exit(1);
}

let totalExtracted = 0;
for (const htmlFile of htmlFiles) {
  totalExtracted += externalizeHtmlInlineScripts(htmlFile);
}

const jsFiles = collectFiles(DEMO_CLIENT_DIR, '.js');
if (jsFiles.length === 0) {
  console.error(`[prepare-demo-static] No JS files found in ${DEMO_CLIENT_DIR}`);
  process.exit(1);
}

const leaks = [];
for (const jsFile of jsFiles) {
  const content = fs.readFileSync(jsFile, 'utf8');
  const rel = path.relative(DEMO_CLIENT_DIR, jsFile).replace(/\\/g, '/');
  for (const forbidden of FORBIDDEN_DEMO_BACKEND_LITERALS) {
    if (content.includes(forbidden)) {
      leaks.push(`${rel}: contains real cloud endpoint literal "${forbidden}"`);
    }
  }
}

if (leaks.length > 0) {
  console.error(`[prepare-demo-static] FAILED — leaked real backend references:\n - ${leaks.join('\n - ')}`);
  process.exit(1);
}

console.log(
  `[prepare-demo-static] OK: ${htmlFiles.length} HTML shell(s), ${totalExtracted} inline script(s) externalized, ${jsFiles.length} JS file(s) scanned, 0 real cloud endpoints.`,
);
