import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import yauzl from 'yauzl';
import { AppError } from '../errors/app-error.js';

export type AllowedAttachmentMime =
  | 'application/pdf'
  | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  | 'image/png'
  | 'image/jpeg'
  | 'text/plain';

export const ALLOWED_EXTENSION_TO_MIME: Record<string, AllowedAttachmentMime> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.txt': 'text/plain',
};

export const DISALLOWED_MASQUERADE_SEGMENTS = new Set([
  'exe', 'bat', 'cmd', 'com', 'msi', 'scr', 'dll', 'vbs', 'vbe', 'js', 'jse', 'mjs', 'cjs',
  'ps1', 'sh', 'bash', 'zsh', 'py', 'rb', 'pl', 'php', 'jsp', 'asp', 'aspx', 'cgi',
  'html', 'htm', 'xhtml', 'svg', 'xml', 'hta', 'jar', 'war', 'docm', 'xlsm', 'pptm',
  'dotm', 'xltm', 'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'lnk', 'reg',
  'pdf', 'docx', 'xlsx', 'png', 'jpg', 'jpeg', 'txt',
]);

// Bounded ZIP safety thresholds
export const MAX_ZIP_ENTRIES = 1000;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MiB
export const MAX_ZIP_COMPRESSION_RATIO = 100;

// Image dimension & pixel bounds
export const MAX_IMAGE_WIDTH = 8192;
export const MAX_IMAGE_HEIGHT = 8192;
export const MAX_IMAGE_PIXELS = 25_000_000;

export interface SanitizedFilenameResult {
  originalFilename: string;
  sanitizedFilename: string;
  extension: string;
  expectedMime: AllowedAttachmentMime;
}

/**
 * Validates and sanitizes an uploaded filename against path traversal, NUL/control characters,
 * bidirectional RTL overrides (U+202E), double-extension masquerades, and non-allowlisted extensions.
 */
export function validateAndSanitizeFilename(
  rawFilename: string,
  claimedMime?: string,
): SanitizedFilenameResult {
  if (!rawFilename || typeof rawFilename !== 'string') {
    throw new AppError('Filename is required.', 400, 'INVALID_FILENAME');
  }

  // Reject NUL, control characters, path separators, traversal sequences, or bidi/RTL overrides
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(rawFilename)) {
    throw new AppError('Filename contains invalid control characters.', 400, 'INVALID_FILENAME');
  }
  if (/[\u202A-\u202E\u2066-\u2069]/.test(rawFilename)) {
    throw new AppError('Filename contains prohibited bidirectional control characters.', 400, 'INVALID_FILENAME');
  }
  if (rawFilename.includes('..') || rawFilename.includes('/') || rawFilename.includes('\\')) {
    throw new AppError('Filename contains prohibited path traversal characters.', 400, 'INVALID_FILENAME');
  }

  const trimmed = rawFilename.trim();
  const ext = path.extname(trimmed).toLowerCase();
  const expectedMime = ALLOWED_EXTENSION_TO_MIME[ext];
  if (!expectedMime) {
    throw new AppError(
      `Unsupported file extension '${ext || '(none)'}'. Allowed types: PDF, DOCX, XLSX, PNG, JPEG, TXT.`,
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    );
  }

  // Reject SVG / HTML / executable MIME even if extension was renamed
  const normalizedClaimed = (claimedMime || '').split(';')[0].trim().toLowerCase();
  if (
    normalizedClaimed &&
    normalizedClaimed !== 'application/octet-stream' &&
    normalizedClaimed !== expectedMime &&
    !(expectedMime === 'image/jpeg' && normalizedClaimed === 'image/jpg')
  ) {
    throw new AppError(
      `Declared Content-Type '${normalizedClaimed}' does not match file extension '${ext}'.`,
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    );
  }

  // Double-extension check (e.g. "report.pdf.exe", "evil.exe.pdf", "doc.html.txt")
  const stem = trimmed.slice(0, trimmed.length - ext.length);
  if (!stem || stem.startsWith('.')) {
    throw new AppError('Invalid filename stem.', 400, 'INVALID_FILENAME');
  }
  const stemSegments = stem.split('.');
  if (stemSegments.length > 1) {
    for (let i = 1; i < stemSegments.length; i++) {
      const seg = stemSegments[i].trim().toLowerCase();
      if (DISALLOWED_MASQUERADE_SEGMENTS.has(seg)) {
        throw new AppError(
          `Suspicious double extension detected ('.${seg}${ext}').`,
          400,
          'INVALID_FILENAME',
        );
      }
    }
  }

  const safeStem = stem
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '') || 'attachment';
  const maxStemLen = Math.max(120 - ext.length, 16);
  const sanitizedFilename = `${safeStem.slice(0, maxStemLen)}${ext}`;

  return {
    originalFilename: trimmed.slice(0, 255),
    sanitizedFilename,
    extension: ext,
    expectedMime,
  };
}

