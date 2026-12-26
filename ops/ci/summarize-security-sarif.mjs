#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_REPORT_FILES = [
  'trivy-api.sarif',
  'trivy-worker.sarif',
  'trivy-client.sarif',
  'ci-reports/gitleaks.sarif',
  'ci-reports/osv-scanner.sarif',
];

function extractField(text, label) {
  const match = new RegExp(`^${label}:\\s*(.+)$`, 'mi').exec(text);
  return match ? match[1].trim() : '';
}

function escapeCell(value) {
  return String(value ?? '')
    .replaceAll('|', '\\|')
    .replaceAll(/\r?\n/g, ' ')
    .trim();
}

function resolveSeverity(rule) {
  const tags = Array.isArray(rule?.properties?.tags) ? rule.properties.tags : [];
  for (const level of ['CRITICAL', 'HIGH', 'MEDIUM', 'MODERATE', 'LOW', 'UNKNOWN']) {
    if (tags.includes(level)) return level;
  }
  const secSev = Number(rule?.properties?.['security-severity']);
  if (Number.isFinite(secSev)) {
    if (secSev >= 9.0) return 'CRITICAL';
    if (secSev >= 7.0) return 'HIGH';
    if (secSev >= 4.0) return 'MEDIUM';
    if (secSev > 0) return 'LOW';
  }
  return '';
}

export function extractFindingsFromSarif(reportFile, doc) {
  const isSecretScan = /gitleaks/i.test(reportFile);
  const findings = [];

  for (const run of doc?.runs || []) {
    const toolName = String(run?.tool?.driver?.name || reportFile);
    const rules = new Map((run?.tool?.driver?.rules || []).map((r) => [r.id, r]));

    for (const res of run?.results || []) {
      const ruleId = String(res?.ruleId || 'UNKNOWN');
      const rule = rules.get(ruleId);
      const loc = res?.locations?.[0]?.physicalLocation;
      const uri = String(loc?.artifactLocation?.uri || 'N/A');
      const line = loc?.region?.startLine ? `:${loc.region.startLine}` : '';

      if (isSecretScan) {
        // Never emit secret values, snippets, or message text from secret scanners
        findings.push({
          reportFile,
          tool: toolName,
          kind: 'secret',
          id: ruleId,
          pkg: 'redacted',
          installed: 'N/A',
          fixed: 'Rotate & remove',
          severity: 'SECRET',
          location: `${uri}${line}`,
        });
        continue;
      }

      const msgText = String(res?.message?.text || '');
      const helpText = String(rule?.help?.text || '');
      const pkg =
        extractField(msgText, 'Package') ||
        extractField(helpText, 'Package') ||
        'N/A';
      const installed =
        extractField(msgText, 'Installed Version') ||
        extractField(helpText, 'Installed Version') ||
        'N/A';
      const fixed =
        extractField(msgText, 'Fixed Version') ||
        extractField(helpText, 'Fixed Version') ||
        'unfixed';
      const severity =
        extractField(msgText, 'Severity') ||
        extractField(helpText, 'Severity') ||
        resolveSeverity(rule) ||
        String(res?.level || 'UNKNOWN').toUpperCase();

      findings.push({
        reportFile,
        tool: toolName,
        kind: 'vulnerability',
        id: ruleId,
        pkg,
        installed,
        fixed,
        severity,
        location: `${uri}${line}`,
      });
    }
  }

  return findings;
}

export function buildSecuritySummaryMarkdown(reportFiles = DEFAULT_REPORT_FILES, baseDir = process.cwd()) {
  const counts = [];
  const allFindings = [];

  for (const rel of reportFiles) {
    const full = path.resolve(baseDir, rel);
    if (!fs.existsSync(full)) {
      counts.push({ file: rel, status: 'missing', count: 'N/A' });
      continue;
    }
    const doc = JSON.parse(fs.readFileSync(full, 'utf8'));
    const findings = extractFindingsFromSarif(rel, doc);
    counts.push({ file: rel, status: 'present', count: String(findings.length) });
    allFindings.push(...findings);
  }

  const lines = [
    '',
    '### Security Scan Results',
    '',
    '| Scan | Report File | Finding Count |',
    '|---|---|---:|',
  ];
  for (const row of counts) {
    lines.push(`| ${escapeCell(row.file)} | ${row.status} | ${row.count} |`);
  }

  if (allFindings.length > 0) {
    lines.push(
      '',
      '#### Actionable Security Findings',
      '',
      '| Report | Advisory / Rule | Package | Installed | Fixed | Severity | Location |',
      '|---|---|---|---|---|---|---|',
    );
    for (const f of allFindings) {
      lines.push(
        `| ${escapeCell(f.reportFile)} | ${escapeCell(f.id)} | ${escapeCell(f.pkg)} | ${escapeCell(f.installed)} | ${escapeCell(f.fixed)} | ${escapeCell(f.severity)} | ${escapeCell(f.location)} |`,
      );
    }
  } else {
    lines.push('', 'No security findings recorded in the present SARIF reports.');
  }

  return { markdown: `${lines.join('\n')}\n`, counts, findings: allFindings };
}

function main() {
  const files = process.argv.slice(2);
  const { markdown } = buildSecuritySummaryMarkdown(
    files.length > 0 ? files : DEFAULT_REPORT_FILES,
  );
  process.stdout.write(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown, 'utf8');
  }
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main();
}
