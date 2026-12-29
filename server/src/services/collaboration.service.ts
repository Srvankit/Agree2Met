import crypto from 'crypto';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { auditService } from './audit.service.js';
import { buildVersionSnapshotPayload, computeVersionSnapshotHash } from './agreement.service.js';
import { Clock, systemClock, notificationService, OutboxDispatchItem } from './notification.service.js';
import { reminderService } from './reminder.service.js';
import { AppError, NotFoundError, ForbiddenError, BadRequestError } from '../errors/app-error.js';
import { logger } from '../utils/logger.js';
import { escapeHtml } from '../utils/html.js';

export interface SendAgreementInput {
  expiresInDays?: number;
  accessCodes?: Record<string, string>;
  customMessage?: string;
}

export class CollaborationService {
  constructor(private readonly clock: Clock = systemClock) {}

  /**
   * Freezes agreement content and dispatches invitations for electronic signature.
   * Supports both PARALLEL (simultaneous) and SEQUENTIAL (ordered) signing.
   */
  public async sendAgreementForSignature(
    organizationId: string,
    userId: string,
    userRole: string,
    actorName: string,
    actorEmail: string,
    agreementId: string,
    data: SendAgreementInput = {},
    ipAddress?: string,
    userAgent?: string
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers do not have permission to send agreements for signature.');
    }

    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      include: {
        parties: { orderBy: [{ signingSequence: 'asc' }, { createdAt: 'asc' }] },
        clauses: { orderBy: { displayOrder: 'asc' } },
        paymentTerms: true,
        versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        attachments: {
          where: { deletedAt: null },
          select: { id: true, sanitizedFilename: true, sha256: true, fileSizeBytes: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
        organization: true,
      },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    if (userRole === 'MEMBER' && agreement.creatorId !== userId) {
      throw new ForbiddenError('Members can only send their own agreements for signature.');
    }

    if (agreement.status !== 'DRAFT' && agreement.status !== 'PENDING_REVIEW') {
      throw new AppError(
        `Cannot send agreement for signature in status '${agreement.status}'.`,
        409,
        'INVALID_STATUS'
      );
    }

    if (agreement.expirationDate && agreement.expirationDate.getTime() <= Date.now()) {
      throw new AppError(
        'Agreement deadline/expiration date has already passed. Update it to a future date before sending for signature.',
        422,
        'EXPIRED_DEADLINE'
      );
    }

    const signers = agreement.parties.filter((p) => p.role === 'SIGNER' || p.role === 'APPROVER');
    if (signers.length === 0) {
      throw new AppError(
        'Agreement must have at least one party with the SIGNER role before sending.',
        422,
        'NO_SIGNERS'
      );
    }

    let version = agreement.versions[0];
    if (!version) {
      throw new AppError('No version snapshot exists for this agreement.', 422, 'NO_VERSION_SNAPSHOT');
    }

    const expiresInDays = Math.min(Math.max(data.expiresInDays || 30, 1), 90);
    const tokenExpiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000);

    const minSeq = Math.min(...agreement.parties.map((p) => p.signingSequence || 1));
    const sendOutbox: OutboxDispatchItem[] = [];
    const dispatches: Array<{
      email: string;
      name: string;
      role: string;
      token: string;
      partyId: string;
    }> = [];

    await prisma.$transaction(async (tx) => {
      // 0. If active attachments exist, ensure sealed version snapshot uses canonicalVersion=2 including manifest
      if (agreement.attachments.length > 0) {
        const v2Payload = buildVersionSnapshotPayload(
          agreement,
          2,
          agreement.attachments.map((a) => ({
            id: a.id,
            sanitizedFilename: a.sanitizedFilename,
            sha256: a.sha256,
            fileSizeBytes: Number(a.fileSizeBytes),
          })),
        );
        const v2Hash = computeVersionSnapshotHash(v2Payload);
        if (version.canonicalVersion !== 2 || version.contentHash !== v2Hash) {
          version = await tx.agreementVersion.create({
            data: {
              agreementId,
              versionNumber: version.versionNumber + 1,
              canonicalVersion: 2,
              content: v2Payload,
              contentHash: v2Hash,
              createdBy: userId,
              changeSummary: 'Sealed snapshot with attachment manifest for signature',
            },
          });
        }
        await tx.agreementAttachment.updateMany({
          where: { agreementId, deletedAt: null },
          data: { agreementVersionId: version.id },
        });
      }

      // 1. Clear any prior pending requests
      await tx.signatureRequest.deleteMany({
        where: { agreementId, status: { in: ['PENDING', 'SENT'] } },
      });

      // 2. Generate cryptographically secure tokens and create SignatureRequest records
      for (const party of agreement.parties) {
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

        let accessCodeHash: string | null = null;
        if (data.accessCodes?.[party.id]) {
          accessCodeHash = crypto
            .createHash('sha256')
            .update(data.accessCodes[party.id].trim())
            .digest('hex');
        }

        const isFirstBatch = agreement.signingOrder === 'PARALLEL' || party.signingSequence === minSeq;
        const initialStatus = isFirstBatch ? 'SENT' : 'PENDING';
        const sentAt = isFirstBatch ? new Date() : null;

        await tx.signatureRequest.create({
          data: {
            organizationId,
            agreementId,
            agreementPartyId: party.id,
            agreementVersionId: version.id,
            role: party.role,
            signingSequence: party.signingSequence || 1,
            status: initialStatus,
            invitationTokenHash: tokenHash,
            accessCodeHash,
            tokenExpiresAt,
            sentAt,
          },
        });

        await tx.agreementParty.update({
          where: { id: party.id },
          data: { status: initialStatus },
        });

        if (isFirstBatch) {
          dispatches.push({
            email: party.email,
            name: party.name,
            role: party.role,
            token: rawToken,
            partyId: party.id,
          });
        }
      }

      // 3. Transition Agreement to AWAITING_SIGNATURES
      await tx.agreement.update({
        where: { id: agreementId },
        data: {
          status: 'AWAITING_SIGNATURES',
          currentSignerSequence: minSeq,
          totalSignersCount: signers.length,
          completedSignersCount: 0,
          rowVersion: { increment: 1 },
        },
      });

      // 4. Record Cryptographic Audit Trail Event
      await auditService.createEvent(
        {
          agreementId,
          eventType: 'AGREEMENT_SENT',
          actorType: 'USER',
          actorId: userId,
          actorName,
          actorEmail,
          ipAddress,
          userAgent,
          payload: {
            signingOrder: agreement.signingOrder,
            totalSigners: signers.length,
            totalParticipants: agreement.parties.length,
            expiresInDays,
            versionNumber: version.versionNumber,
            dispatchedCount: dispatches.length,
            customMessagePresent: !!data.customMessage,
          },
        },
        tx
      );

      // 4b. Transactional outbox notifications (internal creator + external signer emails)
      const creatorSentOutbox = await notificationService.recordInTx(
        {
          kind: 'INTERNAL',
          organizationId,
          userId: agreement.creatorId,
          agreementId,
          eventType: 'AGREEMENT_SENT',
          title: `Agreement sent: ${agreement.title}`,
          body: `Dispatched to ${dispatches.length} initial participant(s) for review/signing.`,
          linkPath: `/app/agreements/${agreementId}`,
          dedupeKey: `ag-sent:${agreementId}:v${version.versionNumber}`,
        },
        tx
      );
      sendOutbox.push(...creatorSentOutbox);

      await reminderService.scheduleAutoRemindersInTx(agreementId, tx);

      const clientUrl = env.CLIENT_URL || 'http://localhost:5173';
      for (const item of dispatches) {
        const signingUrl = `${clientUrl}/sign#${item.token}`;
        const safeTitle = escapeHtml(agreement.title);
        const safeName = escapeHtml(item.name);
        const safeActorName = escapeHtml(actorName);
        const safeActorEmail = escapeHtml(actorEmail);
        const safeOrgName = escapeHtml(agreement.organization?.name || 'Agree2Met');
        const customMsgHtml = data.customMessage
          ? `<blockquote style="border-left: 4px solid #3b82f6; padding-left: 12px; margin: 16px 0; color: #4b5563;">${escapeHtml(data.customMessage)}</blockquote>`
          : '';

        const actionWord = item.role === 'REVIEWER' ? 'review' : 'review and sign';
        const subjectPrefix = item.role === 'REVIEWER' ? 'Review requested' : 'Signature requested';

        const extItems = await notificationService.recordInTx(
          {
            kind: 'EXTERNAL_EMAIL',
            organizationId,
            agreementId,
            eventType: 'AGREEMENT_SENT',
            recipientEmail: item.email,
            recipientName: item.name,
            subject: `${subjectPrefix}: ${agreement.title}`,
            html: `
              <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; line-height: 1.5;">
                <h2 style="color: #111827;">${subjectPrefix}: ${safeTitle}</h2>
                <p>Hello ${safeName},</p>
                <p><strong>${safeActorName}</strong> (${safeActorEmail}) from <strong>${safeOrgName}</strong> has invited you to ${actionWord} the agreement <strong>${safeTitle}</strong>.</p>
                ${customMsgHtml}
                <div style="margin: 28px 0;">
                  <a href="${signingUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">${item.role === 'REVIEWER' ? 'Review Document' : 'Review &amp; Sign Document'}</a>
                </div>
                <p style="font-size: 13px; color: #6b7280;">If the button above does not work, copy and paste this URL into your browser:<br/><a href="${signingUrl}" style="color: #2563eb;">${signingUrl}</a></p>
                <p style="font-size: 12px; color: #9ca3af; margin-top: 30px; border-top: 1px solid #e5e7eb; padding-top: 12px;">Signer identity is established by access to the invitation sent to their email address (and an access code where used). Agree2Met does not independently verify identity. This invitation is private and confidential. Do not forward this link.</p>
              </div>
            `,
            text: `Hello ${item.name},\n\n${actorName} has invited you to ${actionWord} "${agreement.title}".\n\nOpen this link:\n${signingUrl}\n\nThis link is private and confidential.`,
            deliveryKey: `invite:${agreementId}:${item.partyId}:v${version.versionNumber}`,
          },
          tx
        );
        sendOutbox.push(...extItems);
      }
    });

    // 5. Post-commit transactional outbox dispatch
    await notificationService.dispatchOutboxItems(sendOutbox);

    logger.info({ agreementId, sentCount: dispatches.length }, 'Agreement sent for signatures successfully');

    return {
      id: agreement.id,
      status: 'AWAITING_SIGNATURES',
      totalSignersCount: signers.length,
      sentCount: dispatches.length,
      expiresAt: tokenExpiresAt.toISOString(),
    };
  }

