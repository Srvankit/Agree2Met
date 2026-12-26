import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { COMPRESSIBLE_EXTS, MIN_COMPRESS_BYTES } from '../server-prod-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_CLIENT = path.resolve(__dirname, '..', 'dist', 'client');

let compressedCount = 0;
let rawTotal = 0;
let brTotal = 0;
let gzTotal = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (entry.name.endsWith('.br') || entry.name.endsWith('.gz')) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!COMPRESSIBLE_EXTS.has(ext)) continue;

    const raw = fs.readFileSync(full);
    if (raw.byteLength < MIN_COMPRESS_BYTES) continue;

    const br = zlib.brotliCompressSync(raw, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 },
    });
    const gz = zlib.gzipSync(raw, { level: 9 });

    let wrote = false;
    if (br.byteLength < raw.byteLength) {
      fs.writeFileSync(`${full}.br`, br);
      brTotal += br.byteLength;
      wrote = true;
    } else {
      brTotal += raw.byteLength;
    }
    if (gz.byteLength < raw.byteLength) {
      fs.writeFileSync(`${full}.gz`, gz);
      gzTotal += gz.byteLength;
      wrote = true;
    } else {
      gzTotal += raw.byteLength;
    }
    if (wrote) {
      rawTotal += raw.byteLength;
      compressedCount += 1;
    }
  }
}

if (!fs.existsSync(DIST_CLIENT)) {
  console.error(`[precompress] Missing directory: ${DIST_CLIENT}`);
  process.exit(1);
}

walk(DIST_CLIENT);
const kb = (b) => `${(b / 1024).toFixed(1)} kB`;
console.log(
  `[precompress] ${compressedCount} eligible static assets precompressed: raw=${kb(rawTotal)}, gz=${kb(gzTotal)}, br=${kb(brTotal)}`,
);