/**
 * Early streaming magic-byte check on the first chunk (<= 4 KiB).
 * Fails fast before reading large malicious payloads.
 */
export function validateMagicHeaderEarly(
  firstChunk: Buffer,
  expectedMime: AllowedAttachmentMime,
): void {
  if (firstChunk.length === 0) {
    throw new AppError('Empty files are not allowed.', 400, 'EMPTY_FILE');
  }

  // Always reject binary executables immediately (MZ/PE, ELF, Mach-O, Shebang, Legacy CFBF encrypted Office)
  if (firstChunk.length >= 2 && firstChunk[0] === 0x4d && firstChunk[1] === 0x5a) {
    throw new AppError('Executable files are strictly prohibited.', 415, 'UNSUPPORTED_MEDIA_TYPE');
  }
  if (
    firstChunk.length >= 4 &&
    firstChunk[0] === 0x7f &&
    firstChunk[1] === 0x45 &&
    firstChunk[2] === 0x4c &&
    firstChunk[3] === 0x46
  ) {
    throw new AppError('Executable files are strictly prohibited.', 415, 'UNSUPPORTED_MEDIA_TYPE');
  }
  if (
    firstChunk.length >= 4 &&
    ((firstChunk[0] === 0xfe && firstChunk[1] === 0xed && firstChunk[2] === 0xfa) ||
      (firstChunk[0] === 0xcf && firstChunk[1] === 0xfa && firstChunk[2] === 0xed) ||
      (firstChunk[0] === 0xca && firstChunk[1] === 0xfe && firstChunk[2] === 0xba && firstChunk[3] === 0xbe))
  ) {
    throw new AppError('Executable files are strictly prohibited.', 415, 'UNSUPPORTED_MEDIA_TYPE');
  }
  if (
    firstChunk.length >= 8 &&
    firstChunk[0] === 0xd0 &&
    firstChunk[1] === 0xcf &&
    firstChunk[2] === 0x11 &&
    firstChunk[3] === 0xe0
  ) {
    throw new AppError(
      'Encrypted or legacy binary OLE documents are not permitted.',
      422,
      'UNSAFE_OFFICE_DOCUMENT',
    );
  }

  if (expectedMime === 'application/pdf') {
    const head = firstChunk.subarray(0, 16).toString('latin1');
    if (!head.startsWith('%PDF-')) {
      throw new AppError('Invalid PDF header (expected %PDF- magic bytes).', 415, 'INVALID_FILE_SIGNATURE');
    }
    return;
  }

  if (
    expectedMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    expectedMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    if (
      firstChunk.length < 4 ||
      firstChunk[0] !== 0x50 ||
      firstChunk[1] !== 0x4b ||
      firstChunk[2] !== 0x03 ||
      firstChunk[3] !== 0x04
    ) {
      throw new AppError('Invalid OOXML document header (expected ZIP PK magic bytes).', 415, 'INVALID_FILE_SIGNATURE');
    }
    return;
  }

  if (expectedMime === 'image/png') {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (firstChunk.length < 8 || !firstChunk.subarray(0, 8).equals(pngSig)) {
      throw new AppError('Invalid PNG header signature.', 415, 'INVALID_FILE_SIGNATURE');
    }
    return;
  }

  if (expectedMime === 'image/jpeg') {
    if (firstChunk.length < 3 || firstChunk[0] !== 0xff || firstChunk[1] !== 0xd8 || firstChunk[2] !== 0xff) {
      throw new AppError('Invalid JPEG header signature.', 415, 'INVALID_FILE_SIGNATURE');
    }
    return;
  }

  if (expectedMime === 'text/plain') {
    if (firstChunk.includes(0x00)) {
      throw new AppError('Binary NUL bytes are not allowed in text files.', 415, 'INVALID_FILE_SIGNATURE');
    }
    const sample = firstChunk.toString('utf8').trimStart().toLowerCase();
    if (
      sample.startsWith('<svg') ||
      sample.startsWith('<!doctype html') ||
      sample.startsWith('<html') ||
      sample.includes('<script')
    ) {
      throw new AppError('HTML and SVG scripts are not permitted.', 415, 'UNSUPPORTED_MEDIA_TYPE');
    }
  }
}

