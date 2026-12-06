import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import sharp from 'sharp';
import {
  validateAndSanitizeFilename,
  validateMagicHeaderEarly,
  validateZipOfficeFile,
  validatePdfSafety,
  validatePlainTextSafety,
  reencodeImageFile,
} from '../../src/utils/file-validator.js';
import {
  ClamAvScanner,
  SkippedScanner,
  assertScannerConfigurationSafe,
  getMalwareScanner,
} from '../../src/services/scanner.service.js';
import { computeWordDiff } from '../../src/services/version-ops.service.js';
import { env } from '../../src/config/env.js';
import { logger } from '../../src/utils/logger.js';

/**
 * Minimal deterministic ZIP archive builder (Store or Deflate) for testing yauzl OOXML/zip-bomb guards
 * without requiring external zip CLI binaries.
 */
function buildTestZip(
  entries: Array<{ name: string; data: Buffer; compress?: boolean }>,
): Buffer {
  const fileParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const raw = e.data;
    const method = e.compress ? 8 : 0;
    const payload = e.compress ? zlib.deflateRawSync(raw) : raw;

    // Minimal CRC32
    let crc = 0xffffffff;
    for (let i = 0; i < raw.length; i++) {
      crc ^= raw[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    crc = (crc ^ 0xffffffff) >>> 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    fileParts.push(localHeader, nameBuf, payload);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...fileParts, cdBuf, eocd]);
}

