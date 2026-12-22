#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSecuritySummaryMarkdown } from './summarize-security-sarif.mjs';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'a2m-sarif-test-'));
try {
  // 1. Trivy vulnerability SARIF shape
  const trivySarif = {
    runs: [
      {
        tool: {
          driver: {
            name: 'Trivy',
            rules: [
              {
                id: 'CVE-2026-137058',
                properties: {
                  'security-severity': '5.3',
                  tags: ['vulnerability', 'security', 'MEDIUM'],
                },
                help: {
                  text: 'Vulnerability CVE-2026-137058\nSeverity: MEDIUM\nPackage: cron-parser\nFixed Version: 5.10.1',
                },
              },
            ],
          },
        },
        results: [
          {
            ruleId: 'CVE-2026-137058',
            level: 'warning',
            message: {
              text: 'Package: cron-parser\nInstalled Version: 4.9.0\nVulnerability CVE-2026-137058\nSeverity: MEDIUM\nFixed Version: 5.10.1',
            },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: 'app/server/node_modules/cron-parser/package.json' },
                  region: { startLine: 1 },
                },
              },
            ],
          },
        ],
      },
    ],
  };

  // 2. Gitleaks SARIF shape containing a fake secret value that MUST NOT be emitted
  const secretSentinel = 'DO_NOT_LEAK_SUPER_SECRET_VALUE_9999';
  const gitleaksSarif = {
    runs: [
      {
        tool: { driver: { name: 'Gitleaks', rules: [{ id: 'generic-api-key' }] } },
        results: [
          {
            ruleId: 'generic-api-key',
            message: { text: `Detected secret: ${secretSentinel}` },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: 'config/sample.env' },
                  region: { startLine: 12 },
                },
              },
            ],
          },
        ],
      },
    ],
  };

  fs.mkdirSync(path.join(tmpDir, 'ci-reports'), { recursive: true });
  fs.writeFileSync(path.join(tmpDir, 'trivy-worker.sarif'), JSON.stringify(trivySarif), 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'ci-reports', 'gitleaks.sarif'), JSON.stringify(gitleaksSarif), 'utf8');

  const { markdown, findings } = buildSecuritySummaryMarkdown(
    ['trivy-api.sarif', 'trivy-worker.sarif', 'ci-reports/gitleaks.sarif'],
    tmpDir,
  );

  assert.equal(findings.length, 2);
  assert.match(markdown, /trivy-api\.sarif \| missing \| N\/A/);
  assert.match(markdown, /trivy-worker\.sarif \| CVE-2026-137058 \| cron-parser \| 4\.9\.0 \| 5\.10\.1 \| MEDIUM \| app\/server\/node_modules\/cron-parser\/package\.json:1/);
  assert.match(markdown, /ci-reports\/gitleaks\.sarif \| generic-api-key \| redacted \| N\/A \| Rotate & remove \| SECRET \| config\/sample\.env:12/);
  assert.equal(markdown.includes(secretSentinel), false, 'Secret value must never be printed');

  console.log('[summarize-security-sarif.test] All assertions passed.');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
