#!/usr/bin/env node
/**
 * Verifies a built Agree2Met client bundle (client/dist) has:
 *  - ZERO active demo-mode configuration (VITE_APP_MODE=demo)
 *  - ZERO mock-store storage keys or seed fixture data (agree2met-demo-v4, agree2met_mock_db, Studio Collective, etc.)
 *  - ZERO leftover legacy VITE_USE_MOCK references
 *  - Explicit baked-in VITE_APP_MODE:"real"
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const FORBIDDEN_BUNDLE_LITERALS = [
  'agree2met-demo-v4',
  'agree2met-demo-v1',
  'agree2met-demo-v2',
  'agree2met-demo-v3',
  'agree2met-public-demo-v4',
  'agree2met-public-demo',
  'Public Demonstration Mode',
  'agree2met_mock_db',
  'Studio Collective',
  'Northstar Labs',
  'VITE_USE_MOCK',
];

const DEMO_MODE_ASSIGNMENT_RE = /(?:VITE_APP_MODE|appMode)["`:=\s]+["`]demo["`]/;
const REAL_MODE_DEFINE_RE = /["`]?VITE_APP_MODE["`]?\s*:\s*["`]real["`]/;

function collectJsFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      results.push(full);
    }
  }
  return results;
}

export function scanProdBundleDirectory(distDir) {
  if (!fs.existsSync(distDir)) {
    throw new Error(`Client production bundle directory does not exist: ${distDir}`);
  }

  const jsFiles = collectJsFiles(distDir);
  if (jsFiles.length === 0) {
    throw new Error(`No .js bundle files found inside ${distDir}`);
  }

  const violations = [];
  let sawBakedRealMode = false;

  for (const filePath of jsFiles) {
    const content = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(distDir, filePath).replace(/\\/g, '/');

    for (const literal of FORBIDDEN_BUNDLE_LITERALS) {
      if (content.includes(literal)) {
        violations.push(`${rel}: contains forbidden mock/demo literal "${literal}"`);
      }
    }

    if (DEMO_MODE_ASSIGNMENT_RE.test(content)) {
      violations.push(`${rel}: contains active demo mode assignment (VITE_APP_MODE=demo)`);
    }

    if (REAL_MODE_DEFINE_RE.test(content)) {
      sawBakedRealMode = true;
    }
  }

  if (!sawBakedRealMode) {
    violations.push('Bundle does not contain static VITE_APP_MODE="real" definition.');
  }

  if (violations.length > 0) {
    throw new Error(
      `Client production bundle verification FAILED (${violations.length} violation(s)):\n - ${violations.join('\n - ')}`,
    );
  }

  return {
    distDir,
    scannedFiles: jsFiles.length,
    sawBakedRealMode,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCli) {
  const targetDir = path.resolve(process.argv[2] || 'client/dist');
  const summary = scanProdBundleDirectory(targetDir);
  console.log(
    `OK: client production bundle verified (${summary.scannedFiles} JS files in ${summary.distDir}, VITE_APP_MODE=real baked in, 0 demo/mock-store keys).`,
  );
}
