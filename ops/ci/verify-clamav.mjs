#!/usr/bin/env node
import net from 'node:net';
import { spawnSync } from 'node:child_process';

const CLAMAV_HOST = process.env.CLAMAV_HOST || 'clamav';
const CLAMAV_PORT = Number(process.env.CLAMAV_PORT || 3310);

function scanBufferViaInstream(payload) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: CLAMAV_HOST, port: CLAMAV_PORT });
    const chunks = [];
    socket.setTimeout(15_000, () => {
      socket.destroy();
      reject(new Error(`ClamAV timeout contacting ${CLAMAV_HOST}:${CLAMAV_PORT}`));
    });
    socket.on('error', reject);
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const lenBuf = Buffer.alloc(4);
      lenBuf.writeUInt32BE(payload.length, 0);
      socket.write(lenBuf);
      socket.write(payload);
      const endBuf = Buffer.alloc(4);
      endBuf.writeUInt32BE(0, 0);
      socket.write(endBuf);
    });
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim());
    });
  });
}

async function main() {
  // Construct the standard harmless EICAR string in parts
  const eicar = Buffer.from(
    [
      'X5O!P%@AP[4\\PZX54(P^)7CC)7}$',
      'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!',
      '$H+H*',
    ].join(''),
    'ascii',
  );
  const eicarResult = await scanBufferViaInstream(eicar);
  console.log(`[verify-clamav] EICAR response: ${eicarResult}`);
  if (!/FOUND/i.test(eicarResult)) {
    throw new Error(`Expected ClamAV EICAR scan to report FOUND, got: ${eicarResult}`);
  }

  const cleanPdf = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000052 00000 n \n0000000101 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n169\n%%EOF\n',
    'utf8',
  );
  const cleanResult = await scanBufferViaInstream(cleanPdf);
  console.log(`[verify-clamav] Clean PDF response: ${cleanResult}`);
  if (!/\bOK$/.test(cleanResult)) {
    throw new Error(`Expected ClamAV clean scan to report OK, got: ${cleanResult}`);
  }

  const refusedRun = spawnSync(
    process.execPath,
    ['/app/server/dist/server.js'],
    {
      encoding: 'utf8',
      timeout: 20_000,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        SCANNER_MODE: 'skipped',
        SCANNER_ALLOW_SKIPPED_IN_PROD: 'false',
      },
    },
  );
  console.log(`[verify-clamav] SkippedScanner refusal exit code: ${refusedRun.status}`);
  if (refusedRun.status === 0 || refusedRun.status === null) {
    throw new Error(
      `Expected production API with SCANNER_MODE=skipped to exit non-zero, got status=${refusedRun.status}\n${refusedRun.stdout}\n${refusedRun.stderr}`,
    );
  }
  const combined = `${refusedRun.stdout || ''}\n${refusedRun.stderr || ''}`;
  if (!/SCANNER_MODE|malware_scanner|SkippedScanner/i.test(combined)) {
    throw new Error(`Expected SkippedScanner refusal diagnostic, got:\n${combined}`);
  }
  console.log('[verify-clamav] Confirmed SkippedScanner is refused when NODE_ENV=production');
}

main().catch((err) => {
  console.error('[verify-clamav] FAILED:', err);
  process.exit(1);
});