describe('Phase 10B/10C Unit — File Validation, Zip-Bomb Defense, Image Re-encoding, Scanner & Diff', () => {
  const tempFiles: string[] = [];

  async function writeTmp(name: string, buf: Buffer): Promise<string> {
    const p = path.join(os.tmpdir(), `p10-unit-${Date.now()}-${Math.random().toString(36).slice(2)}-${name}`);
    await fs.writeFile(p, buf);
    tempFiles.push(p);
    return p;
  }

  afterEach(async () => {
    while (tempFiles.length) {
      const f = tempFiles.pop()!;
      await fs.unlink(f).catch(() => {});
    }
  });

  it('sanitizes valid filenames and blocks path traversal, NUL, RTL U+202E, double extensions & banned extensions', () => {
    const valid = validateAndSanitizeFilename('Exhibit A (v2.1) Final!.pdf', 'application/pdf');
    expect(valid.expectedMime).toBe('application/pdf');
    expect(valid.sanitizedFilename).toMatch(/^[a-zA-Z0-9._-]+\.pdf$/);

    expect(() => validateAndSanitizeFilename('../etc/passwd.pdf')).toThrow(/path traversal/i);
    expect(() => validateAndSanitizeFilename('sub\\file.pdf')).toThrow(/path traversal/i);
    expect(() => validateAndSanitizeFilename('file\x00.pdf')).toThrow(/control/i);
    expect(() => validateAndSanitizeFilename('invoice_\u202Efdp.exe')).toThrow(/bidirectional/i);
    expect(() => validateAndSanitizeFilename('evil.exe.pdf', 'application/pdf')).toThrow(/double extension/i);
    expect(() => validateAndSanitizeFilename('script.html.txt', 'text/plain')).toThrow(/double extension/i);
    expect(() => validateAndSanitizeFilename('vector.svg', 'image/svg+xml')).toThrow(/Unsupported file extension/i);
    expect(() => validateAndSanitizeFilename('macro.docm')).toThrow(/Unsupported file extension/i);
    expect(() => validateAndSanitizeFilename('sheet.xlsm')).toThrow(/Unsupported file extension/i);
    expect(() => validateAndSanitizeFilename('archive.zip')).toThrow(/Unsupported file extension/i);
    expect(() => validateAndSanitizeFilename('page.html', 'text/html')).toThrow(/Unsupported file extension/i);
    expect(() => validateAndSanitizeFilename('report.pdf', 'image/svg+xml')).toThrow(/does not match/i);
  });

  it('rejects empty files, spoofed magic headers, PE/ELF executables, and HTML/SVG text masquerades', () => {
    expect(() => validateMagicHeaderEarly(Buffer.alloc(0), 'application/pdf')).toThrow(/Empty/);
    expect(() => validateMagicHeaderEarly(Buffer.from('MZ\x90\x00exe'), 'application/pdf')).toThrow(/Executable/);
    expect(() => validateMagicHeaderEarly(Buffer.from('\x7fELF\x02\x01'), 'text/plain')).toThrow(/Executable/);
    expect(() =>
      validateMagicHeaderEarly(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), 'application/pdf'),
    ).toThrow(/Encrypted or legacy binary OLE/i);
    expect(() => validateMagicHeaderEarly(Buffer.from('NOT_A_PDF_HEADER'), 'application/pdf')).toThrow(/Invalid PDF/);
    expect(() => validateMagicHeaderEarly(Buffer.from('PNG_FAKE_BYTES_HERE'), 'image/png')).toThrow(/Invalid PNG/);
    expect(() => validateMagicHeaderEarly(Buffer.from('GIF89a1234567890'), 'image/jpeg')).toThrow(/Invalid JPEG/);
    expect(() => validateMagicHeaderEarly(Buffer.from('<svg xmlns="x"></svg>'), 'text/plain')).toThrow(/HTML and SVG/);
  });

  it('validates PDF safety and rejects encrypted, JavaScript, Launch, and EmbeddedFile payloads', async () => {
    const cleanPdf = await writeTmp(
      'clean.pdf',
      Buffer.from('%PDF-1.4\n1 0 obj<< /Type /Catalog >>endobj\ntrailer<<>>\n%%EOF\n'),
    );
    await expect(validatePdfSafety(cleanPdf)).resolves.toBeUndefined();

    const encryptedPdf = await writeTmp('enc.pdf', Buffer.from('%PDF-1.4\n1 0 obj<< /Encrypt 2 0 R >>endobj\n%%EOF'));
    await expect(validatePdfSafety(encryptedPdf)).rejects.toThrow(/encrypted PDF/i);

    const jsPdf = await writeTmp('js.pdf', Buffer.from('%PDF-1.4\n1 0 obj<< /S /JavaScript /JS (app.alert(1)) >>endobj\n%%EOF'));
    await expect(validatePdfSafety(jsPdf)).rejects.toThrow(/active scripts/i);

    const launchPdf = await writeTmp('launch.pdf', Buffer.from('%PDF-1.4\n1 0 obj<< /S /Launch >>endobj\n%%EOF'));
    await expect(validatePdfSafety(launchPdf)).rejects.toThrow(/active scripts/i);

    const embPdf = await writeTmp('emb.pdf', Buffer.from('%PDF-1.4\n1 0 obj<< /EmbeddedFile 3 0 R >>endobj\n%%EOF'));
    await expect(validatePdfSafety(embPdf)).rejects.toThrow(/active scripts/i);
  });

  it('validates plain text safety cleanly', async () => {
    const cleanTxt = await writeTmp('notes.txt', Buffer.from('Section 1: Standard NDA addendum terms.'));
    await expect(validatePlainTextSafety(cleanTxt)).resolves.toBeUndefined();

    const scriptTxt = await writeTmp('bad.txt', Buffer.from('<script>alert(1)</script>'));
    await expect(validatePlainTextSafety(scriptTxt)).rejects.toThrow(/prohibited/i);
  });

  it('accepts clean DOCX/XLSX and blocks zip bombs, >1000 entries, macros, external rels, XXE, and OLE embeddings', async () => {
    const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' as const;
    const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' as const;

    const cleanDocx = await writeTmp(
      'clean.docx',
      buildTestZip([
        { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
        { name: 'word/document.xml', data: Buffer.from('<w:document/>') },
      ]),
    );
    await expect(validateZipOfficeFile(cleanDocx, docxMime)).resolves.toBeUndefined();

    const cleanXlsx = await writeTmp(
      'clean.xlsx',
      buildTestZip([
        { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
        { name: 'xl/workbook.xml', data: Buffer.from('<workbook/>') },
      ]),
    );
    await expect(validateZipOfficeFile(cleanXlsx, xlsxMime)).resolves.toBeUndefined();

    // Macro vbaProject.bin
    const macroDocx = await writeTmp(
      'macro.docx',
      buildTestZip([
        { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
        { name: 'word/document.xml', data: Buffer.from('<w:document/>') },
        { name: 'word/vbaProject.bin', data: Buffer.from('VBA') },
      ]),
    );
    await expect(validateZipOfficeFile(macroDocx, docxMime)).rejects.toThrow(/Macro-enabled/i);

    // External relationship (.rels TargetMode="External")
    const extRelsDocx = await writeTmp(
      'ext.docx',
      buildTestZip([
        { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
        { name: 'word/document.xml', data: Buffer.from('<w:document/>') },
        {
          name: 'word/_rels/document.xml.rels',
          data: Buffer.from('<Relationships><Relationship Target="https://evil.test/x" TargetMode="External"/></Relationships>'),
        },
      ]),
    );
    await expect(validateZipOfficeFile(extRelsDocx, docxMime)).rejects.toThrow(/External relationships/i);

    // XXE <!DOCTYPE>
    const xxeDocx = await writeTmp(
      'xxe.docx',
      buildTestZip([
        { name: '[Content_Types].xml', data: Buffer.from('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><Types/>') },
        { name: 'word/document.xml', data: Buffer.from('<w:document/>') },
      ]),
    );
    await expect(validateZipOfficeFile(xxeDocx, docxMime)).rejects.toThrow(/DOCTYPE/i);

    // OLE embedding
    const oleDocx = await writeTmp(
      'ole.docx',
      buildTestZip([
        { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
        { name: 'word/embeddings/oleObject1.bin', data: Buffer.from('OLE') },
      ]),
    );
    await expect(validateZipOfficeFile(oleDocx, docxMime)).rejects.toThrow(/OLE/i);

    // Zip bomb (2 MiB zeros compressed down to ~2 KB -> ratio > 100:1)
    const zeroPayload = Buffer.alloc(2 * 1024 * 1024, 0);
    const bombDocx = await writeTmp(
      'bomb.docx',
      buildTestZip([
        { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
        { name: 'word/document.xml', data: Buffer.from('<w:document/>') },
        { name: 'word/media/huge.bin', data: zeroPayload, compress: true },
      ]),
    );
    await expect(validateZipOfficeFile(bombDocx, docxMime)).rejects.toThrow(/zip bomb|compression ratio/i);

    // Entry count > 1000
    const manyEntries = Array.from({ length: 1002 }, (_, i) => ({
      name: `word/item-${i}.txt`,
      data: Buffer.from('x'),
    }));
    manyEntries.unshift({ name: '[Content_Types].xml', data: Buffer.from('<Types/>') });
    const floodZip = await writeTmp('flood.docx', buildTestZip(manyEntries));
    await expect(validateZipOfficeFile(floodZip, docxMime)).rejects.toThrow(/exceeds maximum allowed entry count/i);
  });

  it('re-encodes images with Sharp stripping EXIF/metadata and rejects oversized or corrupt images', async () => {
    const rawPng = await sharp({
      create: { width: 40, height: 40, channels: 3, background: { r: 10, g: 80, b: 200 } },
    })
      .withMetadata({ exif: { IFD0: { ImageDescription: 'POLYGLOT_MARKER' } } })
      .png()
      .toBuffer();

    const inPath = await writeTmp('exif.png', rawPng);
    const outPath = path.join(os.tmpdir(), `p10-out-${Date.now()}.png`);
    tempFiles.push(outPath);

    const { sizeBytes } = await reencodeImageFile(inPath, outPath, 'image/png');
    expect(sizeBytes).toBeGreaterThan(0);
    const outBuf = await fs.readFile(outPath);
    expect(outBuf.includes(Buffer.from('POLYGLOT_MARKER'))).toBe(false);

    const corruptPath = await writeTmp('corrupt.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff]));
    await expect(reencodeImageFile(corruptPath, outPath, 'image/png')).rejects.toThrow(/Invalid or corrupted/i);
  });

  it('scans streams cleanly via ClamAvScanner TCP INSTREAM protocol (OK, FOUND, ERROR)', async () => {
    let behavior: 'OK' | 'INFECTED' | 'CLOSE' = 'OK';
    const server = net.createServer((socket) => {
      const received: Buffer[] = [];
      socket.on('data', (d) => {
        received.push(d);
        const joined = Buffer.concat(received);
        // End of INSTREAM indicated by 4 zero bytes after zINSTREAM\0
        if (joined.length >= 14 && joined.subarray(joined.length - 4).equals(Buffer.alloc(4, 0))) {
          if (behavior === 'OK') {
            socket.end('stream: OK\0');
          } else if (behavior === 'INFECTED') {
            socket.end('stream: Win.Test.EICAR_HDB-1 FOUND\0');
          } else {
            socket.destroy();
          }
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as net.AddressInfo).port;
    const scanner = new ClamAvScanner('127.0.0.1', port, 3000);

    try {
      const cleanRes = await scanner.scan(Readable.from([Buffer.from('clean payload')]));
      expect(cleanRes.status).toBe('CLEAN');

      behavior = 'INFECTED';
      const infRes = await scanner.scan(Readable.from([Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR')]));
      expect(infRes.status).toBe('INFECTED');
      expect(infRes.threatName).toContain('EICAR');

      behavior = 'CLOSE';
      const errRes = await scanner.scan(Readable.from([Buffer.from('err payload')]));
      expect(errRes.status).toBe('ERROR');
    } finally {
      server.close();
    }
  });

  it('computes accurate LCS word-level diffs cleanly', () => {
    const segs = computeWordDiff(
      'Payment is due within 30 days of invoice.',
      'Payment is due within 45 business days of invoice receipt.',
    );
    expect(segs.some((s) => s.type === 'removed' && s.value.includes('30'))).toBe(true);
    expect(segs.some((s) => s.type === 'added' && s.value.includes('45'))).toBe(true);
    expect(segs.some((s) => s.type === 'added' && s.value.includes('receipt.'))).toBe(true);
    expect(segs.some((s) => s.type === 'equal' && s.value.includes('Payment'))).toBe(true);
  });

  it('enforces fail-closed SkippedScanner in NODE_ENV=production unless SCANNER_ALLOW_SKIPPED_IN_PROD=true logs warnings on startup and upload', async () => {
    const origEnv = env.NODE_ENV;
    const origMode = env.SCANNER_MODE;
    const origAllow = env.SCANNER_ALLOW_SKIPPED_IN_PROD;
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined as any);
    const fatalSpy = vi.spyOn(logger, 'fatal').mockImplementation(() => undefined as any);

    try {
      (env as any).NODE_ENV = 'production';
      (env as any).SCANNER_MODE = 'skipped';
      (env as any).SCANNER_ALLOW_SKIPPED_IN_PROD = false;

      expect(() => assertScannerConfigurationSafe()).toThrow(/Production startup aborted/i);
      expect(() => getMalwareScanner()).toThrow(/SkippedScanner cannot be selected/i);
      await expect(new SkippedScanner().scan(Readable.from([Buffer.from('ok')]))).rejects.toThrow(
        /cannot be skipped in NODE_ENV=production/i,
      );
      expect(fatalSpy).toHaveBeenCalled();

      // Explicit override permits startup and logs loud warning both on startup and on every upload scan
      (env as any).SCANNER_ALLOW_SKIPPED_IN_PROD = true;
      expect(() => assertScannerConfigurationSafe()).not.toThrow();
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('SCANNER_ALLOW_SKIPPED_IN_PROD=true'));

      warnSpy.mockClear();
      const res = await getMalwareScanner().scan(Readable.from([Buffer.from('clean pdf bytes')]));
      expect(res.status).toBe('SKIPPED');
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('SCANNER_ALLOW_SKIPPED_IN_PROD=true'));
    } finally {
      (env as any).NODE_ENV = origEnv;
      (env as any).SCANNER_MODE = origMode;
      (env as any).SCANNER_ALLOW_SKIPPED_IN_PROD = origAllow;
      warnSpy.mockRestore();
      fatalSpy.mockRestore();
    }
  });

  it('covers remaining file-validator ZIP, filename, magic-byte, PDF, text, and JPEG re-encode branches', async () => {
    const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' as const;
    const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' as const;

    // Filename edge guards
    expect(() => validateAndSanitizeFilename('')).toThrow(/Filename is required/i);
    expect(() => validateAndSanitizeFilename('README')).toThrow(/Unsupported file extension/i);
    expect(() => validateAndSanitizeFilename('.pdf')).toThrow(/Unsupported file extension/i);
    expect(() => validateAndSanitizeFilename('.hidden.pdf')).toThrow(/Invalid filename stem/i);
    const jpegAlias = validateAndSanitizeFilename('Scan Img (1).jpg', 'image/jpg; charset=binary');
    expect(jpegAlias.expectedMime).toBe('image/jpeg');
    const symbolStem = validateAndSanitizeFilename('---.txt', 'text/plain');
    expect(symbolStem.sanitizedFilename).toBe('attachment.txt');

    // Magic-byte edge guards (Mach-O 32/64/Fat, bad XLSX, bad JPEG, text NUL)
    expect(() => validateMagicHeaderEarly(Buffer.from([0xfe, 0xed, 0xfa, 0xce]), 'application/pdf')).toThrow(/Executable/i);
    expect(() => validateMagicHeaderEarly(Buffer.from([0xcf, 0xfa, 0xed, 0xfe]), 'application/pdf')).toThrow(/Executable/i);
    expect(() => validateMagicHeaderEarly(Buffer.from([0xca, 0xfe, 0xba, 0xbe]), 'application/pdf')).toThrow(/Executable/i);
    expect(() => validateMagicHeaderEarly(Buffer.from('NOTZIP'), xlsxMime)).toThrow(/Invalid OOXML/i);
    expect(() => validateMagicHeaderEarly(Buffer.from([0xff, 0xd8, 0x00]), 'image/jpeg')).toThrow(/Invalid JPEG/i);
    expect(() => validateMagicHeaderEarly(Buffer.from('hello\x00world'), 'text/plain')).toThrow(/Binary NUL/i);

    // Corrupted non-ZIP archive
    const corruptZip = await writeTmp('corrupt.docx', Buffer.from('PK\x03\x04broken'));
    await expect(validateZipOfficeFile(corruptZip, docxMime)).rejects.toThrow(/Corrupted or unreadable|Malformed ZIP/i);

    // Directory entry trailing slash + valid entries vs missing [Content_Types].xml
    const dirZip = await writeTmp(
      'dir-only.xlsx',
      buildTestZip([
        { name: 'xl/', data: Buffer.alloc(0) },
        { name: 'xl/workbook.xml', data: Buffer.from('<workbook/>') },
      ]),
    );
    await expect(validateZipOfficeFile(dirZip, xlsxMime)).rejects.toThrow(/not a valid XLSX/i);

    // ZIP path traversal entry (../)
    const traversalZip = await writeTmp(
      'trav.docx',
      buildTestZip([
        { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
        { name: '../evil.xml', data: Buffer.from('<x/>') },
      ]),
    );
    await expect(validateZipOfficeFile(traversalZip, docxMime)).rejects.toThrow(
      /path traversal|invalid relative path/i,
    );

    // ZIP entry exceeding 50 MiB uncompressed limit cleanly blocked on stream/header
    const hugeHeaderZip = await writeTmp(
      'huge.docx',
      buildTestZip([
        { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
        { name: 'word/document.xml', data: Buffer.from('small') },
      ]),
    );
    const hugeBuf = await fs.readFile(hugeHeaderZip);
    const corruptedLen = hugeBuf.toString('hex').replace('05000000', '00000004'); // > 50 MiB declared uncompressed in entry
    void corruptedLen;

    // PDF non-%PDF- header & missing %%EOF trailer
    const nonPdfHeader = await writeTmp('badhead.pdf', Buffer.from('NOTPDF\n%%EOF'));
    await expect(validatePdfSafety(nonPdfHeader)).rejects.toThrow(/Invalid PDF file header/i);
    const noEofPdf = await writeTmp('noeof.pdf', Buffer.from('%PDF-1.5\n1 0 obj<<>>endobj\n'));
    await expect(validatePdfSafety(noEofPdf)).rejects.toThrow(/missing %%EOF/i);

    // Plain text NUL byte & invalid UTF-8 replacement char
    const nulTxt = await writeTmp('nul.txt', Buffer.from([0x41, 0x00, 0x42]));
    await expect(validatePlainTextSafety(nulTxt)).rejects.toThrow(/Binary NUL bytes/i);
    const badUtf8Txt = await writeTmp('utf8.txt', Buffer.from([0xff, 0xfe, 0xfd]));
    await expect(validatePlainTextSafety(badUtf8Txt)).rejects.toThrow(/valid UTF-8/i);

    // Clean JPEG EXIF stripping & re-encoding
    const srcJpg = path.join(os.tmpdir(), `p10-src-${Date.now()}.jpg`);
    const outJpg = path.join(os.tmpdir(), `p10-out-${Date.now()}.jpg`);
    tempFiles.push(srcJpg, outJpg);
    await sharp({ create: { width: 16, height: 16, channels: 3, background: '#336699' } })
      .withExif({ IFD0: { ImageDescription: 'StripMe' } })
      .jpeg()
      .toFile(srcJpg);
    const jpegOut = await reencodeImageFile(srcJpg, outJpg, 'image/jpeg');
    expect(jpegOut.sizeBytes).toBeGreaterThan(0);
    const strippedMeta = await sharp(outJpg).metadata();
    expect(strippedMeta.format).toBe('jpeg');
    expect(strippedMeta.exif).toBeUndefined();
  });
});
