import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(process.cwd(), '..');

const SECRET_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'Google/Gemini API key', regex: /AIza[0-9A-Za-z_-]{30,}/g },
  { name: 'AWS Access Key ID', regex: /AKIA[0-9A-Z]{16}/g },
  { name: 'GitHub PAT', regex: /ghp_[0-9A-Za-z]{30,}/g },
  { name: 'Stripe Live Secret Key', regex: /sk_live_[0-9A-Za-z]{20,}/g },
  { name: 'PEM Private Key Block', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
];

function scanWorkingTreeSecrets(): string[] {
  const tracked = execSync('git ls-files', { cwd: repoRoot, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);

  const findings: string[] = [];
  for (const rel of tracked) {
    if (
      rel.endsWith('.png') ||
      rel.endsWith('.jpg') ||
      rel.endsWith('.pdf') ||
      rel.endsWith('.zip') ||
      rel.endsWith('.ico') ||
      rel.includes('package-lock.json')
    ) {
      continue;
    }
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, 'utf8');
    for (const pat of SECRET_PATTERNS) {
      pat.regex.lastIndex = 0;
      if (pat.regex.test(text)) {
        findings.push(`${pat.name} in ${rel}`);
      }
    }
  }
  return findings;
}

function scanGitHistorySecrets(): { commitsScanned: number; findings: string[] } {
  const revCount = Number(
    execSync('git rev-list --count HEAD', { cwd: repoRoot, encoding: 'utf8' }).trim(),
  );
  const diffText = execSync('git log -p --unified=0', {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });

  const findings: string[] = [];
  let currentCommit = 'unknown';
  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith('commit ')) {
      currentCommit = line.slice(7, 15);
      continue;
    }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    for (const pat of SECRET_PATTERNS) {
      pat.regex.lastIndex = 0;
      if (pat.regex.test(line)) {
        findings.push(`${pat.name} introduced in commit ${currentCommit}`);
      }
    }
  }
  return { commitsScanned: revCount, findings };
}

function summarizeProductionLicenses(lockfilePath: string) {
  const raw = JSON.parse(fs.readFileSync(lockfilePath, 'utf8'));
  const packages: Record<string, any> = raw.packages ?? {};
  const counts: Record<string, number> = {};
  const flagged: string[] = [];
  let totalProd = 0;

  for (const [pkgPath, meta] of Object.entries(packages)) {
    if (pkgPath === '' || meta.dev === true || meta.devOptional === true) continue;
    totalProd++;
    const license = String(meta.license ?? 'UNKNOWN');
    counts[license] = (counts[license] || 0) + 1;
    if (/(?:^|\b)(AGPL|GPL-[23])/i.test(license) && !/LGPL/i.test(license)) {
      flagged.push(`${pkgPath} (${license})`);
    }
  }

  return { totalProd, counts, flagged };
}

function main() {
  console.log('=== 11C.5 Secret, Env, License & SAST Checks ===\n');

  // 1. Working tree + git history secret scan
  const wtFindings = scanWorkingTreeSecrets();
  const hist = scanGitHistorySecrets();
  console.log(`Working-tree secret scan: ${wtFindings.length} finding(s)`);
  console.log(`Git history secret scan (${hist.commitsScanned} commits): ${hist.findings.length} finding(s)`);
  if (wtFindings.length > 0 || hist.findings.length > 0) {
    console.error('SECRET SCAN FINDINGS:', [...wtFindings, ...hist.findings]);
    process.exitCode = 1;
  }

  // 2. .gitignore & tracked .env guard
  const trackedEnvFiles = execSync('git ls-files "*.env*" "**/.env*"', { cwd: repoRoot, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean)
    .filter((f) => !f.endsWith('.example'));
  console.log(`Tracked non-example .env files: ${trackedEnvFiles.length} (${trackedEnvFiles.join(', ') || 'none'})`);
  if (trackedEnvFiles.length > 0) {
    console.error('ERROR: Non-example .env file is tracked in git:', trackedEnvFiles);
    process.exitCode = 1;
  }

  // 3. SPDX production license audit
  for (const label of ['server', 'client']) {
    const lockPath = path.join(repoRoot, label, 'package-lock.json');
    if (fs.existsSync(lockPath)) {
      const lic = summarizeProductionLicenses(lockPath);
      const top = Object.entries(lic.counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([k, v]) => `${k}:${v}`)
        .join(', ');
      console.log(`${label} runtime packages (${lic.totalProd}): ${top}; copyleft-flagged=${lic.flagged.length}`);
      if (lic.flagged.length > 0) {
        console.error(`Copyleft runtime packages in ${label}:`, lic.flagged);
      }
    }
  }
}

main();
