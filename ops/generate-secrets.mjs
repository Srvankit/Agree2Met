#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SECRET_KEYS = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'POSTGRES_PASSWORD',
  'REDIS_PASSWORD',
  'OPS_TOKEN',
];

export function generate64ByteHexSecret() {
  return crypto.randomBytes(64).toString('hex');
}

export function generateSecretBundle() {
  const secrets = {};
  for (const key of SECRET_KEYS) {
    secrets[key] = generate64ByteHexSecret();
  }
  return secrets;
}

export function applySecretsToEnvContent(templateContent, secrets) {
  const lines = templateContent.split(/\r?\n/);
  const seen = new Set();

  const updatedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return line;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) return line;
    const key = line.slice(0, eqIndex).trim();
    if (!Object.prototype.hasOwnProperty.call(secrets, key)) {
      return line;
    }
    seen.add(key);
    return `${key}=${secrets[key]}`;
  });

  for (const [key, value] of Object.entries(secrets)) {
    if (!seen.has(key)) {
      updatedLines.push(`${key}=${value}`);
    }
  }

  return `${updatedLines.join('\n').replace(/\n+$/, '')}\n`;
}

export function writeSecretsEnvFile({
  outPath,
  templatePath,
  force = false,
  rotateOnly = false,
  keysToRotate = SECRET_KEYS,
}) {
  if (!outPath) {
    throw new Error('Missing required --out <path> target (never print secrets to CI logs).');
  }

  const resolvedOut = path.resolve(outPath);
  const exists = fs.existsSync(resolvedOut);
  if (exists && !force && !rotateOnly) {
    throw new Error(
      `Refusing to overwrite existing "${resolvedOut}" without --force or --rotate.`,
    );
  }

  let baseContent = '';
  if (exists) {
    baseContent = fs.readFileSync(resolvedOut, 'utf8');
  } else if (templatePath && fs.existsSync(templatePath)) {
    baseContent = fs.readFileSync(templatePath, 'utf8');
  }

  const allSecrets = generateSecretBundle();
  const selectedSecrets = {};
  for (const key of keysToRotate) {
    if (!Object.prototype.hasOwnProperty.call(allSecrets, key)) {
      throw new Error(`Unsupported secret key requested: ${key}`);
    }
    selectedSecrets[key] = allSecrets[key];
  }

  const finalContent = applySecretsToEnvContent(baseContent, selectedSecrets);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  fs.writeFileSync(resolvedOut, finalContent, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(resolvedOut, 0o600);
  } catch {
    // Windows ACLs ignore POSIX chmod
  }

  return {
    outPath: resolvedOut,
    updatedKeys: Object.keys(selectedSecrets),
  };
}

function parseCliArgs(argv) {
  const opts = {
    outPath: '',
    templatePath: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env.production.example'),
    force: false,
    rotateOnly: false,
    ephemeral: false,
    keys: [...SECRET_KEYS],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) {
      opts.outPath = argv[++i];
    } else if (arg === '--template' && argv[i + 1]) {
      opts.templatePath = argv[++i];
    } else if (arg === '--force') {
      opts.force = true;
    } else if (arg === '--rotate') {
      opts.rotateOnly = true;
    } else if (arg === '--ephemeral' || arg === '--allow-ci-ephemeral') {
      opts.ephemeral = true;
    } else if (arg === '--keys' && argv[i + 1]) {
      opts.keys = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return opts;
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const cli = parseCliArgs(process.argv.slice(2));
  if ((process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true') && !cli.ephemeral) {
    console.error('[generate-secrets] Refusing to generate production secrets inside CI without --ephemeral.');
    process.exit(1);
  }

  try {
    const result = writeSecretsEnvFile({
      outPath: cli.outPath,
      templatePath: cli.templatePath,
      force: cli.force,
      rotateOnly: cli.rotateOnly,
      keysToRotate: cli.keys,
    });
    // Never output generated secret values to stdout/stderr
    console.log(
      `[generate-secrets] Wrote 64-byte CSPRNG secrets to ${result.outPath} (mode 0600) for keys: ${result.updatedKeys.join(', ')}`,
    );
  } catch (err) {
    console.error(`[generate-secrets] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
