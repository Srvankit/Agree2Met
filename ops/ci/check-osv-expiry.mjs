#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseTomlStringValue(raw) {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function parseIgnoredVulnsToml(tomlText) {
  const entries = [];
  let current = null;

  for (const rawLine of tomlText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line === '[[IgnoredVulns]]') {
      if (current) entries.push(current);
      current = {};
      continue;
    }

    if (line.startsWith('[')) {
      if (current) {
        entries.push(current);
        current = null;
      }
      continue;
    }

    if (!current) continue;

    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();

    if (!val.startsWith('"') && !val.startsWith("'")) {
      const commentIdx = val.indexOf('#');
      if (commentIdx >= 0) {
        val = val.slice(0, commentIdx).trim();
      }
    }
    current[key] = parseTomlStringValue(val);
  }

  if (current) entries.push(current);
  return entries;
}

export function isValidIsoCalendarDate(dateStr) {
  const m = DATE_RE.exec(dateStr);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function checkOsvExpiry(tomlText, nowDate = new Date()) {
  const entries = parseIgnoredVulnsToml(tomlText);
  const todayUtc = nowDate.toISOString().slice(0, 10);
  const failures = [];

  for (const entry of entries) {
    const id = String(entry.id || '').trim();
    const ignoreUntil = String(entry.ignoreUntil || '').trim();
    const reason = String(entry.reason || '').trim();

    if (!id || id === '*') {
      failures.push('IgnoredVulns entry is missing a specific advisory id');
      continue;
    }
    if (!reason) {
      failures.push(`${id}: missing required reason`);
    }
    if (!ignoreUntil || !isValidIsoCalendarDate(ignoreUntil)) {
      failures.push(`${id}: missing or invalid ignoreUntil date "${ignoreUntil}" (expected YYYY-MM-DD)`);
      continue;
    }
    if (todayUtc > ignoreUntil) {
      failures.push(`${id}: ignoreUntil ${ignoreUntil} has expired (today UTC is ${todayUtc})`);
    }
  }

  return {
    ok: failures.length === 0,
    todayUtc,
    checkedCount: entries.length,
    failures,
  };
}

function main() {
  const configPath = process.argv[2] || 'osv-scanner.toml';
  const resolved = path.resolve(configPath);
  if (!fs.existsSync(resolved)) {
    console.error(`[check-osv-expiry] Config file not found: ${resolved}`);
    process.exit(1);
  }
  const text = fs.readFileSync(resolved, 'utf8');
  const result = checkOsvExpiry(text);
  if (!result.ok) {
    console.error(`[check-osv-expiry] FAIL (${result.todayUtc}):`);
    for (const f of result.failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }
  console.log(
    `[check-osv-expiry] PASS: ${result.checkedCount} IgnoredVulns entry(ies) active as of ${result.todayUtc}.`,
  );
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main();
}
