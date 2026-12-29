/**
 * Agree2Met — Document Management & PDF Generation Service
 *
 * Handles document record lifecycle, PDF rendering orchestration via BullMQ,
 * presigned download URL generation, and organization document library queries.
 */

import crypto from 'crypto';
import { prisma } from '../config/db.js';
import { storageService } from './storage.service.js';
import { auditService, canonicalStringify } from './audit.service.js';
import { enqueuePdfGeneration } from '../queues/index.js';
import { logger } from '../utils/logger.js';
import { AppError, NotFoundError, BadRequestError, ForbiddenError } from '../errors/app-error.js';
import { GeneratePdfInput, ListDocumentsQuery } from '../validators/agreement.validator.js';

export class DocumentService {
  private formatDoc(doc: any) {
    if (!doc) return doc;
    return {
      ...doc,
      fileSizeBytes: doc.fileSizeBytes != null ? Number(doc.fileSizeBytes) : null,
    };
  }

  /**
   * Requests PDF generation for an agreement version.
   * If an identical version document is already READY, returns it idempotently.
   * Otherwise enqueues a job to BullMQ and returns HTTP 202 with PENDING document.
   */
  public async requestPdfGeneration(
    organizationId: string,
    userId: string,
    userRole: string,
    agreementId: string,
    data: GeneratePdfInput,
    idempotencyKey?: string
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers do not have permission to generate PDF documents.');
    }

    // 1. Idempotency Check
    if (idempotencyKey) {
      const requestPayload = { agreementId, data, organizationId };
      const requestHash = crypto.createHash('sha256').update(canonicalStringify(requestPayload)).digest('hex');

      const existingRecord = await prisma.idempotencyKey.findUnique({
        where: { uq_org_idempotency_key: { organizationId, key: idempotencyKey } },
      });

      if (existingRecord) {
        if (existingRecord.expiresAt < new Date()) {
          await prisma.idempotencyKey.delete({ where: { id: existingRecord.id } });
        } else if (existingRecord.requestHash === requestHash) {
          return {
            document: this.formatDoc(existingRecord.responseBody),
            isReplay: true,
            status: existingRecord.responseStatus,
          };
        } else {
          throw new AppError(
            'Idempotency key has already been used with a different request payload.',
            422,
            'IDEMPOTENCY_CONFLICT'
          );
        }
      }
    }

    // 2. Fetch Agreement
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    if (userRole === 'MEMBER' && agreement.creatorId !== userId) {
      throw new ForbiddenError('Members can only generate PDFs for their own agreements.');
    }

    // 3. Resolve Version Snapshot
    let version;
    if (data.versionNumber) {
      version = await prisma.agreementVersion.findFirst({
        where: { agreementId, versionNumber: data.versionNumber },
      });
      if (!version) {
        throw new NotFoundError(`Agreement version ${data.versionNumber} not found.`);
      }
    } else {
      version = await prisma.agreementVersion.findFirst({
        where: { agreementId },
        orderBy: { versionNumber: 'desc' },
      });
      if (!version) {
        throw new NotFoundError('No snapshot versions found for this agreement.');
      }
    }

    const templateVersion = data.templateVersion || 'v1';

    // 4. Check existing document for this version and template
    const existingDoc = await prisma.agreementDocument.findUnique({
      where: {
        uq_agreement_version_doc: {
          agreementVersionId: version.id,
          documentType: 'GENERATED_PDF',
          templateVersion,
        },
      },
    });

    if (existingDoc) {
      if (existingDoc.status === 'READY') {
        return { document: this.formatDoc(existingDoc), isReplay: true, status: 200 };
      }
      if (existingDoc.status === 'PENDING' || existingDoc.status === 'PROCESSING') {
        const staleThresholdMs = 2 * 60 * 1000;
        const isStaleInline =
          Date.now() - new Date(existingDoc.createdAt).getTime() >= staleThresholdMs;
        if (!isStaleInline) {
          return { document: this.formatDoc(existingDoc), isReplay: false, status: 202 };
        }
        // Reset interrupted in-process job so it can be cleanly regenerated below.
        await prisma.agreementDocument.update({
          where: { id: existingDoc.id },
          data: {
            status: 'FAILED',
            errorCode: 'PDF_INTERRUPTED',
            errorMessage: 'Previous PDF generation was interrupted and reset for retry.',
          },
        });
        existingDoc.status = 'FAILED';
      }
      // If FAILED, we reset to PENDING and re-enqueue below
    }