/**
 * Validates OOXML ZIP archives (`docx` / `xlsx`) using streaming entry inspection (`yauzl`):
 * - Entry count <= 1000
 * - Total uncompressed bytes <= 50 MiB
 * - Compression ratio <= 100:1 for payloads > 1 MiB
 * - Rejects `vbaProject.bin`, OLE embeddings, ActiveX, EncryptionInfo, XXE DOCTYPE, and external `.rels`.
 */
export function validateZipOfficeFile(
  filePath: string,
  expectedMime:
    | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err: Error, zipfile?: yauzl.ZipFile) => {
      if (settled) return;
      settled = true;
      try {
        zipfile?.close();
      } catch {
        // Ignore close errors
      }
      reject(err);
    };

    yauzl.open(filePath, { lazyEntries: true, decodeStrings: true }, (openErr, zipfile) => {
      if (openErr || !zipfile) {
        return fail(new AppError('Corrupted or unreadable Office ZIP container.', 422, 'INVALID_OFFICE_DOCUMENT'));
      }

      let entryCount = 0;
      let totalActualUncompressed = 0;
      let hasContentTypes = false;
      let hasExpectedRootDir = false;
      const expectedRootPrefix = expectedMime.includes('wordprocessingml') ? 'word/' : 'xl/';

      zipfile.on('error', (err) => {
        fail(new AppError(`Malformed ZIP structure: ${err.message}`, 422, 'INVALID_OFFICE_DOCUMENT'), zipfile);
      });

      zipfile.on('entry', (entry) => {
        entryCount += 1;
        if (entryCount > MAX_ZIP_ENTRIES) {
          return fail(
            new AppError(`ZIP archive exceeds maximum allowed entry count (${MAX_ZIP_ENTRIES}).`, 422, 'ZIP_BOMB_DETECTED'),
            zipfile,
          );
        }

        const normalizedName = entry.fileName.replace(/\\/g, '/');
        const lowerName = normalizedName.toLowerCase();

        if (normalizedName.startsWith('/') || normalizedName.includes('..')) {
          return fail(new AppError('ZIP archive contains unsafe entry path traversal.', 422, 'ZIP_PATH_TRAVERSAL'), zipfile);
        }

        if (
          lowerName.endsWith('vbaproject.bin') ||
          lowerName.includes('activex/') ||
          lowerName.includes('embeddings/') ||
          lowerName.includes('oleobject') ||
          lowerName.includes('encryptioninfo') ||
          lowerName.includes('encryptedpackage')
        ) {
          return fail(
            new AppError('Macro-enabled, encrypted, or OLE-embedded Office files are prohibited.', 422, 'UNSAFE_OFFICE_DOCUMENT'),
            zipfile,
          );
        }

        if (lowerName === '[content_types].xml') hasContentTypes = true;
        if (lowerName.startsWith(expectedRootPrefix)) hasExpectedRootDir = true;

        if (entry.uncompressedSize > MAX_ZIP_UNCOMPRESSED_BYTES) {
          return fail(new AppError('Archive entry exceeds 50 MiB uncompressed limit.', 422, 'ZIP_BOMB_DETECTED'), zipfile);
        }

        if (
          entry.compressedSize > 0 &&
          entry.uncompressedSize / entry.compressedSize > MAX_ZIP_COMPRESSION_RATIO &&
          entry.uncompressedSize > 1024 * 1024
        ) {
          return fail(new AppError('Suspicious ZIP compression ratio detected (possible zip bomb).', 422, 'ZIP_BOMB_DETECTED'), zipfile);
        }

        if (/\/$/.test(entry.fileName)) {
          zipfile.readEntry();
          return;
        }

        zipfile.openReadStream(entry, (streamErr, readStream) => {
          if (streamErr || !readStream) {
            return fail(
              new AppError('Unable to read Office archive entry (possibly encrypted).', 422, 'UNSAFE_OFFICE_DOCUMENT'),
              zipfile,
            );
          }

          const isXmlOrRels = lowerName.endsWith('.xml') || lowerName.endsWith('.rels');
          const inspectBuffers: Buffer[] = [];
          let inspectBytes = 0;
          let entryActualBytes = 0;

          readStream.on('data', (chunk: Buffer) => {
            entryActualBytes += chunk.length;
            totalActualUncompressed += chunk.length;

            if (totalActualUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
              readStream.destroy();
              return fail(
                new AppError('Decompressed Office archive exceeds 50 MiB limit (zip bomb blocked).', 422, 'ZIP_BOMB_DETECTED'),
                zipfile,
              );
            }
            if (entry.uncompressedSize > 0 && entryActualBytes > entry.uncompressedSize * 2 + 65536) {
              readStream.destroy();
              return fail(new AppError('ZIP uncompressed size mismatch (zip bomb blocked).', 422, 'ZIP_BOMB_DETECTED'), zipfile);
            }

            if (isXmlOrRels && inspectBytes < 512 * 1024) {
              inspectBuffers.push(chunk);
              inspectBytes += chunk.length;
            }
          });

          readStream.once('error', (err) => {
            fail(new AppError(`Error reading archive entry: ${err.message}`, 422, 'INVALID_OFFICE_DOCUMENT'), zipfile);
          });

          readStream.once('end', () => {
            if (settled) return;
            if (isXmlOrRels) {
              const xmlText = Buffer.concat(inspectBuffers).toString('utf8');
              if (/<!DOCTYPE|<!ENTITY/i.test(xmlText)) {
                return fail(
                  new AppError('XML archive entry contains prohibited DOCTYPE/ENTITY declarations.', 422, 'UNSAFE_OFFICE_DOCUMENT'),
                  zipfile,
                );
              }
              if (lowerName.endsWith('.rels')) {
                if (/TargetMode\s*=\s*["']External["']/i.test(xmlText)) {
                  return fail(
                    new AppError('External relationships inside Office documents are prohibited.', 422, 'UNSAFE_OFFICE_DOCUMENT'),
                    zipfile,
                  );
                }
              }
            }
            zipfile.readEntry();
          });
        });
      });

      zipfile.once('end', () => {
        if (settled) return;
        if (!hasContentTypes || !hasExpectedRootDir) {
          return fail(
            new AppError(
              `File is not a valid ${expectedMime.includes('wordprocessingml') ? 'DOCX' : 'XLSX'} OOXML document.`,
              415,
              'INVALID_FILE_SIGNATURE',
            ),
            zipfile,
          );
        }
        settled = true;
        resolve();
      });

      zipfile.readEntry();
    });
  });
}

