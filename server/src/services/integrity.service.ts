import crypto from 'node:crypto';
import { prisma } from '../config/db.js';
import { integrityCheckQueue } from '../queues/index.js';
import { auditService, canonicalStringify } from './audit.service.js';
import { notificationService, OutboxDispatchItem } from './notification.service.js';
import { storageService } from './storage.service.js';
import { AppError, ForbiddenError, NotFoundError } from '../errors/app-error.js';
import { logger } from '../utils/logger.js';

export type IntegrityItemStatus = 'OK' | 'MISMATCH' | 'MISSING' | 'ERROR';

export interface IntegrityCheckResultItem {
  targetType: 'VERSION_SNAPSHOT' | 'AUDIT_CHAIN' | 'DOCUMENT_PDF' | 'ATTACHMENT';
  targetId: string;
  label: string;
  expectedSha256?: string | null;
  actualSha256?: string | null;
  status: IntegrityItemStatus;
  detail: string;
}

export class IntegrityService {
  private formatCheck(row: any) {
    if (!row) return row;
    return {
      id: row.id,
      organizationId: row.organizationId,
      agreementId: row.agreementId,
      requestedBy: row.requestedBy || null,
      triggerSource: row.triggerSource,
      status: row.status,
      overallResult: row.overallResult || null,
      auditChainValid: row.auditChainValid ?? null,
      versionHashesValid: row.versionHashesValid ?? null,
      results: Array.isArray(row.results) ? row.results : [],
      errorMessage: row.errorMessage || null,
      startedAt: row.startedAt ? new Date(row.startedAt).toISOString() : null,
      completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
      createdAt: new Date(row.createdAt).toISOString(),
    };
  }

  public async enqueueIntegrityCheck(
    organizationId: string,
    userId: string,
    userRole: string,
    agreementId: string,
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers cannot trigger cryptographic integrity checks.');
    }

    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: { id: true, organizationId: true, deletedAt: true },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    const check = await prisma.integrityCheck.create({
      data: {
        organizationId,
        agreementId,
        requestedBy: userId,
        triggerSource: 'MANUAL',
        status: 'PENDING',
      },
    });

    await integrityCheckQueue.add(
      `integrity-check-${check.id}`,
      { checkId: check.id, organizationId, agreementId },
      { jobId: `integrity-${check.id}` },
    );

