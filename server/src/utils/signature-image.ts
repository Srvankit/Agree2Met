import sharp from 'sharp';
import { BadRequestError } from '../errors/app-error.js';

export const MAX_SIGNATURE_IMAGE_BYTES = 300 * 1024; // 300 KB
export const MAX_SIGNATURE_WIDTH = 2000;
export const MAX_SIGNATURE_HEIGHT = 1000;
export const MAX_SIGNATURE_INPUT_PIXELS = 4_000_000; // Decompression-bomb guard

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function hasValidMagicBytes(buf: Buffer, mimeSubType: string): boolean {
  if (mimeSubType === 'png') {
    return buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC);
  }
  if (mimeSubType === 'jpeg' || mimeSubType === 'jpg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  return false;
}

/**
 * Validates and re-encodes a base64 PNG/JPEG signature image.
 * - Rejects non-PNG/JPEG data URLs and mismatched magic bytes (polyglot / renamed files)
 * - Enforces 300 KB size ceiling
 * - Guards against decompression bombs via pixel and dimension limits
 * - Re-encodes cleanly to PNG to strip all EXIF/XMP/comment metadata
 */
export async function validateAndSanitizeSignatureImage(dataUrl: string): Promise<Buffer> {
  if (!dataUrl || typeof dataUrl !== 'string') {
    throw new BadRequestError('Signature image data is required.');
  }

  const matches = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i);
  if (!matches) {
    throw new BadRequestError('Invalid signature image format. Must be a valid PNG or JPEG data URL.');
  }

  const claimedSubtype = matches[1].toLowerCase();
  const rawBuffer = Buffer.from(matches[2], 'base64');

  if (rawBuffer.length === 0) {
    throw new BadRequestError('Signature image data cannot be empty.');
  }

  if (rawBuffer.length > MAX_SIGNATURE_IMAGE_BYTES) {
    throw new BadRequestError('Signature image exceeds the maximum permitted size of 300 KB.');
  }

  if (!hasValidMagicBytes(rawBuffer, claimedSubtype)) {
    throw new BadRequestError('Signature file signature does not match declared PNG/JPEG format.');
  }

  try {
    const pipeline = sharp(rawBuffer, {
      limitInputPixels: MAX_SIGNATURE_INPUT_PIXELS,
      failOn: 'error',
    });

    const metadata = await pipeline.metadata();
    if (!metadata.format || !['png', 'jpeg'].includes(metadata.format)) {
      throw new BadRequestError('Unsupported signature image format. Only PNG and JPEG are allowed.');
    }

    if (
      (claimedSubtype === 'png' && metadata.format !== 'png') ||
      ((claimedSubtype === 'jpeg' || claimedSubtype === 'jpg') && metadata.format !== 'jpeg')
    ) {
      throw new BadRequestError('Signature image content does not match declared image type.');
    }

    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width < 1 ||
      metadata.height < 1 ||
      metadata.width > MAX_SIGNATURE_WIDTH ||
      metadata.height > MAX_SIGNATURE_HEIGHT
    ) {
      throw new BadRequestError(
        `Signature dimensions must be between 1x1 and ${MAX_SIGNATURE_WIDTH}x${MAX_SIGNATURE_HEIGHT} pixels.`
      );
    }

    // Re-encode strictly as clean PNG with zero metadata chunks (strips EXIF/XMP/polyglot trailing bytes)
    const cleanPngBuffer = await sharp(rawBuffer, {
      limitInputPixels: MAX_SIGNATURE_INPUT_PIXELS,
      failOn: 'error',
    })
      .png({ compressionLevel: 9 })
      .toBuffer();

    if (cleanPngBuffer.length > MAX_SIGNATURE_IMAGE_BYTES) {
      throw new BadRequestError('Processed signature image exceeds the maximum permitted size of 300 KB.');
    }

    return cleanPngBuffer;
  } catch (err: any) {
    if (err instanceof BadRequestError) {
      throw err;
    }
    throw new BadRequestError('Invalid or corrupted signature image payload.');
  }
}