  /**
   * Resends an invitation to a party with token rotation and 10-minute cooldown.
   */
  public async resendInvitation(
    organizationId: string,
    userId: string,
    userRole: string,
    actorName: string,
    actorEmail: string,
    agreementId: string,
    partyId: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers do not have permission to resend invitations.');
    }

    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      include: { organization: true },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    if (userRole === 'MEMBER' && agreement.creatorId !== userId) {
      throw new ForbiddenError('Members can only send their own agreements for signature.');
    }

    const sigReq = await prisma.signatureRequest.findFirst({
      where: { agreementId, agreementPartyId: partyId },
      include: { party: true },
    });

    if (!sigReq) {
      throw new NotFoundError('Invitation request not found for this party.');
    }

    if (sigReq.status === 'SIGNED') {
      throw new BadRequestError('Party has already signed this agreement.');
    }

    // 10-minute cooldown
    const cooldownMs = 10 * 60 * 1000;
    if (sigReq.lastResentAt && Date.now() - sigReq.lastResentAt.getTime() < cooldownMs) {
      const waitSeconds = Math.ceil((cooldownMs - (Date.now() - sigReq.lastResentAt.getTime())) / 1000);
      throw new AppError(
        `Please wait ${waitSeconds} seconds before resending another invitation to this participant.`,
        429,
        'COOLDOWN_ACTIVE'
      );
    }

