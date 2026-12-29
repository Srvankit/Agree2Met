import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import Busboy from 'busboy';
import { Request, Response } from 'express';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { auditService } from './audit.service.js';
import { storageService } from './storage.service.js';
import { getMalwareScanner } from './scanner.service.js';
import { isEditableStatus, AgreementStatus } from '../domain/lifecycle.js';
import {
  AppError,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../errors/app-error.js';
import {
  reencodeImageFile,
  validateAndSanitizeFilename,
  validateMagicHeaderEarly,
  validatePdfSafety,
  validatePlainTextSafety,
  validateZipOfficeFile,
} from '../utils/file-validator.js';
import { logger } from '../utils/logger.js';

export const MAX_ATTACHMENTS_PER_AGREEMENT = 20;
export const DEFAULT_STORAGE_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GiB
export const DEFAULT_PURGE_RETENTION_DAYS = 30;
export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB

export interface AttachmentDto {
  id: string;
  agreementId: string;
  agreementVersionId: string | null;
  uploadedBy: string;
  originalFilename: string;
  sanitizedFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  scanStatus: string;
  scannedAt: string | null;
  createdAt: string;
}

export class AttachmentService {
  /**
   * Maps DB attachment entity to safe DTO (explicitly omits internal storageKey).
   */
  public formatAttachment(row: any): AttachmentDto {
    return {
      id: row.id,
      agreementId: row.agreementId,
      agreementVersionId: row.agreementVersionId || null,
      uploadedBy: row.uploadedBy,
      originalFilename: row.originalFilename,
      sanitizedFilename: row.sanitizedFilename,
      mimeType: row.mimeType,
      fileSizeBytes: Number(row.fileSizeBytes),
      sha256: row.sha256,
      scanStatus: row.scanStatus,
      scannedAt: row.scannedAt ? new Date(row.scannedAt).toISOString() : null,
      createdAt: new Date(row.createdAt).toISOString(),
    };
  }

  public async getOrCreateOrgStorageSettings(organizationId: string) {
    let settings = await prisma.organizationStorageSetting.findUnique({
      where: { organizationId },
    });
    if (!settings) {
      try {
        settings = await prisma.organizationStorageSetting.upsert({
          where: { organizationId },
          update: {},
          create: {
            organizationId,
            storageQuotaBytes: BigInt(DEFAULT_STORAGE_QUOTA_BYTES),
            purgeRetentionDays: DEFAULT_PURGE_RETENTION_DAYS,
            maxUploadBytes: DEFAULT_MAX_UPLOAD_BYTES,
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          settings = await prisma.organizationStorageSetting.findUniqueOrThrow({
            where: { organizationId },
          });
        } else {
          throw err;
        }
      }
    }
    return {
      organizationId: settings.organizationId,
      storageQuotaBytes: Number(settings.storageQuotaBytes),
      purgeRetentionDays: settings.purgeRetentionDays,
      maxUploadBytes: settings.maxUploadBytes,
      updatedBy: settings.updatedBy,
      updatedAt: settings.updatedAt.toISOString(),
    };
  }

  public async updateOrgStorageSettings(
    organizationId: string,
    userId: string,
    userRole: string,
    data: { storageQuotaBytes: number; purgeRetentionDays: number; maxUploadBytes: number },
    ipAddress?: string,
  ) {
    if (userRole !== 'OWNER' && userRole !== 'ADMIN') {
      throw new ForbiddenError('Only organization owners or admins can update storage settings.');
    }

    const updated = await prisma.organizationStorageSetting.upsert({
      where: { organizationId },
      update: {
        storageQuotaBytes: BigInt(data.storageQuotaBytes),
        purgeRetentionDays: data.purgeRetentionDays,
        maxUploadBytes: data.maxUploadBytes,
        updatedBy: userId,
      },
      create: {
        organizationId,
        storageQuotaBytes: BigInt(data.storageQuotaBytes),
        purgeRetentionDays: data.purgeRetentionDays,
        maxUploadBytes: data.maxUploadBytes,
        updatedBy: userId,
      },
    });

    await prisma.activityLog.create({
      data: {
        organizationId,
        userId,
        action: 'UPDATE_ORG_STORAGE_SETTINGS',
        entityType: 'ORGANIZATION',
        entityId: organizationId,
        ipAddress,
        metadata: {
          storageQuotaBytes: data.storageQuotaBytes,
          purgeRetentionDays: data.purgeRetentionDays,
          maxUploadBytes: data.maxUploadBytes,
        },
      },
    });

    return {
      organizationId: updated.organizationId,
      storageQuotaBytes: Number(updated.storageQuotaBytes),
      purgeRetentionDays: updated.purgeRetentionDays,
      maxUploadBytes: updated.maxUploadBytes,
      updatedBy: updated.updatedBy,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  public async computeOrgStorageUsageBytes(organizationId: string, db: any = prisma): Promise<{
    usedBytes: number;
    attachmentsBytes: number;
    documentsBytes: number;
    attachmentCount: number;
    documentCount: number;
  }> {
    const [attAgg, docAgg] = await Promise.all([
      db.agreementAttachment.aggregate({
        where: { organizationId, deletedAt: null },
        _sum: { fileSizeBytes: true },
        _count: { id: true },
      }),
      db.agreementDocument.aggregate({
        where: { organizationId, status: 'READY', agreement: { deletedAt: null } },
        _sum: { fileSizeBytes: true },
        _count: { id: true },
      }),
    ]);

    const attachmentsBytes = Number(attAgg._sum.fileSizeBytes || 0);
    const documentsBytes = Number(docAgg._sum.fileSizeBytes || 0);
    return {
      usedBytes: attachmentsBytes + documentsBytes,
      attachmentsBytes,
      documentsBytes,
      attachmentCount: attAgg._count.id || 0,
      documentCount: docAgg._count.id || 0,
    };
  }

  public async getStorageUsage(organizationId: string) {
    const [settings, usage] = await Promise.all([
      this.getOrCreateOrgStorageSettings(organizationId),
      this.computeOrgStorageUsageBytes(organizationId),
    ]);
    const quotaBytes = settings.storageQuotaBytes;
    const percentUsed =
      quotaBytes > 0 ? Math.min(100, Number(((usage.usedBytes / quotaBytes) * 100).toFixed(2))) : 0;

    return {
      ...usage,
      quotaBytes,
      purgeRetentionDays: settings.purgeRetentionDays,
      maxUploadBytes: settings.maxUploadBytes,
      percentUsed,
    };
  }

  private async verifyUploadEligibility(
    organizationId: string,
    userId: string,
    userRole: string,
    agreementId: string,
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers cannot upload or modify agreement attachments.');
    }

    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: {
        id: true,
        organizationId: true,
        creatorId: true,
        status: true,
        deletedAt: true,
        title: true,
      },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    if (userRole === 'MEMBER' && agreement.creatorId !== userId) {
      throw new ForbiddenError('Members can only manage attachments on their own agreements.');
    }

    if (!isEditableStatus(agreement.status as AgreementStatus)) {
      throw new AppError(
        `Cannot modify attachments when agreement is in status '${agreement.status}'.`,
        409,
        'NOT_EDITABLE',
      );
    }

    const activeCount = await prisma.agreementAttachment.count({
      where: { agreementId, deletedAt: null },
    });
    if (activeCount >= MAX_ATTACHMENTS_PER_AGREEMENT) {
      throw new AppError(
        `Maximum of ${MAX_ATTACHMENTS_PER_AGREEMENT} active attachments per agreement reached.`,
        409,
        'ATTACHMENT_LIMIT_EXCEEDED',
      );
    }

    const [settings, usage] = await Promise.all([
      this.getOrCreateOrgStorageSettings(organizationId),
      this.computeOrgStorageUsageBytes(organizationId),
    ]);

    if (usage.usedBytes >= settings.storageQuotaBytes) {
      throw new AppError('Organization storage quota exceeded.', 409, 'QUOTA_EXCEEDED');
    }

    return { agreement, settings, usage };
  }

  /**
   * Streams multipart file upload directly through Busboy without buffering full payloads in RAM,
   * validates magic bytes early, enforces max upload & quota bounds while streaming, verifies
   * format safety, scans for malware via Scanner interface, uploads stream to S3, and persists metadata.
   */
  public async uploadFromRequest(
    req: Request,
    res: Response,
    params: {
      organizationId: string;
      userId: string;
      userRole: string;
      actorName: string;
      actorEmail: string;
      agreementId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<AttachmentDto> {
    const { settings, usage } = await this.verifyUploadEligibility(
      params.organizationId,
      params.userId,
      params.userRole,
      params.agreementId,
    );

    const contentType = req.headers['content-type'] || '';
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      throw new BadRequestError('Content-Type must be multipart/form-data.');
    }

    const contentLengthHeader = Number(req.headers['content-length'] || 0);
    // Reject obvious oversized Content-Length before streaming (allow tiny multipart envelope overhead)
    if (contentLengthHeader > settings.maxUploadBytes + 1024 * 1024) {
      throw new AppError(
        `Uploaded file exceeds organization limit of ${settings.maxUploadBytes} bytes.`,
        413,
        'PAYLOAD_TOO_LARGE',
      );
    }

    const tmpRawPath = path.join(os.tmpdir(), `a2m-up-raw-${crypto.randomUUID()}`);
    const tmpCleanPath = path.join(os.tmpdir(), `a2m-up-clean-${crypto.randomUUID()}`);
    const uploadAbort = new AbortController();
    let s3KeyCreated: string | null = null;
    let clientDisconnected = false;

    const onClose = () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        uploadAbort.abort(new Error('Client aborted upload'));
      }
    };
    req.once('aborted', onClose);
    res.once('close', onClose);

    try {
      const streamedMeta = await new Promise<{
        originalFilename: string;
        sanitizedFilename: string;
        expectedMime: string;
        extension: string;
        rawSizeBytes: number;
      }>((resolve, reject) => {
        let settled = false;
        let sawFile = false;
        let fileDonePromise: Promise<void> | null = null;

        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          try {
            req.unpipe(bb);
            req.resume();
            bb.destroy();
          } catch {
            // Ignore stream cleanup failures
          }
          reject(err);
        };

        const bb = Busboy({
          headers: req.headers,
          limits: {
            files: 1,
            fileSize: settings.maxUploadBytes,
            fields: 5,
            fieldSize: 4096,
          },
        });

        let resultMeta: any = null;

        bb.on('file', (_fieldname, fileStream, info) => {
          // Attach an error listener immediately so destroying Busboy on early validation
          // rejection never emits an unhandled 'error' event from Busboy's Multipart FileStream.
          fileStream.on('error', (streamErr: Error) => {
            if (!settled) fail(streamErr);
          });

          if (sawFile) {
            fileStream.resume();
            return fail(new BadRequestError('Only one file per upload request is allowed.'));
          }
          sawFile = true;

          let filenameResult: ReturnType<typeof validateAndSanitizeFilename>;
          try {
            filenameResult = validateAndSanitizeFilename(info.filename || '', info.mimeType);
          } catch (err) {
            fileStream.resume();
            return fail(err as Error);
          }

          let bytesReceived = 0;
          let headerChecked = false;
          let headerChunks: Buffer[] = [];
          let hitLimit = false;

          fileStream.on('limit', () => {
            hitLimit = true;
            fileStream.destroy(
              new AppError(
                `File size exceeds maximum limit of ${settings.maxUploadBytes} bytes.`,
                413,
                'PAYLOAD_TOO_LARGE',
              ),
            );
          });

          const guardTransform = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
              if (clientDisconnected) {
                return callback(new AppError('Upload aborted by client.', 499, 'CLIENT_ABORTED'));
              }
              bytesReceived += chunk.length;
              if (bytesReceived > settings.maxUploadBytes) {
                return callback(
                  new AppError(
                    `File size exceeds maximum limit of ${settings.maxUploadBytes} bytes.`,
                    413,
                    'PAYLOAD_TOO_LARGE',
                  ),
                );
              }
              if (usage.usedBytes + bytesReceived > settings.storageQuotaBytes) {
                return callback(new AppError('Organization storage quota exceeded.', 409, 'QUOTA_EXCEEDED'));
              }

              if (!headerChecked) {
                headerChunks.push(chunk);
                const joined = Buffer.concat(headerChunks);
                if (joined.length >= 16) {
                  try {
                    validateMagicHeaderEarly(joined, filenameResult.expectedMime);
                    headerChecked = true;
                    headerChunks = [];
                  } catch (err) {
                    return callback(err as Error);
                  }
                }
              }
              callback(null, chunk);
            },
            flush(callback) {
              if (bytesReceived === 0) {
                return callback(new AppError('Empty files are not allowed.', 400, 'EMPTY_FILE'));
              }
              if (!headerChecked) {
                try {
                  validateMagicHeaderEarly(Buffer.concat(headerChunks), filenameResult.expectedMime);
                  headerChecked = true;
                  headerChunks = [];
                } catch (err) {
                  return callback(err as Error);
                }
              }
              callback();
            },
          });

          const outWrite = fs.createWriteStream(tmpRawPath, { flags: 'w' });

          fileDonePromise = pipeline(fileStream, guardTransform, outWrite)
            .then(() => {
              if (hitLimit) {
                throw new AppError(
                  `File size exceeds maximum limit of ${settings.maxUploadBytes} bytes.`,
                  413,
                  'PAYLOAD_TOO_LARGE',
                );
              }
              resultMeta = {
                originalFilename: filenameResult.originalFilename,
                sanitizedFilename: filenameResult.sanitizedFilename,
                expectedMime: filenameResult.expectedMime,
                extension: filenameResult.extension,
                rawSizeBytes: bytesReceived,
              };
            })
            .catch((err) => {
              fail(err);
            });
        });

        bb.on('filesLimit', () => {
          fail(new BadRequestError('Only one file per upload request is allowed.'));
        });

        bb.on('error', (err: Error) => {
          fail(new BadRequestError(`Malformed multipart upload: ${err.message}`));
        });

        bb.on('finish', async () => {
          if (settled) return;
          if (!sawFile || !fileDonePromise) {
            return fail(new BadRequestError('No file provided in multipart payload.'));
          }
          try {
            await fileDonePromise;
            if (!settled && resultMeta) {
              settled = true;
              resolve(resultMeta);
            }
          } catch (err) {
            fail(err as Error);
          }
        });

        req.on('error', (err) => fail(new BadRequestError(`Upload stream failed: ${err.message}`)));
        req.pipe(bb);
      });

      if (clientDisconnected) {
        throw new AppError('Upload aborted by client.', 499, 'CLIENT_ABORTED');
      }

      // 1. Malware scan incoming file stream BEFORE processing/uploading.
      // In BETA_PROFILE without a co-located ClamAV daemon, quarantine fail-closed as PENDING_SCAN
      // so the owner-operated local Docker ClamAV worker scans and promotes CLEAN files out-of-band.
      const deferToLocalClamWorker = env.BETA_PROFILE && env.SCANNER_MODE !== 'clamav';
      const scanResult = deferToLocalClamWorker
        ? { status: 'PENDING_SCAN' as const, scannedAt: null as Date | null }
        : await getMalwareScanner().scan(fs.createReadStream(tmpRawPath));
      if (scanResult.status === 'INFECTED') {
        logger.warn(
          {
            organizationId: params.organizationId,
            agreementId: params.agreementId,
            threatName: (scanResult as any).threatName || 'unknown',
          },
          'Blocked infected attachment upload',
        );
        throw new AppError('Uploaded file was flagged as infected and rejected.', 422, 'INFECTED_FILE');
      }
      if (scanResult.status === 'ERROR') {
        logger.error(
          { organizationId: params.organizationId, agreementId: params.agreementId },
          'Malware scanner error blocked upload',
        );
        throw new AppError('Malware scanner unavailable; upload rejected.', 503, 'SCANNER_UNAVAILABLE');
      }

      // 2. Deep format validation & image re-encoding (strip EXIF/polyglot tails)
      let finalPath = tmpRawPath;
      let finalSizeBytes = streamedMeta.rawSizeBytes;

      if (streamedMeta.expectedMime === 'application/pdf') {
        await validatePdfSafety(tmpRawPath);
      } else if (
        streamedMeta.expectedMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        streamedMeta.expectedMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      ) {
        await validateZipOfficeFile(tmpRawPath, streamedMeta.expectedMime);
      } else if (streamedMeta.expectedMime === 'text/plain') {
        await validatePlainTextSafety(tmpRawPath);
      } else if (streamedMeta.expectedMime === 'image/png' || streamedMeta.expectedMime === 'image/jpeg') {
        const reencoded = await reencodeImageFile(tmpRawPath, tmpCleanPath, streamedMeta.expectedMime);
        finalPath = tmpCleanPath;
        finalSizeBytes = reencoded.sizeBytes;
      }

      // 3. Stream final sanitized file to compute SHA-256
      const sha256 = await this.hashFileStream(finalPath);

      // Fast pre-check duplicate before sending bytes to S3
      const existingDup = await prisma.agreementAttachment.findFirst({
        where: { agreementId: params.agreementId, sha256, deletedAt: null },
        select: { id: true },
      });
      if (existingDup) {
        throw new AppError(
          'An identical file (matching SHA-256 checksum) is already attached to this agreement.',
          409,
          'DUPLICATE_ATTACHMENT',
        );
      }

      // 4. Stream final artifact directly to private S3 bucket (quarantine prefix when pending local scan)
      const keyPrefix = deferToLocalClamWorker ? 'quarantine/attachments' : 'attachments';
      const storageKey = `${keyPrefix}/${params.organizationId}/${params.agreementId}/${crypto.randomUUID()}-${streamedMeta.sanitizedFilename}`;
      s3KeyCreated = storageKey;
      await storageService.putStream(
        storageKey,
        fs.createReadStream(finalPath),
        finalSizeBytes,
        streamedMeta.expectedMime,
        uploadAbort.signal,
      );

      // 5. Transactionally lock parent agreement row first (prevents FK ShareLock -> FOR UPDATE deadlock),
      // verify invariants, persist record, and append audit chain
      const created = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${params.agreementId}::uuid FOR UPDATE`;

        const freshAgreement = await tx.agreement.findUnique({
          where: { id: params.agreementId },
          select: { status: true, deletedAt: true },
        });
        if (!freshAgreement || freshAgreement.deletedAt !== null || !isEditableStatus(freshAgreement.status as AgreementStatus)) {
          throw new AppError('Agreement is no longer editable for attachments.', 409, 'NOT_EDITABLE');
        }

        const freshCount = await tx.agreementAttachment.count({
          where: { agreementId: params.agreementId, deletedAt: null },
        });
        if (freshCount >= MAX_ATTACHMENTS_PER_AGREEMENT) {
          throw new AppError('Maximum attachment limit reached.', 409, 'ATTACHMENT_LIMIT_EXCEEDED');
        }

        const freshUsage = await this.computeOrgStorageUsageBytes(params.organizationId, tx);
        if (freshUsage.usedBytes + finalSizeBytes > settings.storageQuotaBytes) {
          throw new AppError('Organization storage quota exceeded.', 409, 'QUOTA_EXCEEDED');
        }

        const row = await tx.agreementAttachment.create({
          data: {
            organizationId: params.organizationId,
            agreementId: params.agreementId,
            uploadedBy: params.userId,
            originalFilename: streamedMeta.originalFilename,
            sanitizedFilename: streamedMeta.sanitizedFilename,
            mimeType: streamedMeta.expectedMime,
            fileSizeBytes: BigInt(finalSizeBytes),
            sha256,
            storageKey,
            scanStatus: scanResult.status,
            scannedAt: scanResult.scannedAt,
          },
        });

        await auditService.createEvent(
          {
            agreementId: params.agreementId,
            eventType: 'ATTACHMENT_UPLOADED',
            actorType: 'USER',
            actorId: params.userId,
            actorName: params.actorName,
            actorEmail: params.actorEmail,
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
            payload: {
              attachmentId: row.id,
              sanitizedFilename: row.sanitizedFilename,
              mimeType: row.mimeType,
              fileSizeBytes: finalSizeBytes,
              sha256,
              scanStatus: scanResult.status,
            },
          },
          tx,
        );

        return row;
      }, { timeout: 15000 });

      s3KeyCreated = null; // committed cleanly, do not delete
      logger.info(
        {
          organizationId: params.organizationId,
          agreementId: params.agreementId,
          attachmentId: created.id,
          mimeType: created.mimeType,
          fileSizeBytes: Number(created.fileSizeBytes),
          scanStatus: created.scanStatus,
        },
        'Agreement attachment uploaded',
      );

      return this.formatAttachment(created);
    } catch (err: any) {
      if (s3KeyCreated) {
        await storageService.deleteObject(s3KeyCreated).catch(() => {});
      }
      if (err?.code === 'P2002') {
        throw new AppError(
          'An identical file (matching SHA-256 checksum) is already attached to this agreement.',
          409,
          'DUPLICATE_ATTACHMENT',
        );
      }
      throw err;
    } finally {
      req.removeListener('aborted', onClose);
      res.removeListener('close', onClose);
      await fsp.unlink(tmpRawPath).catch(() => {});
      await fsp.unlink(tmpCleanPath).catch(() => {});
    }
  }

  public async hashFileStream(filePath: string): Promise<string> {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    for await (const chunk of stream) {
      hash.update(chunk as Buffer);
    }
    return hash.digest('hex');
  }

  public async listAgreementAttachments(organizationId: string, agreementId: string): Promise<AttachmentDto[]> {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: { organizationId: true, deletedAt: true },
    });
    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    const rows = await prisma.agreementAttachment.findMany({
      where: { agreementId, organizationId, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => this.formatAttachment(r));
  }

  public async getAttachmentDownloadUrl(
    organizationId: string,
    userId: string,
    actorName: string,
    actorEmail: string,
    agreementId: string,
    attachmentId: string,
    disposition: 'inline' | 'attachment' = 'attachment',
    ipAddress?: string,
    userAgent?: string,
  ) {
    const attachment = await prisma.agreementAttachment.findUnique({
      where: { id: attachmentId },
      include: { agreement: { select: { deletedAt: true } } },
    });

    if (
      !attachment ||
      attachment.organizationId !== organizationId ||
      attachment.agreementId !== agreementId ||
      attachment.deletedAt !== null ||
      attachment.agreement.deletedAt !== null
    ) {
      throw new NotFoundError('Attachment not found.');
    }

    if (env.BETA_PROFILE ? attachment.scanStatus !== 'CLEAN' : attachment.scanStatus !== 'CLEAN' && attachment.scanStatus !== 'SKIPPED') {
      throw new ForbiddenError('Attachment is quarantined and cannot be downloaded.');
    }

    // Inline preview allowed for PDF, images, and plain text; force attachment for Office docs
    const effectiveDisposition =
      disposition === 'inline' &&
      (attachment.mimeType === 'application/pdf' ||
        attachment.mimeType === 'image/png' ||
        attachment.mimeType === 'image/jpeg' ||
        attachment.mimeType === 'text/plain')
        ? 'inline'
        : 'attachment';

    const url = await storageService.getPresignedUrl(attachment.storageKey, 300, {
      responseContentType: attachment.mimeType,
      responseContentDisposition: `${effectiveDisposition}; filename="${attachment.sanitizedFilename}"`,
    });

    await auditService.createEvent({
      agreementId: attachment.agreementId,
      eventType: 'ATTACHMENT_DOWNLOADED',
      actorType: 'USER',
      actorId: userId,
      actorName,
      actorEmail,
      ipAddress,
      userAgent,
      payload: {
        attachmentId: attachment.id,
        sanitizedFilename: attachment.sanitizedFilename,
        disposition: effectiveDisposition,
        sha256: attachment.sha256,
      },
    });

    return {
      downloadUrl: url,
      filename: attachment.sanitizedFilename,
      mimeType: attachment.mimeType,
      fileSizeBytes: Number(attachment.fileSizeBytes),
      sha256: attachment.sha256,
      expiresInSeconds: 300,
    };
  }

  public async downloadAttachmentForSigningParty(
    sigReq: {
      agreementId: string;
      organizationId: string;
      agreementPartyId: string;
      party: { name: string; email: string };
    },
    attachmentId: string,
    disposition: 'inline' | 'attachment' = 'attachment',
    ipAddress?: string,
    userAgent?: string,
  ) {
    const attachment = await prisma.agreementAttachment.findUnique({
      where: { id: attachmentId },
    });

    if (
      !attachment ||
      attachment.agreementId !== sigReq.agreementId ||
      attachment.organizationId !== sigReq.organizationId ||
      attachment.deletedAt !== null
    ) {
      throw new NotFoundError('Attachment not found.');
    }

    if (env.BETA_PROFILE ? attachment.scanStatus !== 'CLEAN' : attachment.scanStatus !== 'CLEAN' && attachment.scanStatus !== 'SKIPPED') {
      throw new ForbiddenError('Attachment is quarantined and unavailable.');
    }

    const effectiveDisposition =
      disposition === 'inline' &&
      (attachment.mimeType === 'application/pdf' ||
        attachment.mimeType === 'image/png' ||
        attachment.mimeType === 'image/jpeg' ||
        attachment.mimeType === 'text/plain')
        ? 'inline'
        : 'attachment';

    const downloadUrl = await storageService.getPresignedUrl(attachment.storageKey, 300, {
      responseContentType: attachment.mimeType,
      responseContentDisposition: `${effectiveDisposition}; filename="${attachment.sanitizedFilename}"`,
    });

    await auditService.createEvent({
      agreementId: sigReq.agreementId,
      eventType: 'ATTACHMENT_DOWNLOADED',
      actorType: 'PARTY',
      actorId: sigReq.agreementPartyId,
      actorName: sigReq.party.name,
      actorEmail: sigReq.party.email,
      ipAddress,
      userAgent,
      payload: {
        attachmentId: attachment.id,
        sanitizedFilename: attachment.sanitizedFilename,
        disposition: effectiveDisposition,
        sha256: attachment.sha256,
      },
    });

    return {
      downloadUrl,
      filename: attachment.sanitizedFilename,
      mimeType: attachment.mimeType,
      fileSizeBytes: Number(attachment.fileSizeBytes),
      sha256: attachment.sha256,
      expiresInSeconds: 300,
    };
  }

  public async softDeleteAttachment(
    organizationId: string,
    userId: string,
    userRole: string,
    actorName: string,
    actorEmail: string,
    agreementId: string,
    attachmentId: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers cannot delete attachments.');
    }

    const attachment = await prisma.agreementAttachment.findUnique({
      where: { id: attachmentId },
      include: { agreement: { select: { creatorId: true, status: true, deletedAt: true } } },
    });

    if (
      !attachment ||
      attachment.organizationId !== organizationId ||
      attachment.agreementId !== agreementId ||
      attachment.deletedAt !== null ||
      attachment.agreement.deletedAt !== null
    ) {
      throw new NotFoundError('Attachment not found.');
    }

    if (userRole === 'MEMBER' && attachment.agreement.creatorId !== userId) {
      throw new ForbiddenError('Members can only remove attachments from their own agreements.');
    }

    if (!isEditableStatus(attachment.agreement.status as AgreementStatus)) {
      throw new AppError(
        `Cannot delete attachments when agreement is in status '${attachment.agreement.status}'.`,
        409,
        'NOT_EDITABLE',
      );
    }

    const settings = await this.getOrCreateOrgStorageSettings(organizationId);
    const now = new Date();
    const purgeAfter = new Date(now.getTime() + settings.purgeRetentionDays * 86400_000);

    await prisma.$transaction(async (tx) => {
      await tx.agreementAttachment.update({
        where: { id: attachmentId },
        data: { deletedAt: now, purgeAfter },
      });

      await auditService.createEvent(
        {
          agreementId,
          eventType: 'ATTACHMENT_DELETED',
          actorType: 'USER',
          actorId: userId,
          actorName,
          actorEmail,
          ipAddress,
          userAgent,
          payload: {
            attachmentId,
            sanitizedFilename: attachment.sanitizedFilename,
            purgeAfter: purgeAfter.toISOString(),
          },
        },
        tx,
      );
    });

    return {
      id: attachmentId,
      deletedAt: now.toISOString(),
      purgeAfter: purgeAfter.toISOString(),
    };
  }

  /**
   * Cron worker job: permanently purges expired soft-deleted attachments from S3 and Postgres.
   */
  public async purgeExpiredDeletedAttachments(batchSize: number = 100): Promise<{ purgedCount: number }> {
    const expired = await prisma.agreementAttachment.findMany({
      where: {
        deletedAt: { not: null },
        purgeAfter: { lte: new Date() },
      },
      take: batchSize,
      orderBy: { purgeAfter: 'asc' },
    });

    let purgedCount = 0;
    for (const att of expired) {
      try {
        await storageService.deleteObject(att.storageKey);
      } catch (err: any) {
        if (err?.name !== 'NoSuchKey' && err?.$metadata?.httpStatusCode !== 404) {
          logger.error(
            { attachmentId: att.id, err: err?.message },
            'Failed deleting expired attachment object from storage; skipping DB purge',
          );
          continue;
        }
      }

      await prisma.agreementAttachment.delete({ where: { id: att.id } });
      purgedCount += 1;
    }

    return { purgedCount };
  }

  /**
   * Unified Documents Library (generated/executed PDFs + active uploaded attachments).
   */
  public async listUnifiedLibrary(
    organizationId: string,
    query: {
      page: number;
      limit: number;
      kind: 'ALL' | 'PDF' | 'ATTACHMENT';
      status?: string;
      mimeType?: string;
      search?: string;
    },
  ) {
    const searchTerm = query.search?.trim().toLowerCase() || '';

    const items: Array<{
      id: string;
      kind: 'PDF' | 'ATTACHMENT';
      agreementId: string;
      agreementTitle: string;
      referenceNumber: string;
      agreementStatus: string;
      filename: string;
      documentType: string;
      mimeType: string;
      status: string;
      fileSizeBytes: number | null;
      sha256: string | null;
      pageCount: number | null;
      versionNumber: number | null;
      createdAt: string;
    }> = [];

    if (query.kind === 'ALL' || query.kind === 'PDF') {
      const pdfWhere: any = { organizationId, agreement: { deletedAt: null } };
      if (query.status) pdfWhere.status = query.status;
      if (query.mimeType && query.mimeType !== 'application/pdf') {
        // skip PDFs when filtering specifically for another mimeType
      } else {
        if (searchTerm) {
          pdfWhere.OR = [
            { agreement: { title: { contains: searchTerm, mode: 'insensitive' } } },
            { agreement: { referenceNumber: { contains: searchTerm, mode: 'insensitive' } } },
          ];
        }
        const docs = await prisma.agreementDocument.findMany({
          where: pdfWhere,
          include: {
            agreement: { select: { id: true, title: true, referenceNumber: true, status: true } },
            agreementVersion: { select: { versionNumber: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 250,
        });
        for (const d of docs) {
          items.push({
            id: d.id,
            kind: 'PDF',
            agreementId: d.agreementId,
            agreementTitle: d.agreement.title,
            referenceNumber: d.agreement.referenceNumber,
            agreementStatus: d.agreement.status,
            filename: `${d.agreement.referenceNumber}_v${d.agreementVersion?.versionNumber || 1}.pdf`,
            documentType: d.documentType,
            mimeType: 'application/pdf',
            status: d.status,
            fileSizeBytes: d.fileSizeBytes ? Number(d.fileSizeBytes) : null,
            sha256: d.sha256 || null,
            pageCount: d.pageCount || null,
            versionNumber: d.agreementVersion?.versionNumber || null,
            createdAt: d.createdAt.toISOString(),
          });
        }
      }
    }

    if (query.kind === 'ALL' || query.kind === 'ATTACHMENT') {
      const attWhere: any = { organizationId, deletedAt: null, agreement: { deletedAt: null } };
      if (query.status) attWhere.scanStatus = query.status;
      if (query.mimeType) attWhere.mimeType = query.mimeType;
      if (searchTerm) {
        attWhere.OR = [
          { sanitizedFilename: { contains: searchTerm, mode: 'insensitive' } },
          { agreement: { title: { contains: searchTerm, mode: 'insensitive' } } },
          { agreement: { referenceNumber: { contains: searchTerm, mode: 'insensitive' } } },
        ];
      }
      const atts = await prisma.agreementAttachment.findMany({
        where: attWhere,
        include: {
          agreement: { select: { id: true, title: true, referenceNumber: true, status: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 250,
      });
      for (const a of atts) {
        items.push({
          id: a.id,
          kind: 'ATTACHMENT',
          agreementId: a.agreementId,
          agreementTitle: a.agreement.title,
          referenceNumber: a.agreement.referenceNumber,
          agreementStatus: a.agreement.status,
          filename: a.sanitizedFilename,
          documentType: 'ATTACHMENT',
          mimeType: a.mimeType,
          status: a.scanStatus,
          fileSizeBytes: Number(a.fileSizeBytes),
          sha256: a.sha256,
          pageCount: null,
          versionNumber: null,
          createdAt: a.createdAt.toISOString(),
        });
      }
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const total = items.length;
    const start = (query.page - 1) * query.limit;
    const paged = items.slice(start, start + query.limit);

    return {
      items: paged,
      pagination: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }

  /**
   * Lists agreement attachments quarantined as PENDING_SCAN for the owner-operated
   * local Docker ClamAV worker (authenticated via SCANNER_WORKER_TOKEN).
   */
  public async listPendingScans(limit = 10): Promise<
    Array<{
      id: string;
      quarantineKey: string;
      cleanKey: string;
      sha256: string;
      mimeType: string;
      fileSizeBytes: number;
    }>
  > {
    const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 25);
    const rows = await prisma.agreementAttachment.findMany({
      where: { scanStatus: 'PENDING_SCAN', deletedAt: null },
      orderBy: { createdAt: 'asc' },
      take: safeLimit,
    });
    return rows.map((row) => ({
      id: row.id,
      quarantineKey: row.storageKey,
      cleanKey: row.storageKey.startsWith('quarantine/')
        ? row.storageKey.slice('quarantine/'.length)
        : row.storageKey,
      sha256: row.sha256,
      mimeType: row.mimeType,
      fileSizeBytes: Number(row.fileSizeBytes),
    }));
  }

  /**
   * Records a fail-closed local ClamAV scan verdict for a quarantined agreement attachment.
   */
  public async recordScanResult(
    attachmentId: string,
    payload: { status: 'CLEAN' | 'INFECTED' | 'SCAN_ERROR'; sha256?: string; cleanKey?: string; detail?: string },
  ) {
    const row = await prisma.agreementAttachment.findUnique({ where: { id: attachmentId } });
    if (!row || row.deletedAt !== null) {
      throw new NotFoundError('Attachment not found.');
    }
    if (row.scanStatus !== 'PENDING_SCAN') {
      throw new AppError('Attachment is no longer pending scan.', 409, 'SCAN_ALREADY_FINALIZED');
    }

    if (payload.status === 'CLEAN') {
      if (!payload.sha256 || payload.sha256.toLowerCase() !== row.sha256.toLowerCase()) {
        throw new AppError('SHA-256 verification failed during scan promotion.', 409, 'HASH_MISMATCH');
      }
      const expectedClean = row.storageKey.startsWith('quarantine/')
        ? row.storageKey.slice('quarantine/'.length)
        : row.storageKey;
      if (payload.cleanKey && payload.cleanKey !== expectedClean) {
        throw new AppError('Clean storage key does not match server expectation.', 400, 'INVALID_CLEAN_KEY');
      }

      const updated = await prisma.agreementAttachment.update({
        where: { id: row.id },
        data: {
          storageKey: expectedClean,
          scanStatus: 'CLEAN',
          scannedAt: new Date(),
        },
      });
      return this.formatAttachment(updated);
    }

    const updated = await prisma.agreementAttachment.update({
      where: { id: row.id },
      data: {
        scanStatus: payload.status,
        scannedAt: payload.status === 'INFECTED' ? new Date() : null,
      },
    });
    return this.formatAttachment(updated);
  }
}

export const attachmentService = new AttachmentService();
