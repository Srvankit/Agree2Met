import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const REPO_ROOT = path.resolve(process.cwd(), '..').endsWith('Agree2Met')
  ? path.resolve(process.cwd(), '..')
  : process.cwd();

const PROHIBITED_PATTERN = /\b(esign|ueta|eidas)\b|legally binding|enforceab/i;

function walkFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git', '.output', '.tanstack', 'test', '__tests__'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (!/\.test\.[jt]sx?$/.test(entry.name) && exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('Legal Wording Purge Guard', () => {
  it('verifies no ESIGN, UETA, eIDAS, "legally binding", or "enforceab*" copy remains in server templates, services, or client UI', () => {
    const serverFiles = walkFiles(path.join(REPO_ROOT, 'server', 'src'), ['.ts', '.js', '.html']);
    const clientFiles = walkFiles(path.join(REPO_ROOT, 'client', 'src'), ['.ts', '.tsx', '.js', '.jsx']);
    const legacyFiles = walkFiles(path.join(REPO_ROOT, 'client-legacy-backup', 'src'), ['.ts', '.tsx', '.js', '.jsx']);

    const violations: Array<{ file: string; line: number; text: string }> = [];

    for (const file of [...serverFiles, ...clientFiles, ...legacyFiles]) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((lineText, idx) => {
        if (PROHIBITED_PATTERN.test(lineText)) {
          violations.push({
            file: path.relative(REPO_ROOT, file),
            line: idx + 1,
            text: lineText.trim(),
          });
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
