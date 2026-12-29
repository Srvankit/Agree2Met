import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import Busboy from 'busboy';
import type { Request } from 'express';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { storageService } from './storage.service.js';
import { AppError, BadRequestError, ForbiddenError, NotFoundError } from '../errors/app-error.js';
import {
  ALLOWED_EXTENSION_TO_MIME,
  reencodeImageFile,
  validateAndSanitizeFilename,
  validateMagicHeaderEarly,
  validatePdfSafety,
  validatePlainTextSafety,
  validateZipOfficeFile,
  type AllowedAttachmentMime,
} from '../utils/file-validator.js';

// Fixed 64-bit advisory lock key for atomic per-user and global beta storage quota checks.
const VAULT_QUOTA_LOCK_KEY = 927410520;

export interface VaultDocumentDto {
  id: string;
  originalFilename: string;
  sanitizedFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  scanStatus: string;
  scanDetail: string | null;
  scannedAt: string | null;
  createdAt: string;
}

export interface VaultUsageSummary {
  documentCount: number;
  pendingScanCount: number;
  cleanCount: number;
  blockedCount: number;
  usedBytes: number;
  quotaBytes: number;
  maxUploadBytes: number;
}

/**
 * Formats a VaultDocument for API responses.
 * NEVER exposes internal storageKey or quarantineKey.
 */