    return this.formatCheck(check);
  }

  public async listIntegrityChecks(organizationId: string, agreementId: string) {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: { organizationId: true, deletedAt: true },
    });
    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    const rows = await prisma.integrityCheck.findMany({
      where: { organizationId, agreementId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return rows.map((r) => this.formatCheck(r));
  }

  public async getIntegrityCheckById(organizationId: string, agreementId: string, checkId: string) {
    const row = await prisma.integrityCheck.findUnique({
      where: { id: checkId },
    });
    if (!row || row.organizationId !== organizationId || row.agreementId !== agreementId) {
      throw new NotFoundError('Integrity check record not found.');
    }
    return this.formatCheck(row);
  }

  private async streamHashS3Object(storageKey: string): Promise<{
    status: IntegrityItemStatus;
    sha256: string | null;
    detail: string;
  }> {
    try {
      const stream = await storageService.getObjectStream(storageKey);
      const hash = crypto.createHash('sha256');
      for await (const chunk of stream) {
        hash.update(chunk as Buffer);
      }
      return {
        status: 'OK',
        sha256: hash.digest('hex'),
        detail: 'Streamed S3 object verified',
      };
    } catch (err: any) {
      if (err?.name === 'NoSuchKey' || err?.Code === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404) {
        return {
          status: 'MISSING',
          sha256: null,
          detail: 'Object is missing from private S3 storage',
        };
      }
      return {
        status: 'ERROR',
        sha256: null,
        detail: `Storage read failed: ${err?.message || 'Unknown error'}`,
      };
    }
  }

  /**
   * Executes full cryptographic verification for a queued or cron-triggered IntegrityCheck:
   * 1. Version snapshot contentHash (canonical v1 & v2)
   * 2. Audit event chain + seq continuity
   * 3. Streamed SHA-256 of READY generated/executed PDFs & active attachments
   * Fires security-critical INTEGRITY_ALERT notifications to org ADMIN/OWNER on mismatch/missing.
   */
  public async processIntegrityCheck(checkId: string) {
    const check = await prisma.integrityCheck.findUnique({
      where: { id: checkId },
      include: {
        agreement: {
          include: {
            versions: { orderBy: { versionNumber: 'asc' } },
            documents: { where: { status: 'READY' }, orderBy: { createdAt: 'asc' } },
            attachments: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
          },
        },
        requester: {
          select: { id: true, email: true, profile: { select: { displayName: true } } },
        },
      },
    });

    if (!check || !check.agreement) {
      throw new NotFoundError(`IntegrityCheck ${checkId} not found.`);
    }

    const startedAt = new Date();
    await prisma.integrityCheck.update({
      where: { id: checkId },
      data: { status: 'RUNNING', startedAt },
    });

    try {
      const results: IntegrityCheckResultItem[] = [];
      let versionHashesValid = true;

      // 1. Verify all immutable version snapshots (v1 & v2)
      for (const ver of check.agreement.versions) {
        const recomputed = crypto
          .createHash('sha256')
          .update(canonicalStringify(ver.content))
          .digest('hex');
        const matches = recomputed === ver.contentHash;
        if (!matches) versionHashesValid = false;

        results.push({
          targetType: 'VERSION_SNAPSHOT',
          targetId: ver.id,
          label: `Version v${ver.versionNumber} (canonical v${ver.canonicalVersion})`,
          expectedSha256: ver.contentHash,
          actualSha256: recomputed,
          status: matches ? 'OK' : 'MISMATCH',
          detail: matches
            ? 'Version snapshot canonical hash verified'
            : 'Snapshot contentHash mismatch — possible tampering detected',
        });
      }

      // 2. Verify audit trail hash chain & seq continuity
      const chainResult = await auditService.verifyChain(check.agreementId);
      const auditChainValid = chainResult.isValid;
      results.push({
        targetType: 'AUDIT_CHAIN',
        targetId: check.agreementId,
        label: `Audit log chain (${chainResult.eventCount} events)`,
        status: auditChainValid ? 'OK' : 'MISMATCH',
        detail: auditChainValid
          ? 'All audit hashes and sequential indices (seq) verified'
          : `Audit integrity failure at event ${chainResult.tamperedEventId || 'unknown'}: ${chainResult.reason || 'chain broken'}`,
      });

      // 3. Stream-hash READY generated/executed PDFs from S3
      for (const doc of check.agreement.documents) {
        if (!doc.storageKey) {
          results.push({
            targetType: 'DOCUMENT_PDF',
            targetId: doc.id,
            label: `${doc.documentType} (${doc.templateVersion})`,
            expectedSha256: doc.sha256 || null,
            actualSha256: null,
            status: 'MISSING',
            detail: 'Document storage reference missing',
          });
          continue;
        }
        const hashed = await this.streamHashS3Object(doc.storageKey);
        let status: IntegrityItemStatus = hashed.status;
        let detail = hashed.detail;
        if (hashed.status === 'OK' && doc.sha256 && hashed.sha256 !== doc.sha256) {
          status = 'MISMATCH';
          detail = 'PDF SHA-256 digest in storage differs from recorded digest';
        }
        results.push({
          targetType: 'DOCUMENT_PDF',
          targetId: doc.id,
          label: `${doc.documentType} (${doc.templateVersion})`,
          expectedSha256: doc.sha256 || null,
          actualSha256: hashed.sha256,
          status,
          detail,
        });
      }

      // 4. Stream-hash active attachments from S3
      for (const att of check.agreement.attachments) {
        const hashed = await this.streamHashS3Object(att.storageKey);
        let status: IntegrityItemStatus = hashed.status;
        let detail = hashed.detail;
        if (hashed.status === 'OK' && hashed.sha256 !== att.sha256) {
          status = 'MISMATCH';
          detail = 'Attachment SHA-256 digest in storage differs from recorded checksum';
        }
        results.push({
          targetType: 'ATTACHMENT',
          targetId: att.id,
          label: att.sanitizedFilename,
          expectedSha256: att.sha256,
          actualSha256: hashed.sha256,
          status,
          detail,
        });
      }

      // Derive overall result precedence: MISMATCH > MISSING > ERROR > OK
      let overallResult: IntegrityItemStatus = 'OK';
      if (!auditChainValid || !versionHashesValid || results.some((r) => r.status === 'MISMATCH')) {
        overallResult = 'MISMATCH';
      } else if (results.some((r) => r.status === 'MISSING')) {
        overallResult = 'MISSING';
      } else if (results.some((r) => r.status === 'ERROR')) {
        overallResult = 'ERROR';
      }

      const completedAt = new Date();
      const alertOutbox: OutboxDispatchItem[] = [];

      const updatedCheck = await prisma.$transaction(async (tx) => {
        const saved = await tx.integrityCheck.update({
          where: { id: checkId },
          data: {
            status: overallResult,
            overallResult,
            auditChainValid,
            versionHashesValid,
            results: results as any,
            completedAt,
          },
        });

        await auditService.createEvent(
          {
            agreementId: check.agreementId,
            eventType: 'INTEGRITY_CHECK_COMPLETED',
            actorType: check.triggerSource === 'CRON' ? 'SYSTEM' : 'USER',
            actorId: check.requestedBy || null,
            actorName:
              check.triggerSource === 'CRON'
                ? 'Agree2Met Integrity Monitor'
                : check.requester?.profile?.displayName || check.requester?.email || 'Agree2Met User',
            actorEmail: check.requester?.email || 'system@agree2met.local',
            payload: {
              integrityCheckId: checkId,
              triggerSource: check.triggerSource,
              overallResult,
              auditChainValid,
              versionHashesValid,
              checkedItems: results.length,
            },
          },
          tx,
        );

        // Notify org OWNER & ADMIN on MISMATCH or MISSING
        if (overallResult === 'MISMATCH' || overallResult === 'MISSING') {
          const admins = await tx.organizationMember.findMany({
            where: {
              organizationId: check.organizationId,
              isActive: true,
              role: { in: ['OWNER', 'ADMIN'] },
            },
            select: { userId: true },
          });

          const failingLabels = results
            .filter((r) => r.status === 'MISMATCH' || r.status === 'MISSING')
            .map((r) => `${r.label} (${r.status})`)
            .slice(0, 5)
            .join(', ');

          for (const admin of admins) {
            const items = await notificationService.recordInTx(
              {
                kind: 'INTERNAL',
                organizationId: check.organizationId,
                userId: admin.userId,
                agreementId: check.agreementId,
                eventType: 'INTEGRITY_ALERT',
                title: `Integrity alert (${overallResult}): ${check.agreement.referenceNumber}`,
                body: `Cryptographic integrity check flagged ${overallResult} on agreement "${check.agreement.title}": ${failingLabels || 'verification discrepancy'}.`,
                linkPath: `/app/agreements/${check.agreementId}`,
                dedupeKey: `integrity-alert:${checkId}:${admin.userId}`,
                emailSubject: `Security Alert: Integrity verification ${overallResult} for ${check.agreement.referenceNumber}`,
                emailActionLabel: 'Inspect Agreement',
                forceSecurityBypass: true,
              },
              tx,
            );
            alertOutbox.push(...items);
          }
        }

        return saved;
      });

      await notificationService.dispatchOutboxItems(alertOutbox);
      return this.formatCheck(updatedCheck);
    } catch (err: any) {
      logger.error({ checkId, err: err?.message }, 'Integrity check execution failed unexpectedly');
      const failed = await prisma.integrityCheck.update({
        where: { id: checkId },
        data: {
          status: 'ERROR',
          overallResult: 'ERROR',
          errorMessage: err?.message || 'Unexpected verification error',
          completedAt: new Date(),
        },
      });
      return this.formatCheck(failed);
    }
  }

  /**
   * Rolling background job across COMPLETED agreements whose latest check is missing or >24h old.
   */
  public async runRollingCompletedIntegrityChecks(batchSize: number = 15): Promise<{
    checkedCount: number;
    alertsTriggered: number;
  }> {
    const staleThreshold = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const completed = await prisma.agreement.findMany({
      where: {
        status: 'COMPLETED',
        deletedAt: null,
      },
      select: {
        id: true,
        organizationId: true,
        integrityChecks: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true },
        },
      },
      orderBy: { completedAt: 'desc' },
      take: batchSize * 3,
    });

    const candidates = completed
      .filter((a) => !a.integrityChecks[0] || a.integrityChecks[0].createdAt < staleThreshold)
      .slice(0, batchSize);

    let checkedCount = 0;
    let alertsTriggered = 0;

    for (const item of candidates) {
      const checkRow = await prisma.integrityCheck.create({
        data: {
          organizationId: item.organizationId,
          agreementId: item.id,
          requestedBy: null,
          triggerSource: 'CRON',
          status: 'PENDING',
        },
      });
      const result = await this.processIntegrityCheck(checkRow.id);
      checkedCount += 1;
      if (result.overallResult === 'MISMATCH' || result.overallResult === 'MISSING') {
        alertsTriggered += 1;
      }
    }

    return { checkedCount, alertsTriggered };
  }
}

export const integrityService = new IntegrityService();
