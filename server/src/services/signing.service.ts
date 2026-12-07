import crypto from 'crypto';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { storageService } from './storage.service.js';
import { attachmentService } from './attachment.service.js';
import { auditService } from './audit.service.js';
import { notificationService, OutboxDispatchItem } from './notification.service.js';
import { reminderService } from './reminder.service.js';
import { pdfGenerationQueue } from '../queues/index.js';
import { AppError, BadRequestError, UnauthorizedError } from '../errors/app-error.js';
import { logger } from '../utils/logger.js';
import { escapeHtml } from '../utils/html.js';
import { validateAndSanitizeSignatureImage } from '../utils/signature-image.js';

export const STANDARD_CONSENT_TEXT =
  'I consent to transact electronically and to apply my electronic signature to this document.';

export const SIGNER_IDENTITY_NOTICE =
  'Signer identity is established by access to the invitation sent to their email address (and an access code where used). Agree2Met does not independently verify identity.';

export const SIGNATURE_RECORD_NOTICE =
  'This is a basic electronic signature record, not a certificate-based digital signature; legal validity depends on jurisdiction and document type.';

export const GENERIC_INVALID_LINK_MESSAGE =
  'This link is no longer valid. Check your latest email from Agree2Met or ask the sender to resend.';

export const STANDARD_CONSENT_SHA256 = crypto
  .createHash('sha256')
  .update(STANDARD_CONSENT_TEXT)
  .digest('hex');

export interface OpenSigningInput {
  token: string;
  accessCode?: string;
}

export interface ConsentInput {
  token: string;
  consentTextVersion?: string;
}

export interface SignInput {
  token: string;
  signatureType: 'DRAWN' | 'TYPED' | 'UPLOADED';
  signatureData?: string;
  typedName?: string;
  fontId?: string;
  documentHash?: string;
}

export interface DeclineInput {
  token: string;
  reason: string;
}

export interface ReviewInput {
  token: string;
  decision: 'APPROVED' | 'CHANGES_REQUESTED';
  comment?: string;
}

export class SigningService {
  /**
   * Helper to hash an invitation token for lookup.
   */
  public hashToken(token: string): string {
    return crypto.createHash('sha256').update(token.trim()).digest('hex');
  }

  /**
   * Lazily expires a stale signature request and cascades EXPIRED status to its agreement if no active requests remain.
   */
  private async lazilyExpireRequest(sigReq: {
    id: string;
    agreementId: string;
    agreementPartyId: string;
    organizationId: string;
    agreement: { title: string; creatorId: string };
  }) {
    const outbox: OutboxDispatchItem[] = [];
    await prisma.$transaction(async (tx) => {
      await tx.signatureRequest.update({
        where: { id: sigReq.id },
        data: { status: 'EXPIRED' },
      });

      await tx.agreementParty.update({
        where: { id: sigReq.agreementPartyId },
        data: { status: 'EXPIRED' },
      });

      const remainingActive = await tx.signatureRequest.count({
        where: { agreementId: sigReq.agreementId, status: { in: ['PENDING', 'SENT', 'VIEWED', 'CONSENTED'] } },
      });

      if (remainingActive === 0) {
        await tx.agreement.update({
          where: { id: sigReq.agreementId },
          data: { status: 'EXPIRED', rowVersion: { increment: 1 } },
        });

        await reminderService.cancelPendingForAgreementInTx(sigReq.agreementId, tx);

        await auditService.createEvent(
          {
            agreementId: sigReq.agreementId,
            eventType: 'AGREEMENT_EXPIRED',
            actorType: 'SYSTEM',
            actorId: null,
            actorName: 'System Scheduler',
            actorEmail: 'system@agree2met.internal',
            payload: { reason: 'Signing invitation deadline elapsed.' },
          },
          tx
        );

        const items = await notificationService.recordInTx(
          {
            kind: 'INTERNAL',
            organizationId: sigReq.organizationId,
            userId: sigReq.agreement.creatorId,
            agreementId: sigReq.agreementId,
            eventType: 'AGREEMENT_EXPIRED',
            title: `Agreement expired: ${sigReq.agreement.title}`,
            body: 'The signing invitation deadline elapsed without all required signatures.',
            linkPath: `/app/agreements/${sigReq.agreementId}`,
            dedupeKey: `ag-expired:${sigReq.agreementId}`,
          },
          tx
        );
        outbox.push(...items);
      }
    });
    await notificationService.dispatchOutboxItems(outbox);
  }

  /**
   * Resolves an unauthenticated signing token, enforcing access codes,
   * expiry checks, sequential turn checks, and recording first-view timestamps.
   */
  public async openSigningSession(
    input: OpenSigningInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!input.token) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    const tokenHash = this.hashToken(input.token);
    const sigReq = await prisma.signatureRequest.findUnique({
      where: { invitationTokenHash: tokenHash },
      include: {
        agreement: {
          include: {
            organization: true,
          },
        },
        party: true,
        agreementVersion: true,
      },
    });

