#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Runtime-safe package.json fields retained in production container images.
 * Explicitly omits `scripts`, `devDependencies`, `overrides`, and tooling metadata
 * while preserving module resolution (`type`, `main`, `exports`, `imports`),
 * Node engine constraints, runtime `dependencies`, and optional `prisma` metadata.
 */
export const RUNTIME_PACKAGE_FIELDS = [
  'name',
  'version',
  'private',
  'type',
  'main',
  'exports',
  'imports',
  'engines',
  'dependencies',
  'prisma',
];

export function sanitizePackageJsonObject(sourcePkg) {
  if (typeof sourcePkg !== 'object' || sourcePkg === null || Array.isArray(sourcePkg)) {
    throw new Error('Expected package.json root to be a JSON object.');
  }

  const sanitized = {};
  for (const field of RUNTIME_PACKAGE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(sourcePkg, field) && sourcePkg[field] !== undefined) {
      sanitized[field] = sourcePkg[field];
    }
  }
  return sanitized;
}

export function sanitizePackageJsonFile(inputPath, outputPath) {
  const resolvedIn = path.resolve(inputPath);
  const resolvedOut = path.resolve(outputPath);
  const raw = fs.readFileSync(resolvedIn, 'utf8');
  const parsed = JSON.parse(raw);
  const sanitized = sanitizePackageJsonObject(parsed);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  fs.writeFileSync(resolvedOut, `${JSON.stringify(sanitized, null, 2)}\n`, 'utf8');
  return sanitized;
}

function main() {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath || !outputPath) {
    console.error('Usage: node ops/sanitize-runtime-package-json.mjs <input-package.json> <output-package.json>');
    process.exit(1);
  }
  const result = sanitizePackageJsonFile(inputPath, outputPath);
  console.log(
    `[sanitize-runtime-package-json] Wrote ${outputPath} (kept fields: ${Object.keys(result).join(', ')})`,
  );
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main();
}