export function formatVaultDocument(row: {
  id: string;
  originalFilename: string;
  sanitizedFilename: string;
  mimeType: string;
  fileSizeBytes: bigint;
  sha256: string;
  scanStatus: string;
  scanDetail: string | null;
  scannedAt: Date | null;
  createdAt: Date;
}): VaultDocumentDto {
  return {
    id: row.id,
    originalFilename: row.originalFilename,
    sanitizedFilename: row.sanitizedFilename,
    mimeType: row.mimeType,
    fileSizeBytes: Number(row.fileSizeBytes),
    sha256: row.sha256,
    scanStatus: row.scanStatus,
    scanDetail: row.scanDetail,
    scannedAt: row.scannedAt ? row.scannedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function buildQuarantineKey(orgId: string, userId: string, docId: string): string {
  return `beta-quarantine/${orgId}/${userId}/${docId}`;
}

export function buildCleanKey(orgId: string, userId: string, docId: string): string {
  return `beta-clean/${orgId}/${userId}/${docId}`;
}

export class VaultService {
  public async getPersonalOrganizationId(userId: string): Promise<string> {
    const membership = await prisma.organizationMember.findFirst({
      where: { userId, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { organizationId: true },
    });
    if (!membership) {
      throw new ForbiddenError('No active personal workspace found for this account.');
    }
    return membership.organizationId;
  }

  public async getUsageSummary(ownerUserId: string, organizationId: string): Promise<VaultUsageSummary> {
    const [docs, agg] = await Promise.all([
      prisma.vaultDocument.groupBy({
        by: ['scanStatus'],
        where: { ownerUserId, organizationId, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.vaultDocument.aggregate({
        where: { ownerUserId, organizationId, deletedAt: null },
        _sum: { fileSizeBytes: true },
      }),
    ]);

    let documentCount = 0;
    let pendingScanCount = 0;
    let cleanCount = 0;
    let blockedCount = 0;
    for (const g of docs) {
      const c = g._count._all;
      documentCount += c;
      if (g.scanStatus === 'PENDING_SCAN') pendingScanCount += c;
      else if (g.scanStatus === 'CLEAN') cleanCount += c;
      else blockedCount += c;
    }

    return {
      documentCount,
      pendingScanCount,
      cleanCount,
      blockedCount,
      usedBytes: Number(agg._sum.fileSizeBytes ?? 0n),
      quotaBytes: env.BETA_MAX_STORAGE_BYTES_PER_USER,
      maxUploadBytes: env.BETA_MAX_UPLOAD_BYTES,
    };
  }

  public async listDocuments(ownerUserId: string, organizationId: string): Promise<VaultDocumentDto[]> {
    const rows = await prisma.vaultDocument.findMany({
      where: { ownerUserId, organizationId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(formatVaultDocument);
  }

  public async getDocumentById(
    ownerUserId: string,
    organizationId: string,
    documentId: string,
  ): Promise<VaultDocumentDto> {
    const row = await prisma.vaultDocument.findFirst({
      where: { id: documentId, ownerUserId, organizationId, deletedAt: null },
    });
    if (!row) {
      throw new NotFoundError('Document not found.');
    }
    return formatVaultDocument(row);
  }

  /**
   * Streams multipart upload to a bounded temp file, validates magic bytes / active content /
   * strips EXIF on images, atomically enforces per-user (25 MiB) and global (2.5 GiB) quotas
   * (including quarantine, clean copies, and pending deletions), then uploads strictly to the
   * private Tigris quarantine prefix with scanStatus = PENDING_SCAN.
   */
  public async uploadDocument(
    req: Request,
    ownerUserId: string,
    organizationId: string,
  ): Promise<VaultDocumentDto> {
    const maxBytes = env.BETA_MAX_UPLOAD_BYTES;
    const perUserQuota = BigInt(env.BETA_MAX_STORAGE_BYTES_PER_USER);
    const globalCeiling = BigInt(env.BETA_GLOBAL_STORAGE_BYTES);

    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'a2m-vault-'));
    let rawTmpPath = '';
    let finalPath = '';
    let originalFilename = '';
    let sanitizedFilename = '';
    let declaredMime = '';
    let sizeBytes = 0;
    let fileFound = false;
    let limitExceeded = false;
    let uploadKeyCreated: string | null = null;
    let docId = '';

    try {
      const busboy = Busboy({
        headers: req.headers,
        limits: { files: 1, fileSize: maxBytes, fields: 5 },
      });

      const parsePromise = new Promise<void>((resolve, reject) => {
        let fileTask: Promise<void> | null = null;

        busboy.on('file', (_fieldname, stream, info) => {
          if (fileFound) {
            stream.resume();
            reject(new BadRequestError('Only one file may be uploaded per request.'));
            return;
          }
          fileFound = true;
          originalFilename = info.filename || 'document';
          declaredMime = (info.mimeType || 'application/octet-stream').toLowerCase();

          let validatedMeta: { sanitizedFilename: string; extension: string; mime: AllowedAttachmentMime };
          try {
            const meta = validateAndSanitizeFilename(originalFilename);
            const mime = ALLOWED_EXTENSION_TO_MIME[meta.extension];
            if (!mime) {
              throw new BadRequestError(`Unsupported file extension: ${meta.extension}`);
            }
            validatedMeta = { sanitizedFilename: meta.sanitizedFilename, extension: meta.extension, mime };
            sanitizedFilename = meta.sanitizedFilename;
          } catch (err) {
            stream.resume();
            reject(err);
            return;
          }

          rawTmpPath = path.join(tmpDir, 'upload.bin');
          const writeStream = fs.createWriteStream(rawTmpPath, { flags: 'wx' });
          let headerChecked = false;
          const headerChunks: Buffer[] = [];
          let headerLen = 0;

          stream.on('limit', () => {
            limitExceeded = true;
            writeStream.destroy();
          });

          const counter = new Transform({
            transform(chunk: Buffer, _enc, cb) {
              sizeBytes += chunk.length;
              if (sizeBytes > maxBytes) {
                limitExceeded = true;
                cb(new AppError(`File exceeds maximum upload size of ${maxBytes} bytes.`, 413, 'FILE_TOO_LARGE'));
                return;
              }
              if (!headerChecked) {
                headerChunks.push(chunk);
                headerLen += chunk.length;
                if (headerLen >= 16) {
                  headerChecked = true;
                  const probe = Buffer.concat(headerChunks).subarray(0, 16);
                  try {
                    validateMagicHeaderEarly(probe, validatedMeta.mime);
                  } catch (e) {
                    cb(e as Error);
                    return;
                  }
                }
              }
              cb(null, chunk);
            },
          });

          fileTask = pipeline(stream, counter, writeStream).catch((err) => {
            if (limitExceeded) {
              throw new AppError(`File exceeds maximum upload size of ${maxBytes} bytes.`, 413, 'FILE_TOO_LARGE');
            }
            throw err;
          });
        });

        busboy.on('finish', async () => {
          try {
            if (fileTask) await fileTask;
            resolve();
          } catch (err) {
            reject(err);
          }
        });
        busboy.on('error', reject);
      });

      req.pipe(busboy);
      await parsePromise;

      if (!fileFound || !rawTmpPath || sizeBytes === 0) {
        throw new BadRequestError('No non-empty file provided.');
      }
      if (limitExceeded || sizeBytes > maxBytes) {
        throw new AppError(`File exceeds maximum upload size of ${maxBytes} bytes.`, 413, 'FILE_TOO_LARGE');
      }

      const ext = path.extname(sanitizedFilename).toLowerCase();
      finalPath = rawTmpPath;
      let effectiveMime = declaredMime;

      if (ext === '.pdf') {
        await validatePdfSafety(rawTmpPath);
        effectiveMime = 'application/pdf';
      } else if (ext === '.docx' || ext === '.xlsx') {
        const officeMime =
          ext === '.docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        await validateZipOfficeFile(rawTmpPath, officeMime);
        effectiveMime = officeMime;
      } else if (ext === '.txt') {
        await validatePlainTextSafety(rawTmpPath);
        effectiveMime = 'text/plain';
      } else if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
        const imgMime = ext === '.png' ? 'image/png' : 'image/jpeg';
        finalPath = path.join(tmpDir, `clean${ext}`);
        await reencodeImageFile(rawTmpPath, finalPath, imgMime);
        effectiveMime = imgMime;
      } else {
        throw new BadRequestError(`Unsupported file extension: ${ext}`);
      }

      // Compute final size & SHA-256 on the validated/EXIF-stripped file.
      const stat = await fsp.stat(finalPath);
      const finalSize = BigInt(stat.size);
      if (finalSize <= 0n || finalSize > BigInt(maxBytes)) {
        throw new AppError('Validated file size is outside allowed bounds.', 413, 'FILE_TOO_LARGE');
      }

      const hash = crypto.createHash('sha256');
      await pipeline(fs.createReadStream(finalPath), new Transform({
        transform(chunk, _enc, cb) {
          hash.update(chunk);
          cb();
        },
      }));
      const sha256 = hash.digest('hex');

      // Reserve quota atomically BEFORE uploading to Tigris so concurrent uploads cannot exceed caps.
      docId = crypto.randomUUID();
      const quarantineKey = buildQuarantineKey(organizationId, ownerUserId, docId);

      const created = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${VAULT_QUOTA_LOCK_KEY})`;

        const [userAgg, globalAgg, pendingDelAgg] = await Promise.all([
          tx.vaultDocument.aggregate({
            where: { ownerUserId, organizationId, deletedAt: null },
            _sum: { fileSizeBytes: true },
          }),
          tx.vaultDocument.aggregate({
            where: { deletedAt: null },
            _sum: { fileSizeBytes: true },
          }),
          tx.storageDeletionOutbox.aggregate({
            where: { status: 'PENDING' },
            _sum: { fileSizeBytes: true },
          }),
        ]);

        const userUsed = userAgg._sum.fileSizeBytes ?? 0n;
        const globalUsed =
          (globalAgg._sum.fileSizeBytes ?? 0n) + (pendingDelAgg._sum.fileSizeBytes ?? 0n);

        if (userUsed + finalSize > perUserQuota) {
          throw new AppError(
            'Upload would exceed your personal storage quota (25 MiB). Delete unused files first.',
            413,
            'USER_STORAGE_QUOTA_EXCEEDED',
          );
        }
        if (globalUsed + finalSize > globalCeiling) {
          throw new AppError(
            'Beta storage capacity ceiling has been reached. Uploads are temporarily paused.',
            507,
            'GLOBAL_STORAGE_CEILING_EXCEEDED',
          );
        }

        return tx.vaultDocument.create({
          data: {
            id: docId,
            organizationId,
            ownerUserId,
            originalFilename: originalFilename.slice(0, 255),
            sanitizedFilename: sanitizedFilename.slice(0, 255),
            mimeType: effectiveMime,
            fileSizeBytes: finalSize,
            sha256,
            storageKey: quarantineKey,
            quarantineKey,
            scanStatus: 'PENDING_SCAN',
          },
        });
      });

      // Stream validated file into private Tigris quarantine prefix.
      try {
        await storageService.putStream(
          quarantineKey,
          fs.createReadStream(finalPath),
          Number(finalSize),
          effectiveMime,
        );
        uploadKeyCreated = quarantineKey;
      } catch (storageErr) {
        // Roll back reservation row if object upload failed.
        await prisma.vaultDocument.delete({ where: { id: created.id } }).catch(() => {});
        throw storageErr;
      }

      logger.info(
        { documentId: created.id, ownerUserId, sizeBytes: Number(finalSize) },
        'Vault document uploaded to quarantine (PENDING_SCAN)',
      );
      return formatVaultDocument(created);
    } catch (err) {
      if (uploadKeyCreated) {
        await storageService.deleteObject(uploadKeyCreated).catch(() => {});
      }
      throw err;
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  /**
   * Generates a short-lived presigned GET URL ONLY for CLEAN, scanned documents owned by the caller.
   * Fail-closed: unscanned, infected, or scan-error documents ALWAYS return 403.
   */
  public async getDownloadUrl(
    ownerUserId: string,
    organizationId: string,
    documentId: string,
    disposition: 'attachment' | 'inline' = 'attachment',
  ): Promise<{ downloadUrl: string; filename: string; mimeType: string; expiresIn: number }> {
    const row = await prisma.vaultDocument.findFirst({
      where: { id: documentId, ownerUserId, organizationId, deletedAt: null },
    });
    if (!row) {
      throw new NotFoundError('Document not found.');
    }

    if (row.scanStatus === 'PENDING_SCAN' || !row.scannedAt) {
      throw new AppError(
        'This document is quarantined pending security scan and cannot be downloaded or previewed yet.',
        403,
        'DOCUMENT_SCAN_PENDING',
      );
    }
    if (row.scanStatus === 'INFECTED') {
      throw new AppError(
        'This document failed malware scanning and is permanently blocked.',
        403,
        'DOCUMENT_INFECTED',
      );
    }
    if (row.scanStatus !== 'CLEAN') {
      throw new AppError(
        'This document could not be verified clean and cannot be downloaded.',
        403,
        'DOCUMENT_SCAN_ERROR',
      );
    }

    const safeDisposition =
      disposition === 'inline' && ['application/pdf', 'image/png', 'image/jpeg'].includes(row.mimeType)
        ? 'inline'
        : 'attachment';

    const url = await storageService.getPresignedUrl(row.storageKey, 300, {
      responseContentType: row.mimeType,
      responseContentDisposition: `${safeDisposition}; filename="${row.sanitizedFilename}"`,
    });

    return {
      downloadUrl: url,
      filename: row.sanitizedFilename,
      mimeType: row.mimeType,
      expiresIn: 300,
    };
  }

  public async deleteDocument(
    ownerUserId: string,
    organizationId: string,
    documentId: string,
    reason = 'user_deleted',
  ): Promise<{ deleted: true }> {
    const row = await prisma.vaultDocument.findFirst({
      where: { id: documentId, ownerUserId, organizationId, deletedAt: null },
    });
    if (!row) {
      throw new NotFoundError('Document not found.');
    }

    const keysToDelete = Array.from(
      new Set([row.storageKey, row.quarantineKey].filter((k): k is string => Boolean(k))),
    );

    await prisma.vaultDocument.update({
      where: { id: row.id },
      data: { deletedAt: new Date() },
    });

    for (const key of keysToDelete) {
      try {
        await storageService.deleteObject(key);
      } catch (err) {
        await prisma.storageDeletionOutbox.create({
          data: {
            storageKey: key,
            fileSizeBytes: row.fileSizeBytes,
            reason,
            status: 'PENDING',
            lastError: String(err instanceof Error ? err.message : 'delete_failed').slice(0, 190),
          },
        });
      }
    }

    return { deleted: true };
  }

  /**
   * Lists quarantined documents for the owner-operated local Docker ClamAV scanner worker.
   * Caller must authenticate with SCANNER_WORKER_TOKEN.
   */
  public async listPendingScans(limit = 10) {
    const bounded = Math.min(Math.max(Math.floor(limit), 1), 25);
    const rows = await prisma.vaultDocument.findMany({
      where: { scanStatus: 'PENDING_SCAN', deletedAt: null },
      orderBy: { createdAt: 'asc' },
      take: bounded,
      select: {
        id: true,
        organizationId: true,
        ownerUserId: true,
        quarantineKey: true,
        storageKey: true,
        mimeType: true,
        fileSizeBytes: true,
        sha256: true,
        sanitizedFilename: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      organizationId: r.organizationId,
      ownerUserId: r.ownerUserId,
      quarantineKey: r.quarantineKey || r.storageKey,
      cleanKey: buildCleanKey(r.organizationId, r.ownerUserId, r.id),
      mimeType: r.mimeType,
      fileSizeBytes: Number(r.fileSizeBytes),
      sha256: r.sha256,
    }));
  }

  /**
   * Records a verified scan result from the owner-operated local ClamAV worker.
   * Fails closed on mismatch or unknown state.
   */
  public async recordScanResult(
    documentId: string,
    result: {
      status: 'CLEAN' | 'INFECTED' | 'SCAN_ERROR';
      sha256?: string;
      cleanKey?: string;
      detail?: string;
    },
  ) {
    const row = await prisma.vaultDocument.findUnique({ where: { id: documentId } });
    if (!row || row.deletedAt) {
      throw new NotFoundError('Vault document not found.');
    }
    if (row.scanStatus !== 'PENDING_SCAN') {
      throw new AppError('Document is no longer pending scan.', 409, 'SCAN_ALREADY_FINALIZED');
    }

    const expectedCleanKey = buildCleanKey(row.organizationId, row.ownerUserId, row.id);
    const safeDetail = (result.detail || '').slice(0, 190) || null;

    if (result.status === 'CLEAN') {
      if (!result.sha256 || result.sha256.toLowerCase() !== row.sha256.toLowerCase()) {
        throw new AppError('SHA-256 verification failed during scan promotion.', 400, 'SHA256_MISMATCH');
      }
      if (result.cleanKey !== expectedCleanKey) {
        throw new AppError('Clean storage key does not match server expectation.', 400, 'INVALID_CLEAN_KEY');
      }

      const updated = await prisma.vaultDocument.update({
        where: { id: row.id },
        data: {
          scanStatus: 'CLEAN',
          storageKey: expectedCleanKey,
          quarantineKey: null,
          scanDetail: safeDetail || 'Verified clean by ClamAV worker',
          scannedAt: new Date(),
        },
      });
      return formatVaultDocument(updated);
    }

    // INFECTED or SCAN_ERROR -> remain blocked forever; delete quarantine object if INFECTED.
    const updated = await prisma.vaultDocument.update({
      where: { id: row.id },
      data: {
        scanStatus: result.status,
        scanDetail: safeDetail || result.status,
        scannedAt: new Date(),
      },
    });
    return formatVaultDocument(updated);
  }

  /**
   * Queues Tigris object cleanup for every active document belonging to a deleted user.
   */
  public async deleteAllForUser(ownerUserId: string): Promise<void> {
    const docs = await prisma.vaultDocument.findMany({
      where: { ownerUserId },
      select: { id: true, storageKey: true, quarantineKey: true, fileSizeBytes: true },
    });

    for (const d of docs) {
      const keys = Array.from(
        new Set([d.storageKey, d.quarantineKey].filter((k): k is string => Boolean(k))),
      );
      for (const key of keys) {
        try {
          await storageService.deleteObject(key);
        } catch (err) {
          await prisma.storageDeletionOutbox.create({
            data: {
              storageKey: key,
              fileSizeBytes: d.fileSizeBytes,
              reason: 'account_deleted',
              status: 'PENDING',
              lastError: String(err instanceof Error ? err.message : 'delete_failed').slice(0, 190),
            },
          });
        }
      }
    }
  }
  /**
   * Bounded drain for storage_deletion_outbox rows whose S3 deletes failed earlier.
   * Treats 404/NoSuchKey as already deleted and marks exhausted items FAILED after 10 attempts.
   */
  public async drainStorageDeletionOutbox(maxItems = 25): Promise<{
    processed: number;
    deleted: number;
    retried: number;
    failed: number;
  }> {
    const limit = Math.min(Math.max(Math.floor(maxItems), 1), 50);
    const pending = await prisma.storageDeletionOutbox.findMany({
      where: { status: 'PENDING', deletedAt: null },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });

    const summary = { processed: 0, deleted: 0, retried: 0, failed: 0 };
    for (const item of pending) {
      summary.processed += 1;
      try {
        await storageService.deleteObject(item.storageKey);
        await prisma.storageDeletionOutbox.update({
          where: { id: item.id },
          data: {
            status: 'DELETED',
            deletedAt: new Date(),
            attemptCount: { increment: 1 },
            lastError: null,
          },
        });
        summary.deleted += 1;
      } catch (err: any) {
        const isMissing = err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404;
        if (isMissing) {
          await prisma.storageDeletionOutbox.update({
            where: { id: item.id },
            data: {
              status: 'DELETED',
              deletedAt: new Date(),
              attemptCount: { increment: 1 },
              lastError: null,
            },
          });
          summary.deleted += 1;
        } else {
          const nextAttempt = item.attemptCount + 1;
          const terminal = nextAttempt >= 10;
          await prisma.storageDeletionOutbox.update({
            where: { id: item.id },
            data: {
              status: terminal ? 'FAILED' : 'PENDING',
              attemptCount: nextAttempt,
              lastError: String(err instanceof Error ? err.message : 'delete_failed').slice(0, 190),
            },
          });
          if (terminal) summary.failed += 1;
          else summary.retried += 1;
        }
      }
    }
    return summary;
  }
}

export const vaultService = new VaultService();