    // 5. Create or Reset Document Record
    let docRecord;
    if (existingDoc && existingDoc.status === 'FAILED') {
      docRecord = await prisma.agreementDocument.update({
        where: { id: existingDoc.id },
        data: {
          status: 'PENDING',
          errorCode: null,
          errorMessage: null,
          requestedBy: userId,
          createdAt: new Date(),
        },
      });
    } else {
      docRecord = await prisma.agreementDocument.create({
        data: {
          organizationId,
          agreementId,
          agreementVersionId: version.id,
          documentType: 'GENERATED_PDF',
          status: 'PENDING',
          requestedBy: userId,
          templateVersion,
        },
      });
    }

    // 6. Enqueue BullMQ job
    try {
      await enqueuePdfGeneration(
        'generate-pdf',
        {
          documentId: docRecord.id,
          organizationId,
          agreementId,
          agreementVersionId: version.id,
          requestedBy: userId,
          templateVersion,
        },
        {
          jobId: `pdf-${docRecord.id}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
        },
      );
    } catch (queueErr) {
      if (queueErr instanceof AppError && queueErr.code === 'PDF_UNSUPPORTED_CHARACTERS') {
        throw queueErr;
      }
      logger.error({ err: queueErr, documentId: docRecord.id }, 'Failed to enqueue PDF generation job');
      await prisma.agreementDocument
        .update({
          where: { id: docRecord.id },
          data: {
            status: 'FAILED',
            errorCode: 'QUEUE_UNAVAILABLE',
            errorMessage: 'Background PDF queue is temporarily unavailable. Please retry shortly.',
          },
        })
        .catch(() => {});
      throw new AppError(
        'Document generation queue is temporarily unavailable. Please try again shortly.',
        503,
        'SERVICE_UNAVAILABLE',
      );
    }

    const formatted = this.formatDoc(docRecord);

    // Save idempotency key if requested
    if (idempotencyKey) {
      const requestPayload = { agreementId, data, organizationId };
      const requestHash = crypto.createHash('sha256').update(canonicalStringify(requestPayload)).digest('hex');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      await prisma.idempotencyKey.create({
        data: {
          organizationId,
          key: idempotencyKey,
          userId,
          requestHash,
          responseStatus: 202,
          responseBody: formatted as any,
          expiresAt,
        },
      });
    }

    return { document: formatted, isReplay: false, status: 202 };
  }

  /**
   * Marks interrupted in-process PENDING/PROCESSING PDF rows older than staleAfterMs as FAILED
   * so users or retries can cleanly regenerate them after a container restart or crash.
   */
  public async recoverStalePdfJobs(staleAfterMs: number = 2 * 60 * 1000): Promise<{
    recoveredCount: number;
    documentIds: string[];
  }> {
    const safeMs = Math.max(staleAfterMs, 10_000);
    const cutoff = new Date(Date.now() - safeMs);
    const stale = await prisma.agreementDocument.findMany({
      where: {
        status: { in: ['PENDING', 'PROCESSING'] },
        createdAt: { lte: cutoff },
      },
      select: { id: true },
      take: 50,
    });
    if (stale.length === 0) {
      return { recoveredCount: 0, documentIds: [] };
    }
    const ids = stale.map((s) => s.id);
    await prisma.agreementDocument.updateMany({
      where: { id: { in: ids }, status: { in: ['PENDING', 'PROCESSING'] } },
      data: {
        status: 'FAILED',
        errorCode: 'PDF_INTERRUPTED',
        errorMessage: 'Previous PDF generation was interrupted before completion. Please retry.',
      },
    });
    return { recoveredCount: ids.length, documentIds: ids };
  }

  /**
   * Lists all generated documents for a specific agreement.
   */
  public async getAgreementDocuments(organizationId: string, agreementId: string) {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: { id: true, organizationId: true, deletedAt: true },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    const documents = await prisma.agreementDocument.findMany({
      where: { agreementId, organizationId },
      include: {
        agreementVersion: { select: { versionNumber: true, createdAt: true } },
        requester: { select: { id: true, email: true, profile: { select: { displayName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return documents.map((d) => ({
      ...d,
      fileSizeBytes: d.fileSizeBytes ? Number(d.fileSizeBytes) : null,
    }));
  }

  /**
   * Retrieves single document metadata by ID.
   */
  public async getDocumentById(organizationId: string, documentId: string) {
    const document = await prisma.agreementDocument.findUnique({
      where: { id: documentId },
      include: {
        agreement: { select: { id: true, referenceNumber: true, title: true, status: true } },
        agreementVersion: { select: { versionNumber: true } },
        requester: { select: { id: true, email: true, profile: { select: { displayName: true } } } },
      },
    });

    if (!document || document.organizationId !== organizationId) {
      throw new NotFoundError('Document not found.');
    }

    return {
      ...document,
      fileSizeBytes: document.fileSizeBytes ? Number(document.fileSizeBytes) : null,
    };
  }

  /**
   * Generates secure presigned download URL with sanitized attachment filename
   * and records an immutable audit event.
   */
  public async downloadDocument(
    organizationId: string,
    userId: string,
    userRole: string,
    actorName: string,
    actorEmail: string,
    documentId: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    const document = await prisma.agreementDocument.findUnique({
      where: { id: documentId },
      include: {
        agreement: true,
        agreementVersion: true,
      },
    });

    if (!document || document.organizationId !== organizationId) {
      throw new NotFoundError('Document not found.');
    }

    if (document.status !== 'READY' || !document.storageKey) {
      throw new BadRequestError(`Document is not ready for download. Current status: ${document.status}`);
    }

    // Build safe filename: Ref_Title_vX.pdf
    const cleanRef = document.agreement.referenceNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanTitle = document.agreement.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const filename = `${cleanRef}_${cleanTitle}_v${document.agreementVersion.versionNumber}.pdf`;

    // Generate presigned URL (valid for 5 minutes)
    const downloadUrl = await storageService.getPresignedUrl(document.storageKey, 300);

    // Cryptographic audit event for document download
    await auditService.createEvent({
      agreementId: document.agreementId,
      eventType: 'DOCUMENT_DOWNLOADED',
      actorType: 'USER',
      actorId: userId,
      actorName,
      actorEmail,
      ipAddress,
      userAgent,
      payload: {
        documentId: document.id,
        agreementVersionId: document.agreementVersionId,
        versionNumber: document.agreementVersion.versionNumber,
        sha256: document.sha256,
        pageCount: document.pageCount,
        fileSizeBytes: document.fileSizeBytes ? Number(document.fileSizeBytes) : null,
        filename,
      },
    });

    return {
      downloadUrl,
      filename,
      fileSizeBytes: document.fileSizeBytes ? Number(document.fileSizeBytes) : null,
      sha256: document.sha256,
      pageCount: document.pageCount,
    };
  }

  /**
   * Organization-wide Documents Library query.
   */
  public async listOrganizationDocuments(organizationId: string, query: ListDocumentsQuery) {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;

    const where: any = {
      organizationId,
      agreement: { deletedAt: null },
    };

    if (query.status) {
      where.status = query.status;
    }

    if (query.documentType) {
      where.documentType = query.documentType;
    }

    if (query.search) {
      const term = query.search.trim().replace(/[%_\\]/g, '\\$&');
      where.OR = [
        { agreement: { title: { contains: term, mode: 'insensitive' } } },
        { agreement: { referenceNumber: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const [total, documents] = await Promise.all([
      prisma.agreementDocument.count({ where }),
      prisma.agreementDocument.findMany({
        where,
        include: {
          agreement: { select: { id: true, referenceNumber: true, title: true, status: true } },
          agreementVersion: { select: { versionNumber: true } },
          requester: { select: { id: true, email: true, profile: { select: { displayName: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      documents: documents.map((d) => ({
        ...d,
        fileSizeBytes: d.fileSizeBytes ? Number(d.fileSizeBytes) : null,
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}

export const documentService = new DocumentService();
