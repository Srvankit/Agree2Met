import net from 'node:net';
import { Readable } from 'node:stream';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export type ScanStatus = 'CLEAN' | 'INFECTED' | 'ERROR' | 'SKIPPED';

export interface ScanResult {
  status: ScanStatus;
  engine: string;
  threatName?: string;
  detail?: string;
  scannedAt: Date;
}

export interface MalwareScanner {
  scan(stream: Readable): Promise<ScanResult>;
}

/**
 * ClamAV TCP `INSTREAM` scanner adapter.
 * Streams file chunks in bounded length-prefixed frames to clamd without buffering full files.
 */
export class ClamAvScanner implements MalwareScanner {
  constructor(
    private readonly host: string = env.CLAMAV_HOST,
    private readonly port: number = env.CLAMAV_PORT,
    private readonly timeoutMs: number = env.CLAMAV_TIMEOUT_MS,
  ) {}

  public scan(stream: Readable): Promise<ScanResult> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (result: ScanResult) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      const socket = net.createConnection({ host: this.host, port: this.port });
      socket.setTimeout(this.timeoutMs);

      const responseChunks: Buffer[] = [];

      socket.once('connect', () => {
        socket.write('zINSTREAM\0');

        stream.on('data', (chunk: Buffer | string) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          if (buf.length === 0) return;
          const header = Buffer.alloc(4);
          header.writeUInt32BE(buf.length, 0);
          const okHeader = socket.write(header);
          const okBody = socket.write(buf);
          if (!okHeader || !okBody) {
            stream.pause();
          }
        });

        socket.on('drain', () => {
          stream.resume();
        });

        stream.once('end', () => {
          const eof = Buffer.alloc(4, 0);
          socket.write(eof);
        });

        stream.once('error', (err) => {
          socket.destroy();
          done({
            status: 'ERROR',
            engine: 'clamav',
            detail: `Upload stream error: ${err.message}`,
            scannedAt: new Date(),
          });
        });
      });

      socket.on('data', (chunk: Buffer) => {
        responseChunks.push(chunk);
      });

      socket.once('timeout', () => {
        stream.destroy();
        socket.destroy();
        done({
          status: 'ERROR',
          engine: 'clamav',
          detail: 'ClamAV scan timed out',
          scannedAt: new Date(),
        });
      });

      socket.once('error', (err) => {
        stream.resume();
        done({
          status: 'ERROR',
          engine: 'clamav',
          detail: `ClamAV connection failed: ${err.message}`,
          scannedAt: new Date(),
        });
      });

      socket.once('end', () => {
        const raw = Buffer.concat(responseChunks).toString('utf8').replace(/\0/g, '').trim();
        if (raw.endsWith('OK')) {
          done({
            status: 'CLEAN',
            engine: 'clamav',
            detail: 'Clean',
            scannedAt: new Date(),
          });
          return;
        }
        const foundMatch = raw.match(/^stream:\s*(.+?)\s+FOUND$/i);
        if (foundMatch) {
          done({
            status: 'INFECTED',
            engine: 'clamav',
            threatName: foundMatch[1],
            detail: `Threat detected: ${foundMatch[1]}`,
            scannedAt: new Date(),
          });
          return;
        }
        done({
          status: 'ERROR',
          engine: 'clamav',
          detail: raw || 'Unexpected empty response from ClamAV',
          scannedAt: new Date(),
        });
      });
    });
  }
}

/**
 * Validates malware scanner configuration at startup (fail-closed in production).
 */
export function assertScannerConfigurationSafe(): void {
  if (env.NODE_ENV === 'production' && env.SCANNER_MODE !== 'clamav') {
    if (!env.SCANNER_ALLOW_SKIPPED_IN_PROD) {
      logger.fatal(
        'SECURITY ERROR: Refusing to start in NODE_ENV=production with SCANNER_MODE=skipped. Configure SCANNER_MODE=clamav or explicitly set SCANNER_ALLOW_SKIPPED_IN_PROD=true.',
      );
      throw new Error(
        'Production startup aborted: SkippedScanner is forbidden in NODE_ENV=production unless SCANNER_ALLOW_SKIPPED_IN_PROD=true is explicitly set.',
      );
    }
    logger.warn(
      'SECURITY WARNING: Starting in NODE_ENV=production with SCANNER_MODE=skipped (SCANNER_ALLOW_SKIPPED_IN_PROD=true). Uploaded attachments are NOT scanned for malware.',
    );
  }
}

/**
 * Local-development / skipped-scanner adapter when clamd daemon is not provisioned.
 */
export class SkippedScanner implements MalwareScanner {
  public async scan(stream: Readable): Promise<ScanResult> {
    if (env.NODE_ENV === 'production') {
      if (!env.SCANNER_ALLOW_SKIPPED_IN_PROD) {
        stream.resume();
        throw new Error(
          'Malware scanning cannot be skipped in NODE_ENV=production unless SCANNER_ALLOW_SKIPPED_IN_PROD=true.',
        );
      }
      logger.warn(
        'SECURITY WARNING: Attachment upload processed in NODE_ENV=production with SkippedScanner (SCANNER_ALLOW_SKIPPED_IN_PROD=true).',
      );
    }
    stream.resume();
    await new Promise<void>((resolve, reject) => {
      stream.once('end', resolve);
      stream.once('error', reject);
    });
    return {
      status: 'SKIPPED',
      engine: 'skipped-local-dev',
      detail: 'Malware scanner skipped (SCANNER_MODE=skipped)',
      scannedAt: new Date(),
    };
  }
}

let customScannerOverride: MalwareScanner | null = null;

export function setCustomScannerForTests(scanner: MalwareScanner | null): void {
  customScannerOverride = scanner;
}

export function getMalwareScanner(): MalwareScanner {
  if (customScannerOverride) {
    return customScannerOverride;
  }
  if (env.SCANNER_MODE === 'clamav') {
    logger.debug({ host: env.CLAMAV_HOST, port: env.CLAMAV_PORT }, 'Using ClamAV scanner adapter');
    return new ClamAvScanner(env.CLAMAV_HOST, env.CLAMAV_PORT, env.CLAMAV_TIMEOUT_MS);
  }
  if (env.NODE_ENV === 'production' && !env.SCANNER_ALLOW_SKIPPED_IN_PROD) {
    throw new Error(
      'SkippedScanner cannot be selected when NODE_ENV=production unless SCANNER_ALLOW_SKIPPED_IN_PROD=true.',
    );
  }
  return new SkippedScanner();
}