    // Token rotation
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const newExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.signatureRequest.update({
        where: { id: sigReq.id },
        data: {
          invitationTokenHash: tokenHash,
          tokenExpiresAt: newExpiresAt,
          lastResentAt: new Date(),
          sentAt: new Date(),
          status: 'SENT',
          accessCodeAttempts: 0,
        },
      });

      await tx.agreementParty.update({
        where: { id: partyId },
        data: { status: 'SENT' },
      });

      await auditService.createEvent(
        {
          agreementId,
          eventType: 'INVITATION_RESENT',
          actorType: 'USER',
          actorId: userId,
          actorName,
          actorEmail,
          ipAddress,
          userAgent,
          payload: {
            partyId,
            partyEmail: sigReq.party.email,
            role: sigReq.role,
          },
        },
        tx
      );
    });

    const clientUrl = env.CLIENT_URL || 'http://localhost:5173';
    const signingUrl = `${clientUrl}/sign#${rawToken}`;

    await notificationService
      .emit({
        kind: 'EXTERNAL_EMAIL',
        organizationId,
        agreementId,
        eventType: 'AGREEMENT_SENT',
        recipientEmail: sigReq.party.email,
        recipientName: sigReq.party.name,
        subject: `Reminder: Signature requested for ${agreement.title}`,
        html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2>Signature Reminder: ${escapeHtml(agreement.title)}</h2>
            <p>Hello ${escapeHtml(sigReq.party.name)},</p>
            <p>This is a reminder that your signature is requested on <strong>${escapeHtml(agreement.title)}</strong>.</p>
            <p><a href="${signingUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Review &amp; Sign Document</a></p>
          </div>
        `,
        text: `Hello ${sigReq.party.name},\n\nReminder: Please sign "${agreement.title}".\n\nLink:\n${signingUrl}`,
        deliveryKey: `resend:${sigReq.id}:${Date.now()}`,
      })
      .catch((err) => {
        logger.error({ err, email: sigReq.party.email }, 'Failed to enqueue reminder email');
      });

    return {
      success: true,
      message: 'Invitation resent successfully.',
    };
  }

  /**
   * Revokes an outstanding invitation for a participant.
   */
  public async revokeInvitation(
    organizationId: string,
    userId: string,
    userRole: string,
    actorName: string,
    actorEmail: string,
    agreementId: string,
    partyId: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers do not have permission to revoke invitations.');
    }

    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    if (userRole === 'MEMBER' && agreement.creatorId !== userId) {
      throw new ForbiddenError('Members can only send their own agreements for signature.');
    }

    const sigReq = await prisma.signatureRequest.findFirst({
      where: { agreementId, agreementPartyId: partyId },
      include: { party: true },
    });

    if (!sigReq) {
      throw new NotFoundError('Invitation request not found for this party.');
    }

    if (sigReq.status === 'SIGNED') {
      throw new BadRequestError('Cannot revoke an invitation that has already been signed.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.signatureRequest.update({
        where: { id: sigReq.id },
        data: { status: 'REVOKED' },
      });

      await tx.agreementParty.update({
        where: { id: partyId },
        data: { status: 'REVOKED' },
      });

      await reminderService.cancelPendingForPartyInTx(partyId, tx);

      await auditService.createEvent(
        {
          agreementId,
          eventType: 'INVITATION_REVOKED',
          actorType: 'USER',
          actorId: userId,
          actorName,
          actorEmail,
          ipAddress,
          userAgent,
          payload: {
            partyId,
            partyEmail: sigReq.party.email,
            role: sigReq.role,
          },
        },
        tx
      );
    });

    return {
      success: true,
      message: 'Invitation revoked successfully.',
    };
  }

  /**
   * Returns live participant signing status for creator view.
   * Never exposes invitation token hashes or access codes.
   */
  public async getSigningStatus(organizationId: string, agreementId: string) {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: {
        id: true,
        referenceNumber: true,
        title: true,
        status: true,
        signingOrder: true,
        currentSignerSequence: true,
        totalSignersCount: true,
        completedSignersCount: true,
        organizationId: true,
        deletedAt: true,
      },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    const [requests, executedDoc] = await Promise.all([
      prisma.signatureRequest.findMany({
        where: { agreementId },
        include: {
          party: true,
          signature: {
            select: {
              signatureType: true,
              typedName: true,
              signedAt: true,
            },
          },
          reviewResponse: {
            select: {
              decision: true,
              comment: true,
              createdAt: true,
            },
          },
        },
        orderBy: [{ signingSequence: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.agreementDocument.findFirst({
        where: { agreementId, documentType: 'EXECUTED_PDF' },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, sha256: true, pageCount: true, generatedAt: true },
      }),
    ]);

    const cooldownMs = 10 * 60 * 1000;
    const now = Date.now();
    const finalizingDocument =
      agreement.status === 'COMPLETED' && (!executedDoc || executedDoc.status !== 'READY');

    return {
      agreementId: agreement.id,
      referenceNumber: agreement.referenceNumber,
      title: agreement.title,
      status: agreement.status,
      signingOrder: agreement.signingOrder,
      currentSignerSequence: agreement.currentSignerSequence,
      totalSignersCount: agreement.totalSignersCount,
      completedSignersCount: agreement.completedSignersCount,
      finalizingDocument,
      executedDocumentStatus: executedDoc?.status || null,
      participants: requests.map((r) => {
        const elapsed = r.lastResentAt ? now - r.lastResentAt.getTime() : cooldownMs;
        const cooldownRemainingSeconds = elapsed < cooldownMs ? Math.ceil((cooldownMs - elapsed) / 1000) : 0;
        return {
          signatureRequestId: r.id,
          partyId: r.agreementPartyId,
          name: r.party.name,
          companyName: r.party.companyName,
          email: r.party.email,
          role: r.role,
          signingSequence: r.signingSequence,
          status: r.status,
          sentAt: r.sentAt,
          firstViewedAt: r.firstViewedAt,
          consentedAt: r.consentedAt,
          signedAt: r.signedAt,
          declinedAt: r.declinedAt,
          declineReason: r.declineReason,
          lastResentAt: r.lastResentAt,
          tokenExpiresAt: r.tokenExpiresAt,
          canResend: !['SIGNED', 'DECLINED', 'REVOKED'].includes(r.status) && cooldownRemainingSeconds === 0,
          cooldownRemainingSeconds,
          signature: r.signature,
          reviewResponse: r.reviewResponse,
        };
      }),
    };
  }

  /**
   * Cancels an agreement and revokes all active signing tokens.
   */
  public async cancelAgreement(
    organizationId: string,
    userId: string,
    userRole: string,
    actorName: string,
    actorEmail: string,
    agreementId: string,
    reason?: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers do not have permission to cancel agreements.');
    }

    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    if (userRole === 'MEMBER' && agreement.creatorId !== userId) {
      throw new ForbiddenError('Members can only send their own agreements for signature.');
    }

    if (agreement.status === 'COMPLETED' || agreement.status === 'CANCELLED') {
      throw new BadRequestError(`Cannot cancel agreement in status '${agreement.status}'.`);
    }

    const activeNotifiedRequests = await prisma.signatureRequest.findMany({
      where: {
        agreementId,
        status: { in: ['SENT', 'VIEWED', 'CONSENTED'] },
      },
      include: { party: true },
    });

    const cancelReasonText = reason || 'Cancelled by creator';
    const cancelOutbox: OutboxDispatchItem[] = [];

    await prisma.$transaction(async (tx) => {
      await tx.agreement.update({
        where: { id: agreementId },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: cancelReasonText,
          rowVersion: { increment: 1 },
        },
      });

      // Revoke all non-terminal requests
      await tx.signatureRequest.updateMany({
        where: {
          agreementId,
          status: { in: ['PENDING', 'SENT', 'VIEWED', 'CONSENTED'] },
        },
        data: { status: 'REVOKED' },
      });

      await reminderService.cancelPendingForAgreementInTx(agreementId, tx);

      await auditService.createEvent(
        {
          agreementId,
          eventType: 'AGREEMENT_CANCELLED',
          actorType: 'USER',
          actorId: userId,
          actorName,
          actorEmail,
          ipAddress,
          userAgent,
          payload: {
            reason: cancelReasonText,
            previousStatus: agreement.status,
          },
        },
        tx
      );

      if (agreement.creatorId && agreement.creatorId !== userId) {
        const cItems = await notificationService.recordInTx(
          {
            kind: 'INTERNAL',
            organizationId,
            userId: agreement.creatorId,
            agreementId,
            eventType: 'AGREEMENT_CANCELLED',
            title: `Agreement cancelled: ${agreement.title}`,
            body: `${actorName} cancelled the agreement. Reason: ${cancelReasonText}`,
            linkPath: `/app/agreements/${agreementId}`,
            dedupeKey: `ag-cancelled:${agreementId}`,
          },
          tx
        );
        cancelOutbox.push(...cItems);
      }

      for (const reqItem of activeNotifiedRequests) {
        const extItems = await notificationService.recordInTx(
          {
            kind: 'EXTERNAL_EMAIL',
            organizationId,
            agreementId,
            eventType: 'AGREEMENT_CANCELLED',
            recipientEmail: reqItem.party.email,
            recipientName: reqItem.party.name,
            subject: `Cancelled: ${agreement.title}`,
            html: `
              <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                <h2 style="color: #dc2626;">Agreement Cancelled: ${escapeHtml(agreement.title)}</h2>
                <p>Hello ${escapeHtml(reqItem.party.name)},</p>
                <p><strong>${escapeHtml(actorName)}</strong> has cancelled the agreement <strong>${escapeHtml(agreement.title)}</strong>.</p>
                <p><strong>Reason:</strong> ${escapeHtml(cancelReasonText)}</p>
                <p style="font-size: 13px; color: #6b7280;">Your previous signing link is no longer active.</p>
              </div>
            `,
            text: `Hello ${reqItem.party.name},\n\n${actorName} has cancelled "${agreement.title}".\nReason: ${cancelReasonText}\n\nYour previous signing link is no longer active.`,
            deliveryKey: `cancelled:${agreementId}:${reqItem.id}`,
          },
          tx
        );
        cancelOutbox.push(...extItems);
      }
    });

    await notificationService.dispatchOutboxItems(cancelOutbox);

    return {
      success: true,
      status: 'CANCELLED',
      message: 'Agreement has been cancelled.',
    };
  }

  /**
   * Sweeps expired invitations and transitions overdue agreements to EXPIRED.
   */
  public async sweepExpiredInvitations(): Promise<{ expiredCount: number }> {
    const now = this.clock.now();
    const expiredReqs = await prisma.signatureRequest.findMany({
      where: {
        status: { in: ['PENDING', 'SENT', 'VIEWED', 'CONSENTED'] },
        tokenExpiresAt: { lt: now },
      },
      select: { id: true, agreementId: true, agreementPartyId: true },
    });

    if (expiredReqs.length === 0) {
      return { expiredCount: 0 };
    }

    const ids = expiredReqs.map((r) => r.id);
    const expireOutbox: OutboxDispatchItem[] = [];
    await prisma.$transaction(async (tx) => {
      await tx.signatureRequest.updateMany({
        where: { id: { in: ids } },
        data: { status: 'EXPIRED' },
      });

      const partyIds = expiredReqs.map((r) => r.agreementPartyId);
      await tx.agreementParty.updateMany({
        where: { id: { in: partyIds }, status: { not: 'SIGNED' } },
        data: { status: 'EXPIRED' },
      });

      const affectedAgreementIds = Array.from(new Set(expiredReqs.map((r) => r.agreementId)));
      for (const agId of affectedAgreementIds) {
        const remainingActive = await tx.signatureRequest.count({
          where: { agreementId: agId, status: { in: ['SENT', 'VIEWED', 'CONSENTED'] } },
        });

        if (remainingActive === 0) {
          const expiredAg = await tx.agreement.update({
            where: { id: agId },
            data: { status: 'EXPIRED', rowVersion: { increment: 1 } },
            select: { organizationId: true, creatorId: true, title: true },
          });

          await reminderService.cancelPendingForAgreementInTx(agId, tx);

          await auditService.createEvent(
            {
              agreementId: agId,
              eventType: 'AGREEMENT_EXPIRED',
              actorType: 'SYSTEM',
              actorId: null,
              actorName: 'System Scheduler',
              actorEmail: 'system@agree2met.internal',
              payload: { reason: 'Signing invitation deadline elapsed.' },
            },
            tx
          );

          const expItems = await notificationService.recordInTx(
            {
              kind: 'INTERNAL',
              organizationId: expiredAg.organizationId,
              userId: expiredAg.creatorId,
              agreementId: agId,
              eventType: 'AGREEMENT_EXPIRED',
              title: `Agreement expired: ${expiredAg.title}`,
              body: 'Signing invitations expired before all required signatures were collected.',
              linkPath: `/app/agreements/${agId}`,
              dedupeKey: `ag-expired:${agId}`,
            },
            tx
          );
          expireOutbox.push(...expItems);
        }
      }
    });

    await notificationService.dispatchOutboxItems(expireOutbox);

    logger.info({ expiredCount: expiredReqs.length }, 'Completed expired invitations sweep');
    return { expiredCount: expiredReqs.length };
  }
}

export const collaborationService = new CollaborationService();
