#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const candidateDistPaths = [
  path.resolve(scriptDir, '..', 'dist', 'ops', 'requeue-failed-jobs.js'),
  path.resolve(scriptDir, '..', 'server', 'dist', 'ops', 'requeue-failed-jobs.js'),
];
const distEntry = candidateDistPaths.find((p) => fs.existsSync(p));
const tsSourceEntry = path.resolve(scriptDir, '..', 'server', 'src', 'ops', 'requeue-failed-jobs.ts');

const args = process.argv.slice(2);

let cmd = process.execPath;
let cmdArgs;

if (distEntry) {
  cmdArgs = [distEntry, ...args];
} else if (fs.existsSync(tsSourceEntry)) {
  const tsxBin = process.platform === 'win32'
    ? path.resolve(scriptDir, '..', 'server', 'node_modules', '.bin', 'tsx.cmd')
    : path.resolve(scriptDir, '..', 'server', 'node_modules', '.bin', 'tsx');
  cmd = fs.existsSync(tsxBin) ? tsxBin : 'npx';
  cmdArgs = fs.existsSync(tsxBin) ? [tsSourceEntry, ...args] : ['tsx', tsSourceEntry, ...args];
} else {
  console.error('[requeue-failed-jobs] Could not locate built dist/ops/requeue-failed-jobs.js. Run "npm --prefix server run build" first.');
  process.exit(1);
}

const result = spawnSync(cmd, cmdArgs, {
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  console.error(`[requeue-failed-jobs] Failed to launch: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
