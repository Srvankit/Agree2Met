#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkOsvExpiry } from './check-osv-expiry.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// 1. Repository osv-scanner.toml is valid and active today (and within <= 60 days of 2026-12-17)
const repoToml = fs.readFileSync(path.join(repoRoot, 'osv-scanner.toml'), 'utf8');
const active = checkOsvExpiry(repoToml, new Date('2026-12-17T00:00:00Z'));
assert.equal(active.ok, true, `Expected repo osv-scanner.toml to be active: ${active.failures.join('; ')}`);
assert.equal(active.checkedCount, 1);

// 2. Fails after expiry date (2027-02-15 > 2027-02-14)
const expired = checkOsvExpiry(repoToml, new Date('2027-02-15T00:00:00Z'));
assert.equal(expired.ok, false);
assert.match(expired.failures[0], /GHSA-mrhx-c7xc-m3w5: ignoreUntil 2027-02-14 has expired/);

// 3. Fails when ignoreUntil is missing
const missingDate = checkOsvExpiry(
  '[[IgnoredVulns]]\nid = "GHSA-test-1234-5678"\nreason = "No expiry"\n',
  new Date('2026-12-17T00:00:00Z'),
);
assert.equal(missingDate.ok, false);
assert.match(missingDate.failures[0], /missing or invalid ignoreUntil/);

console.log('[check-osv-expiry.test] All assertions passed.');
