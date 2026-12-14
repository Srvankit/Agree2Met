import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import {
  SECRET_KEYS,
  generate64ByteHexSecret,
  generateSecretBundle,
  writeSecretsEnvFile,
} from '../../../ops/generate-secrets.mjs';

describe('production CSPRNG secret generator (12B.3)', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'a2m-secrets-'));

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('generates distinct 64-byte (128 hex char) secrets for all required keys', () => {
    const bundle = generateSecretBundle();
    const values = new Set<string>();
    for (const key of SECRET_KEYS) {
      expect(bundle[key]).toMatch(/^[a-f0-9]{128}$/);
      values.add(bundle[key]);
    }
    expect(values.size).toBe(SECRET_KEYS.length);
    expect(generate64ByteHexSecret()).toHaveLength(128);
  });

  it('writes secrets to target file without ever printing secret values to stdout/stderr', () => {
    const templatePath = path.resolve(process.cwd(), '../.env.production.example');
    const outPath = path.join(tempRoot, '.env.production');
    const scriptPath = path.resolve(process.cwd(), '../ops/generate-secrets.mjs');

    const stdout = execFileSync(
      process.execPath,
      [scriptPath, '--out', outPath, '--template', templatePath],
      {
        encoding: 'utf8',
        env: { ...process.env, CI: '', GITHUB_ACTIONS: '' },
      },
    );

    const written = fs.readFileSync(outPath, 'utf8');
    for (const key of SECRET_KEYS) {
      const match = new RegExp(`^${key}=([a-f0-9]{128})$`, 'm').exec(written);
      expect(match).not.toBeNull();
      expect(stdout).not.toContain(match![1]);
    }

    // Refuses overwrite without --force/--rotate
    expect(() =>
      writeSecretsEnvFile({ outPath, templatePath, force: false, rotateOnly: false }),
    ).toThrow(/Refusing to overwrite/);
  });
});