/**
 * Bounded PDF safety check (uncompressed object streams/markers only; see SECURITY docs for nested compressed /ObjStm note).
 * Rejects encrypted PDFs (`/Encrypt`) and active content (`/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/RichMedia`).
 */
export async function validatePdfSafety(filePath: string): Promise<void> {
  const buf = await fs.readFile(filePath);
  const latin = buf.toString('latin1');
  if (!latin.startsWith('%PDF-')) {
    throw new AppError('Invalid PDF file header.', 415, 'INVALID_FILE_SIGNATURE');
  }
  if (!latin.includes('%%EOF')) {
    throw new AppError('Truncated or invalid PDF (missing %%EOF trailer).', 422, 'INVALID_PDF');
  }
  if (/\/Encrypt\b/.test(latin)) {
    throw new AppError('Password-protected or encrypted PDFs are not allowed.', 422, 'ENCRYPTED_PDF_REJECTED');
  }
  if (/\/(?:JavaScript|JS|Launch|EmbeddedFiles?|RichMedia)\b/.test(latin)) {
    throw new AppError(
      'PDF contains active scripts, launch actions, or embedded files and was rejected.',
      422,
      'UNSAFE_PDF_ACTIVE_CONTENT',
    );
  }
}

/**
 * Validates UTF-8 plain text files (no NUL bytes, no embedded HTML/SVG script payloads).
 */