    if (!sigReq || sigReq.agreement.deletedAt !== null) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    // Revocation / Cancelled check (unified generic anti-enumeration message matching unknown tokens)
    if (sigReq.status === 'REVOKED' || sigReq.agreement.status === 'CANCELLED') {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    // Lazy expiry check
    if (sigReq.status === 'EXPIRED' || sigReq.agreement.status === 'EXPIRED' || sigReq.tokenExpiresAt < new Date()) {
      if (sigReq.status !== 'EXPIRED' && sigReq.status !== 'SIGNED' && sigReq.status !== 'DECLINED') {
        await this.lazilyExpireRequest(sigReq);
      }
      throw new AppError('This invitation has expired.', 410, 'INVITATION_EXPIRED');
    }

    // Declined check
    if (sigReq.status === 'DECLINED' || sigReq.agreement.status === 'REJECTED') {
      throw new AppError('This invitation was declined.', 410, 'INVITATION_DECLINED');
    }

    // Sequential waiting check (before turn)
    if (
      sigReq.agreement.signingOrder === 'SEQUENTIAL' &&
      sigReq.status === 'PENDING' &&
      sigReq.signingSequence > sigReq.agreement.currentSignerSequence
    ) {
      throw new AppError(
        `Waiting for previous signer(s) to finish before your turn (current step ${sigReq.agreement.currentSignerSequence}, your step ${sigReq.signingSequence}).`,
        409,
        'WAITING_FOR_PREVIOUS_SIGNER',
        [
          {
            currentSignerSequence: sigReq.agreement.currentSignerSequence,
            signingSequence: sigReq.signingSequence,
            agreementTitle: sigReq.agreement.title,
          },
        ]
      );
    }

    // Access code verification
    if (sigReq.accessCodeHash) {
      if (sigReq.accessCodeAttempts >= 5) {
        throw new AppError(
          'Too many invalid access code attempts. This invitation has been locked for security.',
          429,
          'ACCESS_CODE_LOCKED'
        );
      }

      if (!input.accessCode) {
        return {
          requiresAccessCode: true,
          partyName: sigReq.party.name,
          companyName: sigReq.party.companyName,
          agreementTitle: sigReq.agreement.title,
        };
      }

      const inputCodeHash = crypto.createHash('sha256').update(input.accessCode.trim()).digest('hex');
      if (inputCodeHash !== sigReq.accessCodeHash) {
        const updatedReq = await prisma.signatureRequest.update({
          where: { id: sigReq.id },
          data: { accessCodeAttempts: { increment: 1 } },
        });
        if (updatedReq.accessCodeAttempts >= 5) {
          const creator = await prisma.user.findUnique({
            where: { id: sigReq.agreement.creatorId },
            select: { id: true, email: true },
          });
          if (creator?.email) {
            await notificationService.sendSecurityEmail({
              organizationId: sigReq.organizationId,
              userId: creator.id,
              agreementId: sigReq.agreementId,
              toEmail: creator.email,
              subject: `Security alert: Access code locked for ${sigReq.agreement.title}`,
              html: `
                <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:20px;">
                  <h2 style="color:#dc2626;">Access Code Locked</h2>
                  <p>Too many invalid access code attempts were entered for participant <strong>${escapeHtml(sigReq.party.name)}</strong> on <strong>${escapeHtml(sigReq.agreement.title)}</strong>.</p>
                  <p>You can review signing status or resend a fresh invitation from the agreement page.</p>
                </div>
              `,
              text: `Security alert: Access code locked after 5 failed attempts for ${sigReq.party.name} on "${sigReq.agreement.title}".`,
              deliveryKey: `access-code-lock:${sigReq.id}`,
            });
          }
        }
        throw new UnauthorizedError('Invalid access code. Please try again.');
      }

      // Successful verification resets attempt counter
      await prisma.signatureRequest.update({
        where: { id: sigReq.id },
        data: { accessCodeAttempts: 0 },
      });
    }

    // First-view tracking (only if not yet signed)
    let effectiveStatus = sigReq.status;
    if (sigReq.status === 'SENT' || (!sigReq.firstViewedAt && sigReq.status !== 'SIGNED')) {
      effectiveStatus = sigReq.status === 'SENT' ? 'VIEWED' : sigReq.status;
      const viewOutbox: OutboxDispatchItem[] = [];
      await prisma.$transaction(async (tx) => {
        await tx.signatureRequest.update({
          where: { id: sigReq.id },
          data: {
            status: effectiveStatus,
            firstViewedAt: sigReq.firstViewedAt || new Date(),
          },
        });

        await tx.agreementParty.update({
          where: { id: sigReq.agreementPartyId },
          data: { status: effectiveStatus },
        });

        await auditService.createEvent(
          {
            agreementId: sigReq.agreementId,
            eventType: 'INVITATION_VIEWED',
            actorType: 'PARTY',
            actorId: null,
            actorName: sigReq.party.name,
            actorEmail: sigReq.party.email,
            ipAddress,
            userAgent,
            payload: {
              partyId: sigReq.agreementPartyId,
              role: sigReq.role,
              versionNumber: sigReq.agreementVersion.versionNumber,
            },
          },
          tx
        );

        const items = await notificationService.recordInTx(
          {
            kind: 'INTERNAL',
            organizationId: sigReq.organizationId,
            userId: sigReq.agreement.creatorId,
            agreementId: sigReq.agreementId,
            eventType: 'INVITATION_VIEWED',
            title: `Invitation opened: ${sigReq.agreement.title}`,
            body: `${sigReq.party.name} opened their ${sigReq.role.toLowerCase()} link.`,
            linkPath: `/app/agreements/${sigReq.agreementId}`,
            dedupeKey: `inv-viewed:${sigReq.id}`,
          },
          tx
        );
        viewOutbox.push(...items);
      });
      await notificationService.dispatchOutboxItems(viewOutbox);
    }

    const content = (sigReq.agreementVersion.content as any) || {};
    const [readyExecutedDoc, activeAttachments] = await Promise.all([
      sigReq.agreement.status === 'COMPLETED'
        ? prisma.agreementDocument.findFirst({
            where: {
              agreementId: sigReq.agreementId,
              documentType: 'EXECUTED_PDF',
              status: 'READY',
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      prisma.agreementAttachment.findMany({
        where: {
          agreementId: sigReq.agreementId,
          deletedAt: null,
          scanStatus: { in: ['CLEAN', 'SKIPPED'] },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);

    return {
      requiresAccessCode: false,
      agreementId: sigReq.agreementId,
      versionNumber: sigReq.agreementVersion.versionNumber,
      title: content.title || sigReq.agreement.title,
      referenceNumber: sigReq.agreement.referenceNumber,
      status: sigReq.agreement.status,
      finalizingDocument: sigReq.agreement.status === 'COMPLETED' && !readyExecutedDoc,
      contentHash: sigReq.agreementVersion.contentHash,
      effectiveDate: content.effectiveDate || null,
      expirationDate: content.expirationDate || null,
      parties: content.parties || [],
      clauses: content.clauses || [],
      paymentTerms: content.paymentTerms || null,
      attachments: activeAttachments.map((att) => attachmentService.formatAttachment(att)),
      participant: {
        id: sigReq.agreementPartyId,
        name: sigReq.party.name,
        companyName: sigReq.party.companyName,
        email: sigReq.party.email,
        role: sigReq.role,
        signingSequence: sigReq.signingSequence,
        status: effectiveStatus,
        consentedAt: sigReq.consentedAt,
        signedAt: sigReq.signedAt,
      },
      consentText: STANDARD_CONSENT_TEXT,
      identityNotice: SIGNER_IDENTITY_NOTICE,
      signatureRecordNotice: SIGNATURE_RECORD_NOTICE,
      consentTextVersion: 'v1',
      consentTextSha256: STANDARD_CONSENT_SHA256,
    };
  }

  /**
   * Records affirmative electronic consent before signing.
   */
  public async recordConsent(
    input: ConsentInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!input.token) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    const tokenHash = this.hashToken(input.token);
    const sigReq = await prisma.signatureRequest.findUnique({
      where: { invitationTokenHash: tokenHash },
      include: { party: true, agreement: true },
    });

    if (!sigReq || sigReq.status === 'REVOKED' || sigReq.agreement.deletedAt !== null) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    if (sigReq.status === 'EXPIRED' || sigReq.tokenExpiresAt < new Date()) {
      throw new AppError('This invitation has expired.', 410, 'INVITATION_EXPIRED');
    }

    if (sigReq.status === 'SIGNED') {
      throw new AppError('You have already signed this document.', 409, 'ALREADY_SIGNED');
    }

    const consentedAt = new Date();
    const consentOutbox: OutboxDispatchItem[] = [];
    await prisma.$transaction(async (tx) => {
      await tx.signatureRequest.update({
        where: { id: sigReq.id },
        data: {
          status: 'CONSENTED',
          consentedAt,
        },
      });

      await auditService.createEvent(
        {
          agreementId: sigReq.agreementId,
          eventType: 'ELECTRONIC_CONSENT_GIVEN',
          actorType: 'PARTY',
          actorId: null,
          actorName: sigReq.party.name,
          actorEmail: sigReq.party.email,
          ipAddress,
          userAgent,
          payload: {
            partyId: sigReq.agreementPartyId,
            consentTextVersion: input.consentTextVersion || 'v1',
            consentTextSha256: STANDARD_CONSENT_SHA256,
          },
        },
        tx
      );

      const items = await notificationService.recordInTx(
        {
          kind: 'INTERNAL',
          organizationId: sigReq.organizationId,
          userId: sigReq.agreement.creatorId,
          agreementId: sigReq.agreementId,
          eventType: 'AGREEMENT_CONSENT_GIVEN',
          title: `Electronic consent recorded: ${sigReq.agreement.title}`,
          body: `${sigReq.party.name} consented to transact electronically.`,
          linkPath: `/app/agreements/${sigReq.agreementId}`,
          dedupeKey: `consent-given:${sigReq.id}`,
        },
        tx
      );
      consentOutbox.push(...items);
    });
    await notificationService.dispatchOutboxItems(consentOutbox);

    return {
      success: true,
      consentedAt: consentedAt.toISOString(),
      consentTextSha256: STANDARD_CONSENT_SHA256,
    };
  }

  /**
   * Executes electronic signing with concurrency row lock (FOR UPDATE),
   * S3 signature image persistence, sequential tier advancement, and executed PDF trigger.
   */
  public async executeSigning(
    input: SignInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!input.token) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    // Validate typed full name upfront (422)
    if (input.signatureType === 'TYPED' && (!input.typedName || input.typedName.trim().length < 2)) {
      throw new AppError('Typed full name (at least 2 characters) is required for typed signatures.', 422, 'VALIDATION_ERROR');
    }

    // Pre-validate and sanitize drawn/uploaded image outside DB transaction lock
    let cleanPngBuffer: Buffer | null = null;
    if (input.signatureType === 'DRAWN' || input.signatureType === 'UPLOADED') {
      if (!input.signatureData) {
        throw new AppError('Signature image data is required.', 422, 'VALIDATION_ERROR');
      }
      cleanPngBuffer = await validateAndSanitizeSignatureImage(input.signatureData);
    }

    const tokenHash = this.hashToken(input.token);
    const now = new Date();

    // Pre-fetch minimal metadata outside DB transaction lock so S3 putObject never holds a FOR UPDATE lock
    const preReq = await prisma.signatureRequest.findUnique({
      where: { invitationTokenHash: tokenHash },
      select: {
        id: true,
        organizationId: true,
        agreementId: true,
        agreementPartyId: true,
        status: true,
        consentedAt: true,
        tokenExpiresAt: true,
        agreement: { select: { deletedAt: true } },
      },
    });
    if (!preReq || preReq.agreement.deletedAt !== null) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }
    if (preReq.status === 'SIGNED') {
      throw new AppError('You have already signed this document.', 409, 'ALREADY_SIGNED');
    }
    if (preReq.status === 'REVOKED' || preReq.status === 'EXPIRED' || preReq.tokenExpiresAt < now) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 410, 'INVITATION_INVALID');
    }
    if (!preReq.consentedAt) {
      throw new AppError(
        'Affirmative electronic consent is required before signing.',
        422,
        'CONSENT_REQUIRED'
      );
    }

    let storageKey: string | null = null;
    let imageSha256: string | null = null;
    const randomSuffix = crypto.randomBytes(16).toString('hex');
    if (cleanPngBuffer) {
      imageSha256 = crypto.createHash('sha256').update(cleanPngBuffer).digest('hex');
      storageKey = `signatures/${preReq.organizationId}/${preReq.agreementId}/${preReq.agreementPartyId}-${randomSuffix}.png`;
      await storageService.putObject(storageKey, cleanPngBuffer, 'image/png');
    } else if (input.signatureType === 'TYPED') {
      const placeholderBuf = Buffer.from(input.typedName!.trim(), 'utf8');
      imageSha256 = crypto.createHash('sha256').update(placeholderBuf).digest('hex');
      storageKey = `signatures/${preReq.organizationId}/${preReq.agreementId}/${preReq.agreementPartyId}-${randomSuffix}-typed.txt`;
      await storageService.putObject(storageKey, placeholderBuf, 'text/plain');
    }

    let shouldTriggerExecutedPdf = false;
    let agreementIdToExecute = '';
    let organizationId = '';
    let completedVersionId = '';
    let creatorIdForDoc = '';
    let agreementTitle = '';
    let creatorEmail = '';
    let creatorName = '';
    let signerDisplayName = '';
    const signOutbox: OutboxDispatchItem[] = [];
    const nextSequenceDispatches: Array<{ requestId: string; email: string; name: string; role: string; token: string }> = [];

    let result;
    try {
      result = await prisma.$transaction(async (tx) => {
      // 1. Resolve SignatureRequest
      const sigReq = await tx.signatureRequest.findUnique({
        where: { invitationTokenHash: tokenHash },
        include: {
          agreement: {
            include: {
              creator: { include: { profile: true } },
            },
          },
          party: true,
          agreementVersion: true,
        },
      });

      if (!sigReq || sigReq.agreement.deletedAt !== null) {
        throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
      }

      // 2. Concurrency lock on Agreement (SELECT ... FOR UPDATE) BEFORE status checks
      await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${sigReq.agreementId}::uuid FOR UPDATE`;

      // Re-fetch locked request and agreement inside lock
      const lockedReq = await tx.signatureRequest.findUnique({
        where: { id: sigReq.id },
      });

      if (!lockedReq) {
        throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
      }

      if (lockedReq.status === 'SIGNED') {
        throw new AppError('You have already signed this document.', 409, 'ALREADY_SIGNED');
      }

      if (lockedReq.status === 'REVOKED' || lockedReq.status === 'EXPIRED' || lockedReq.tokenExpiresAt < now) {
        throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 410, 'INVITATION_INVALID');
      }

      if (!lockedReq.consentedAt) {
        throw new AppError(
          'Affirmative electronic consent is required before signing.',
          422,
          'CONSENT_REQUIRED'
        );
      }

      if (input.documentHash && input.documentHash !== sigReq.agreementVersion.contentHash) {
        throw new AppError(
          'Document content hash mismatch. Please reload the latest document before signing.',
          409,
          'DOCUMENT_HASH_MISMATCH'
        );
      }

      const freshAgreement = await tx.agreement.findUnique({
        where: { id: sigReq.agreementId },
      });

      if (!freshAgreement || ['CANCELLED', 'REJECTED', 'EXPIRED'].includes(freshAgreement.status)) {
        throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 410, 'AGREEMENT_UNAVAILABLE');
      }

      // Sequential signing sequence validation
      if (freshAgreement.signingOrder === 'SEQUENTIAL') {
        if (lockedReq.signingSequence !== freshAgreement.currentSignerSequence) {
          throw new AppError(
            `It is not yet your turn to sign. Current sequence is ${freshAgreement.currentSignerSequence}.`,
            409,
            'SEQUENTIAL_ORDER_CONFLICT'
          );
        }
      }

      // 3. Create Signature record using pre-uploaded immutable S3 artifact key (uploaded before DB lock)
      await tx.signature.create({
        data: {
          signatureRequestId: lockedReq.id,
          agreementId: sigReq.agreementId,
          agreementVersionId: sigReq.agreementVersionId,
          signatureType: input.signatureType,
          typedName: input.typedName ? input.typedName.trim() : null,
          fontId: input.fontId || null,
          storageKey,
          imageSha256,
          documentSha256: sigReq.agreementVersion.contentHash,
          consentTextVersion: 'v1',
          consentTextSha256: STANDARD_CONSENT_SHA256,
          consentedAt: lockedReq.consentedAt,
          signedAt: now,
          ipAddress,
          userAgent,
        },
      });

      // 5. Update SignatureRequest & Party status
      await tx.signatureRequest.update({
        where: { id: lockedReq.id },
        data: {
          status: 'SIGNED',
          signedAt: now,
        },
      });

      await tx.agreementParty.update({
        where: { id: sigReq.agreementPartyId },
        data: {
          status: 'SIGNED',
          signedAt: now,
        },
      });

      await reminderService.cancelPendingForPartyInTx(sigReq.agreementPartyId, tx);

      // 6. Record AGREEMENT_SIGNED audit event with actorType 'PARTY'
      await auditService.createEvent(
        {
          agreementId: sigReq.agreementId,
          eventType: 'AGREEMENT_SIGNED',
          actorType: 'PARTY',
          actorId: null,
          actorName: sigReq.party.name,
          actorEmail: sigReq.party.email,
          ipAddress,
          userAgent,
          payload: {
            partyId: sigReq.agreementPartyId,
            signatureType: input.signatureType,
            imageSha256,
            documentSha256: sigReq.agreementVersion.contentHash,
            signingSequence: lockedReq.signingSequence,
          },
        },
        tx
      );

      // 7. Check completion status across all signers
      const allSignerReqs = await tx.signatureRequest.findMany({
        where: { agreementId: sigReq.agreementId, role: { in: ['SIGNER', 'APPROVER'] } },
      });

      const totalSigners = allSignerReqs.length;
      const completedSigners = allSignerReqs.filter((r) => r.status === 'SIGNED').length;
      const isComplete = totalSigners > 0 && completedSigners >= totalSigners;

      agreementIdToExecute = sigReq.agreementId;
      organizationId = sigReq.organizationId;
      completedVersionId = sigReq.agreementVersionId;
      creatorIdForDoc = freshAgreement.creatorId;
      agreementTitle = freshAgreement.title;
      creatorEmail = sigReq.agreement.creator?.email || '';
      creatorName =
        sigReq.agreement.creator?.profile?.displayName ||
        `${sigReq.agreement.creator?.profile?.firstName || ''} ${sigReq.agreement.creator?.profile?.lastName || ''}`.trim() ||
        creatorEmail;
      signerDisplayName = sigReq.party.name;

      if (isComplete) {
        await tx.agreement.update({
          where: { id: sigReq.agreementId },
          data: {
            status: 'COMPLETED',
            completedAt: now,
            completedSignersCount: completedSigners,
            rowVersion: { increment: 1 },
          },
        });

        await reminderService.cancelPendingForAgreementInTx(sigReq.agreementId, tx);

        await auditService.createEvent(
          {
            agreementId: sigReq.agreementId,
            eventType: 'AGREEMENT_COMPLETED',
            actorType: 'SYSTEM',
            actorId: null,
            actorName: 'Workflow Engine',
            actorEmail: 'system@agree2met.internal',
            payload: {
              completedSigners,
              totalSigners,
              versionNumber: sigReq.agreementVersion.versionNumber,
            },
          },
          tx
        );

        shouldTriggerExecutedPdf = true;
      } else {
        // Advance sequential tier ONLY when all signers in the current sequence tier have signed
        if (freshAgreement.signingOrder === 'SEQUENTIAL') {
          const remainingInTier = allSignerReqs.filter(
            (r) => r.signingSequence === lockedReq.signingSequence && r.status !== 'SIGNED'
          );

          if (remainingInTier.length === 0) {
            const pendingNextReqs = await tx.signatureRequest.findMany({
              where: {
                agreementId: sigReq.agreementId,
                signingSequence: { gt: lockedReq.signingSequence },
                status: { in: ['PENDING', 'SENT', 'VIEWED', 'CONSENTED'] },
              },
              include: { party: true },
              orderBy: { signingSequence: 'asc' },
            });

            if (pendingNextReqs.length > 0) {
              const nextSeq = pendingNextReqs[0].signingSequence;
              const nextBatch = pendingNextReqs.filter((r) => r.signingSequence === nextSeq);
              const pendingToSend = nextBatch.filter((r) => r.status === 'PENDING');

              if (pendingToSend.length > 0) {
                await tx.signatureRequest.updateMany({
                  where: { id: { in: pendingToSend.map((b) => b.id) } },
                  data: { status: 'SENT', sentAt: now },
                });

                await tx.agreementParty.updateMany({
                  where: { id: { in: pendingToSend.map((b) => b.agreementPartyId) } },
                  data: { status: 'SENT' },
                });

                for (const b of pendingToSend) {
                  const nextToken = crypto.randomBytes(32).toString('hex');
                  const nextHash = crypto.createHash('sha256').update(nextToken).digest('hex');
                  await tx.signatureRequest.update({
                    where: { id: b.id },
                    data: { invitationTokenHash: nextHash },
                  });
                  nextSequenceDispatches.push({
                    requestId: b.id,
                    email: b.party.email,
                    name: b.party.name,
                    role: b.role,
                    token: nextToken,
                  });
                }
              }

              await tx.agreement.update({
                where: { id: sigReq.agreementId },
                data: {
                  status: 'PARTIALLY_SIGNED',
                  currentSignerSequence: nextSeq,
                  completedSignersCount: completedSigners,
                  rowVersion: { increment: 1 },
                },
              });

              await reminderService.scheduleAutoRemindersInTx(sigReq.agreementId, tx, { includeExpiration: false });
            } else {
              await tx.agreement.update({
                where: { id: sigReq.agreementId },
                data: {
                  status: 'PARTIALLY_SIGNED',
                  completedSignersCount: completedSigners,
                  rowVersion: { increment: 1 },
                },
              });
            }
          } else {
            await tx.agreement.update({
              where: { id: sigReq.agreementId },
              data: {
                status: 'PARTIALLY_SIGNED',
                completedSignersCount: completedSigners,
                rowVersion: { increment: 1 },
              },
            });
          }
        } else {
          await tx.agreement.update({
            where: { id: sigReq.agreementId },
            data: {
              status: 'PARTIALLY_SIGNED',
              completedSignersCount: completedSigners,
              rowVersion: { increment: 1 },
            },
          });
        }
      }

      // Notify creator in-app + email via transactional outbox
      const signedOutbox = await notificationService.recordInTx(
        {
          kind: 'INTERNAL',
          organizationId: sigReq.organizationId,
          userId: freshAgreement.creatorId,
          agreementId: sigReq.agreementId,
          eventType: 'AGREEMENT_SIGNED',
          title: `Signed: ${sigReq.party.name} signed ${freshAgreement.title}`,
          body: `${sigReq.party.name} recorded their electronic signature on ${freshAgreement.title}.`,
          linkPath: `/app/agreements/${sigReq.agreementId}`,
          dedupeKey: `ag-signed:${lockedReq.id}`,
          emailSubject: `Signed: ${sigReq.party.name} signed ${freshAgreement.title}`,
          emailActionLabel: 'View Agreement',
        },
        tx
      );
      signOutbox.push(...signedOutbox);

      if (isComplete) {
        const compOutbox = await notificationService.recordInTx(
          {
            kind: 'INTERNAL',
            organizationId: sigReq.organizationId,
            userId: freshAgreement.creatorId,
            agreementId: sigReq.agreementId,
            eventType: 'AGREEMENT_COMPLETED',
            title: `Agreement completed: ${freshAgreement.title}`,
            body: `All ${totalSigners} required signers have signed ${freshAgreement.title}. Executed PDF generation is queued.`,
            linkPath: `/app/agreements/${sigReq.agreementId}`,
            dedupeKey: `ag-completed:${sigReq.agreementId}`,
            emailSubject: `Completed: ${freshAgreement.title}`,
            emailActionLabel: 'View Agreement',
          },
          tx
        );
        signOutbox.push(...compOutbox);
      }

      // Queue sequential next-tier invitations as external email outbox entries
      for (const d of nextSequenceDispatches) {
        const signingUrl = `${env.CLIENT_URL || 'http://localhost:5173'}/sign#${d.token}`;
        const seqOutbox = await notificationService.recordInTx(
          {
            kind: 'EXTERNAL_EMAIL',
            organizationId: sigReq.organizationId,
            agreementId: sigReq.agreementId,
            eventType: 'AGREEMENT_SENT',
            recipientEmail: d.email,
            recipientName: d.name,
            subject: `Your turn to sign: ${freshAgreement.title}`,
            html: `
              <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                <h2>It is your turn to sign: ${escapeHtml(freshAgreement.title)}</h2>
                <p>Hello ${escapeHtml(d.name)},</p>
                <p>Previous signers have completed their signatures. It is now your turn to review and sign <strong>${escapeHtml(freshAgreement.title)}</strong>.</p>
                <p><a href="${signingUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Review &amp; Sign Document</a></p>
              </div>
            `,
            text: `Hello ${d.name},\n\nIt is now your turn to sign "${freshAgreement.title}".\n\nSign here:\n${signingUrl}`,
            deliveryKey: `seq-turn:${d.requestId}`,
          },
          tx
        );
        signOutbox.push(...seqOutbox);
      }

      return {
        agreementId: sigReq.agreementId,
        partyId: sigReq.agreementPartyId,
        status: isComplete ? 'COMPLETED' : 'PARTIALLY_SIGNED',
        signedAt: now.toISOString(),
      };
      });
    } catch (err) {
      if (storageKey) {
        await storageService.deleteObject(storageKey).catch(() => {});
      }
      throw err;
    }

    // 8. Outside Transaction: Flush Notification Outbox & Executed PDF Job
    await notificationService.dispatchOutboxItems(signOutbox);
    void creatorEmail;
    void creatorName;
    void agreementTitle;
    void signerDisplayName;

    // Trigger single idempotent EXECUTED_PDF job when completed
    if (shouldTriggerExecutedPdf) {
      try {
        const executedDoc = await prisma.agreementDocument.upsert({
          where: {
            uq_agreement_version_doc: {
              agreementVersionId: completedVersionId,
              documentType: 'EXECUTED_PDF',
              templateVersion: 'v1',
            },
          },
          update: {},
          create: {
            organizationId,
            agreementId: agreementIdToExecute,
            agreementVersionId: completedVersionId,
            documentType: 'EXECUTED_PDF',
            status: 'PENDING',
            requestedBy: creatorIdForDoc,
            templateVersion: 'v1',
          },
        });

        await pdfGenerationQueue.add(
          'generate-executed-pdf',
          {
            documentId: executedDoc.id,
            organizationId,
            agreementId: agreementIdToExecute,
            agreementVersionId: completedVersionId,
            requestedBy: executedDoc.requestedBy,
            templateVersion: 'v1',
          },
          {
            jobId: `pdf-exec-${completedVersionId}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 1000 },
          }
        );
      } catch (err) {
        logger.error({ err, agreementId: agreementIdToExecute }, 'Failed to enqueue executed PDF generation');
      }
    }

    return result;
  }

  /**
   * Declines an agreement, marking it REJECTED, revoking all other tokens, and notifying creator.
   */
  public async declineSigning(
    input: DeclineInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!input.token) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }
    if (!input.reason || input.reason.trim().length < 5) {
      throw new BadRequestError('A decline reason of at least 5 characters is required.');
    }

    const tokenHash = this.hashToken(input.token);
    const now = new Date();
    const cleanReason = input.reason.trim();

    let creatorEmail = '';
    let creatorName = '';
    let agreementId = '';
    let agreementTitle = '';
    let partyName = '';
    const declineOutbox: OutboxDispatchItem[] = [];

    const result = await prisma.$transaction(async (tx) => {
      const sigReq = await tx.signatureRequest.findUnique({
        where: { invitationTokenHash: tokenHash },
        include: {
          party: true,
          agreement: {
            include: { creator: { include: { profile: true } } },
          },
        },
      });

      if (!sigReq || sigReq.status === 'REVOKED' || sigReq.agreement.deletedAt !== null) {
        throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
      }

      if (sigReq.status === 'SIGNED') {
        throw new AppError('You cannot decline an agreement you have already signed.', 409, 'ALREADY_SIGNED');
      }

      // Lock agreement row
      await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${sigReq.agreementId}::uuid FOR UPDATE`;

      // Update signature request to DECLINED
      await tx.signatureRequest.update({
        where: { id: sigReq.id },
        data: {
          status: 'DECLINED',
          declinedAt: now,
          declineReason: cleanReason,
        },
      });

      await tx.agreementParty.update({
        where: { id: sigReq.agreementPartyId },
        data: { status: 'DECLINED' },
      });

      // Transition agreement to REJECTED
      await tx.agreement.update({
        where: { id: sigReq.agreementId },
        data: {
          status: 'REJECTED',
          rejectionReason: cleanReason,
          rowVersion: { increment: 1 },
        },
      });

      // Revoke all other active requests
      await tx.signatureRequest.updateMany({
        where: {
          agreementId: sigReq.agreementId,
          id: { not: sigReq.id },
          status: { in: ['PENDING', 'SENT', 'VIEWED', 'CONSENTED'] },
        },
        data: { status: 'REVOKED' },
      });

      await reminderService.cancelPendingForAgreementInTx(sigReq.agreementId, tx);

      // Record AGREEMENT_DECLINED audit event with actorType 'PARTY'
      await auditService.createEvent(
        {
          agreementId: sigReq.agreementId,
          eventType: 'AGREEMENT_DECLINED',
          actorType: 'PARTY',
          actorId: null,
          actorName: sigReq.party.name,
          actorEmail: sigReq.party.email,
          ipAddress,
          userAgent,
          payload: {
            partyId: sigReq.agreementPartyId,
            reason: cleanReason,
          },
        },
        tx
      );

      agreementId = sigReq.agreementId;
      agreementTitle = sigReq.agreement.title;
      partyName = sigReq.party.name;
      creatorEmail = sigReq.agreement.creator?.email || '';
      creatorName =
        sigReq.agreement.creator?.profile?.displayName ||
        `${sigReq.agreement.creator?.profile?.firstName || ''} ${sigReq.agreement.creator?.profile?.lastName || ''}`.trim() ||
        creatorEmail;

      const decItems = await notificationService.recordInTx(
        {
          kind: 'INTERNAL',
          organizationId: sigReq.organizationId,
          userId: sigReq.agreement.creatorId,
          agreementId: sigReq.agreementId,
          eventType: 'AGREEMENT_DECLINED',
          title: `Declined: ${sigReq.party.name} declined ${sigReq.agreement.title}`,
          body: `${sigReq.party.name} declined to sign. Reason: ${cleanReason}`,
          linkPath: `/app/agreements/${sigReq.agreementId}`,
          dedupeKey: `ag-declined:${sigReq.id}`,
          emailSubject: `Declined: ${sigReq.party.name} declined ${sigReq.agreement.title}`,
          emailActionLabel: 'View Agreement',
        },
        tx
      );
      declineOutbox.push(...decItems);

      return {
        success: true,
        status: 'REJECTED',
        declinedAt: now.toISOString(),
      };
    });

    await notificationService.dispatchOutboxItems(declineOutbox);
    void creatorEmail;
    void creatorName;
    void agreementId;
    void agreementTitle;
    void partyName;

    return result;
  }

  /**
   * Reviewer approval or request for changes.
   */
  public async submitReview(
    input: ReviewInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!input.token) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    const tokenHash = this.hashToken(input.token);
    const now = new Date();

    let creatorEmail = '';
    let creatorName = '';
    let agreementId = '';
    let agreementTitle = '';
    let partyName = '';
    const reviewOutbox: OutboxDispatchItem[] = [];

    const reviewResult = await prisma.$transaction(async (tx) => {
      const sigReq = await tx.signatureRequest.findUnique({
        where: { invitationTokenHash: tokenHash },
        include: {
          party: true,
          agreement: {
            include: { creator: { include: { profile: true } } },
          },
        },
      });

      if (!sigReq || sigReq.status === 'REVOKED' || sigReq.agreement.deletedAt !== null) {
        throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
      }

      if (sigReq.role !== 'REVIEWER') {
        throw new BadRequestError('This action is only permitted for reviewers.');
      }

      if (input.decision === 'CHANGES_REQUESTED' && (!input.comment || input.comment.trim().length < 5)) {
        throw new BadRequestError('A comment of at least 5 characters is required when requesting changes.');
      }

      await tx.reviewResponse.upsert({
        where: { signatureRequestId: sigReq.id },
        update: {
          decision: input.decision,
          comment: input.comment ? input.comment.trim() : null,
        },
        create: {
          signatureRequestId: sigReq.id,
          agreementId: sigReq.agreementId,
          decision: input.decision,
          comment: input.comment ? input.comment.trim() : null,
          createdAt: now,
        },
      });

      if (input.decision === 'CHANGES_REQUESTED') {
        await tx.agreement.update({
          where: { id: sigReq.agreementId },
          data: {
            status: 'DRAFT',
            rowVersion: { increment: 1 },
          },
        });

        await tx.signatureRequest.update({
          where: { id: sigReq.id },
          data: { status: 'DECLINED', declineReason: input.comment?.trim() },
        });

        await auditService.createEvent(
          {
            agreementId: sigReq.agreementId,
            eventType: 'REVIEW_CHANGES_REQUESTED',
            actorType: 'PARTY',
            actorId: null,
            actorName: sigReq.party.name,
            actorEmail: sigReq.party.email,
            ipAddress,
            userAgent,
            payload: {
              partyId: sigReq.agreementPartyId,
              comment: input.comment?.trim(),
            },
          },
          tx
        );
      } else {
        await tx.signatureRequest.update({
          where: { id: sigReq.id },
          data: { status: 'SIGNED', signedAt: now },
        });

        await auditService.createEvent(
          {
            agreementId: sigReq.agreementId,
            eventType: 'REVIEW_APPROVED',
            actorType: 'PARTY',
            actorId: null,
            actorName: sigReq.party.name,
            actorEmail: sigReq.party.email,
            ipAddress,
            userAgent,
            payload: {
              partyId: sigReq.agreementPartyId,
              comment: input.comment?.trim() || null,
            },
          },
          tx
        );
      }

      agreementId = sigReq.agreementId;
      agreementTitle = sigReq.agreement.title;
      partyName = sigReq.party.name;
      creatorEmail = sigReq.agreement.creator?.email || '';
      creatorName =
        sigReq.agreement.creator?.profile?.displayName ||
        `${sigReq.agreement.creator?.profile?.firstName || ''} ${sigReq.agreement.creator?.profile?.lastName || ''}`.trim() ||
        creatorEmail;

      const decisionLabel = input.decision === 'APPROVED' ? 'approved' : 'requested changes on';
      const reviewEventType = input.decision === 'APPROVED' ? 'REVIEW_APPROVED' : 'REVIEW_CHANGES_REQUESTED';
      const revItems = await notificationService.recordInTx(
        {
          kind: 'INTERNAL',
          organizationId: sigReq.organizationId,
          userId: sigReq.agreement.creatorId,
          agreementId: sigReq.agreementId,
          eventType: reviewEventType,
          title: `Review submitted: ${sigReq.party.name} ${decisionLabel} ${sigReq.agreement.title}`,
          body: input.comment?.trim()
            ? `${sigReq.party.name} ${decisionLabel} the agreement. Comment: ${input.comment.trim()}`
            : `${sigReq.party.name} ${decisionLabel} the agreement.`,
          linkPath: `/app/agreements/${sigReq.agreementId}`,
          dedupeKey: `review:${sigReq.id}:${input.decision}`,
          emailSubject: `Review submitted: ${sigReq.party.name} ${decisionLabel} ${sigReq.agreement.title}`,
          emailActionLabel: 'View Agreement',
        },
        tx
      );
      reviewOutbox.push(...revItems);

      return {
        success: true,
        decision: input.decision,
      };
    });

    await notificationService.dispatchOutboxItems(reviewOutbox);
    void creatorEmail;
    void creatorName;
    void agreementId;
    void agreementTitle;
    void partyName;

    return reviewResult;
  }

  /**
   * Generates a 5-minute presigned download URL for completed agreement documents.
   */
  public async getDownloadUrl(token: string) {
    if (!token) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    const tokenHash = this.hashToken(token);
    const sigReq = await prisma.signatureRequest.findUnique({
      where: { invitationTokenHash: tokenHash },
      include: { agreement: true },
    });

    if (!sigReq || sigReq.status === 'REVOKED' || sigReq.agreement.deletedAt !== null) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    if (sigReq.agreement.status !== 'COMPLETED') {
      throw new BadRequestError('Agreement is not completed yet. Download is only available once fully executed.');
    }

    const doc = await prisma.agreementDocument.findFirst({
      where: {
        agreementId: sigReq.agreementId,
        documentType: 'EXECUTED_PDF',
        status: 'READY',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!doc || !doc.storageKey) {
      throw new AppError(
        'Executed document is still being finalized. Please check back shortly.',
        409,
        'DOCUMENT_FINALIZING'
      );
    }

    const filename = `${sigReq.agreement.referenceNumber || 'agreement'}-executed.pdf`;
    const downloadUrl = await storageService.getPresignedUrl(doc.storageKey, 300);

    return {
      downloadUrl,
      filename,
      fileSizeBytes: doc.fileSizeBytes ? Number(doc.fileSizeBytes) : null,
      sha256: doc.sha256,
    };
  }

  /**
   * Generates a 5-minute presigned download/preview URL for an agreement attachment accessible
   * to a valid invitation holder (logs ACTOR_TYPE: PARTY audit event).
   */
  public async getAttachmentDownloadUrl(
    token: string,
    attachmentId: string,
    disposition: 'inline' | 'attachment' = 'attachment',
    ipAddress?: string,
    userAgent?: string,
  ) {
    if (!token) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    const tokenHash = this.hashToken(token);
    const sigReq = await prisma.signatureRequest.findUnique({
      where: { invitationTokenHash: tokenHash },
      include: { agreement: true, party: true },
    });

    if (!sigReq || sigReq.status === 'REVOKED' || sigReq.agreement.deletedAt !== null) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    if (
      sigReq.status === 'EXPIRED' ||
      (sigReq.tokenExpiresAt && sigReq.tokenExpiresAt < new Date() && sigReq.status !== 'SIGNED')
    ) {
      throw new AppError(GENERIC_INVALID_LINK_MESSAGE, 404, 'INVALID_LINK');
    }

    if (sigReq.accessCodeHash && !sigReq.consentedAt && sigReq.status !== 'SIGNED') {
      throw new UnauthorizedError('Session verification is required before downloading attachments.');
    }

    return attachmentService.downloadAttachmentForSigningParty(
      {
        agreementId: sigReq.agreementId,
        organizationId: sigReq.organizationId,
        agreementPartyId: sigReq.agreementPartyId,
        party: {
          name: sigReq.party.name,
          email: sigReq.party.email,
        },
      },
      attachmentId,
      disposition,
      ipAddress,
      userAgent,
    );
  }
}

export const signingService = new SigningService();
