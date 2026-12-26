#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RUNTIME_PACKAGE_FIELDS,
  sanitizePackageJsonFile,
  sanitizePackageJsonObject,
} from '../sanitize-runtime-package-json.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FORBIDDEN_RE =
  /inspect-signing-state|set-ai-enabled|reset-notification-prefs|trigger-due-reminder|expire-agreement|tamper-agreement|setClock|resetClock|e2e-test-helper|prepare-test-env|setCustomScannerForTests|setProviderForTests|dev\/test-email|host\.docker\.internal/;

// 1. Unit check: strips scripts, devDependencies, overrides while preserving runtime fields
const sample = {
  name: 'sample-pkg',
  version: '1.2.3',
  private: true,
  type: 'module',
  main: 'dist/server.js',
  exports: { '.': './dist/index.js' },
  engines: { node: '>=24.0.0' },
  scripts: {
    'test:prepare': 'tsx scripts/prepare-test-env.ts',
    test: 'vitest run',
  },
  dependencies: { '@prisma/client': '^5.22.0' },
  devDependencies: { vitest: '^2.1.8' },
  overrides: { tinypool: '^2.2.0' },
};

const cleaned = sanitizePackageJsonObject(sample);
assert.equal(cleaned.name, 'sample-pkg');
assert.equal(cleaned.version, '1.2.3');
assert.equal(cleaned.type, 'module');
assert.equal(cleaned.main, 'dist/server.js');
assert.deepEqual(cleaned.exports, { '.': './dist/index.js' });
assert.deepEqual(cleaned.engines, { node: '>=24.0.0' });
assert.deepEqual(cleaned.dependencies, { '@prisma/client': '^5.22.0' });
assert.equal('scripts' in cleaned, false);
assert.equal('devDependencies' in cleaned, false);
assert.equal('overrides' in cleaned, false);

for (const key of Object.keys(cleaned)) {
  assert.ok(RUNTIME_PACKAGE_FIELDS.includes(key), `Unexpected field retained: ${key}`);
}

// 2. Verify real server/package.json and client/package.json produce clean runtime files
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'a2m-pkg-sanitize-'));
try {
  const serverOut = path.join(tmpDir, 'server.package.json');
  const serverPkg = sanitizePackageJsonFile(path.join(repoRoot, 'server', 'package.json'), serverOut);
  assert.equal(serverPkg.name, 'agree2met-server');
  assert.equal(serverPkg.main, 'dist/server.js');
  assert.ok(serverPkg.engines?.node);
  assert.ok(serverPkg.dependencies?.['@prisma/client']);
  assert.equal('scripts' in serverPkg, false);
  assert.equal('devDependencies' in serverPkg, false);
  assert.equal(FORBIDDEN_RE.test(fs.readFileSync(serverOut, 'utf8')), false);

  const clientOut = path.join(tmpDir, 'client.package.json');
  const clientPkg = sanitizePackageJsonFile(path.join(repoRoot, 'client', 'package.json'), clientOut);
  assert.equal(clientPkg.name, 'agree2met-client');
  assert.equal(clientPkg.type, 'module');
  assert.ok(clientPkg.engines?.node);
  assert.ok(clientPkg.dependencies?.['@tanstack/react-start']);
  assert.equal('scripts' in clientPkg, false);
  assert.equal('devDependencies' in clientPkg, false);
  assert.equal(FORBIDDEN_RE.test(fs.readFileSync(clientOut, 'utf8')), false);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log('[sanitize-runtime-package-json.test] All assertions passed.');