export async function validatePlainTextSafety(filePath: string): Promise<void> {
  const buf = await fs.readFile(filePath);
  if (buf.includes(0x00)) {
    throw new AppError('Binary NUL bytes are not allowed in text files.', 415, 'INVALID_FILE_SIGNATURE');
  }
  const text = buf.toString('utf8');
  if (text.includes('\uFFFD')) {
    // Reject obvious invalid multi-byte binary masquerading as text
    throw new AppError('Text attachment must be valid UTF-8.', 415, 'INVALID_FILE_SIGNATURE');
  }
  const lower = text.toLowerCase();
  if (/<script\b|<!doctype\s+html|<html\b|<svg\b/i.test(lower)) {
    throw new AppError('HTML or SVG markup is prohibited inside text attachments.', 415, 'UNSUPPORTED_MEDIA_TYPE');
  }
}

/**
 * Decodes PNG/JPEG with Sharp, verifies safe pixel/dimension bounds (<= 8192x8192, <= 25M pixels),
 * and re-encodes stripping all EXIF/XMP/IPTC/comment metadata to neutralize polyglots.
 */
export async function reencodeImageFile(
  inputPath: string,
  outputPath: string,
  expectedMime: 'image/png' | 'image/jpeg',
): Promise<{ sizeBytes: number }> {
  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(inputPath, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: 'error',
    }).metadata();
  } catch {
    throw new AppError('Invalid or corrupted image file.', 415, 'INVALID_IMAGE');
  }

  if (!metadata.width || !metadata.height) {
    throw new AppError('Image dimensions could not be verified.', 422, 'INVALID_IMAGE');
  }
  if (
    metadata.width > MAX_IMAGE_WIDTH ||
    metadata.height > MAX_IMAGE_HEIGHT ||
    metadata.width * metadata.height > MAX_IMAGE_PIXELS
  ) {
    throw new AppError(
      `Image dimensions exceed maximum allowed (${MAX_IMAGE_WIDTH}x${MAX_IMAGE_HEIGHT}, 25MP).`,
      422,
      'IMAGE_DIMENSIONS_EXCEEDED',
    );
  }

  const expectedSharpFmt = expectedMime === 'image/png' ? 'png' : 'jpeg';
  if (metadata.format !== expectedSharpFmt) {
    throw new AppError(
      `Image contents (${metadata.format}) do not match declared type (${expectedMime}).`,
      415,
      'INVALID_FILE_SIGNATURE',
    );
  }

  const pipeline = sharp(inputPath, {
    limitInputPixels: MAX_IMAGE_PIXELS,
    failOn: 'error',
  }).rotate(); // normalize orientation without keeping EXIF metadata

  if (expectedMime === 'image/png') {
    await pipeline.png({ compressionLevel: 9 }).toFile(outputPath);
  } else {
    await pipeline.jpeg({ quality: 92, mozjpeg: false }).toFile(outputPath);
  }

  const stat = await fs.stat(outputPath);
  return { sizeBytes: stat.size };
}
