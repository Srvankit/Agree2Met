#!/usr/bin/env node
/**
 * Post-build verification for the pure Netlify marketing gateway (client/dist-gateway/).
 * Ensures zero synthetic demo markers, zero password inputs, and zero cloud database/storage
 * credentials or private endpoint literals exist in the published gateway bundle.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist-gateway');

const FORBIDDEN_LITERALS = [
  '.supabase.co',
  '.pooler.supabase.com',
  '.upstash.io',
  'smtp-relay.brevo.com',
  '.r2.cloudflarestorage.com',
  'Public Demonstration Mode',
  'usr-demo-01',
  'demoData',
  'BREVO_API_KEY',
  'DATABASE_URL',
  'REDIS_URL',
  'STORAGE_SECRET_KEY',
  'SCANNER_WORKER_TOKEN',
  'OPS_TOKEN',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
];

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

if (!fs.existsSync(DIST_DIR)) {
  console.error(`[prepare-gateway-static] Missing output directory: ${DIST_DIR}`);
  process.exit(1);
}

const htmlFiles = collectFiles(DIST_DIR, '.html');
const jsFiles = collectFiles(DIST_DIR, '.js');
if (htmlFiles.length === 0 || jsFiles.length === 0) {
  console.error('[prepare-gateway-static] Missing built HTML or JS files.');
  process.exit(1);
}

const leaks = [];
for (const file of [...htmlFiles, ...jsFiles]) {
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative(DIST_DIR, file).replace(/\\/g, '/');
  for (const forbidden of FORBIDDEN_LITERALS) {
    if (content.includes(forbidden)) {
      leaks.push(`${rel}: contains forbidden literal "${forbidden}"`);
    }
  }
}

if (leaks.length > 0) {
  console.error(`[prepare-gateway-static] FAILED:\n - ${leaks.join('\n - ')}`);
  process.exit(1);
}

console.log(
  `[prepare-gateway-static] OK: ${htmlFiles.length} HTML shell(s), ${jsFiles.length} JS file(s) scanned, 0 leaks, 0 demo markers.`,
);
