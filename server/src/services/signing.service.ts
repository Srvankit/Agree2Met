import crypto from 'crypto';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { storageService } from './storage.service.js';
import { auditService } from './audit.service.js';
import { enqueueTransactionalEmail, pdfGenerationQueue } from '../queues/index.js';
import { AppError, NotFoundError, BadRequestError, UnauthorizedError } from '../errors/app-error.js';
import { logger } from '../utils/logger.js';

export const STANDARD_ELECTRONIC_DISCLOSURE_TEXT = `ELECTRONIC RECORD AND SIGNATURE DISCLOSURE
By checking this box, you agree to review and electronically sign this agreement. You acknowledge that your electronic signature is legally binding to the same extent as a physical handwritten signature under the Electronic Signatures in Global and National Commerce Act (ESIGN Act, 15 U.S.C. § 7001 et seq.) and the Uniform Electronic Transactions Act (UETA). You confirm that you have read and understood all clauses and terms within this agreement snapshot and consent to receive documents electronically.`;

export const STANDARD_CONSENT_SHA256 = crypto
  .createHash('sha256')
  .update(STANDARD_ELECTRONIC_DISCLOSURE_TEXT)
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
   * Validates base64 image data URL and converts to Buffer.
   */
  private parseSignatureImage(dataUrl: string): Buffer {
    const matches = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
    if (!matches) {
      throw new BadRequestError('Invalid signature image format. Must be a valid PNG or JPEG data URL.');
    }
    const buffer = Buffer.from(matches[2], 'base64');
    if (buffer.length > 300 * 1024) {
      throw new BadRequestError('Signature image exceeds the maximum permitted size of 300 KB.');
    }
    return buffer;
  }

  /**
   * Resolves an unauthenticated signing token, enforcing access codes,
   * expiry checks, and recording first-view timestamps.
   */
  public async openSigningSession(
    input: OpenSigningInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!input.token) {
      throw new NotFoundError('Invitation token is required.');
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
      throw new NotFoundError('Invitation not found or has expired.');
    }

    // Expiry check
    if (sigReq.status === 'EXPIRED' || sigReq.tokenExpiresAt < new Date()) {
      throw new AppError('This invitation has expired.', 410, 'INVITATION_EXPIRED');
    }

    // Revocation check
    if (sigReq.status === 'REVOKED') {
      throw new AppError('This invitation has been revoked by the sender.', 410, 'INVITATION_REVOKED');
    }

    // Declined check
    if (sigReq.status === 'DECLINED') {
      throw new AppError('This invitation was previously declined.', 410, 'INVITATION_DECLINED');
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
        await prisma.signatureRequest.update({
          where: { id: sigReq.id },
          data: { accessCodeAttempts: { increment: 1 } },
        });
        throw new UnauthorizedError('Invalid access code. Please check your credentials and try again.');
      }

      // Successful verification resets attempt counter
      await prisma.signatureRequest.update({
        where: { id: sigReq.id },
        data: { accessCodeAttempts: 0 },
      });
    }

    // First-view tracking
    if (sigReq.status === 'SENT' || !sigReq.firstViewedAt) {
      await prisma.$transaction(async (tx) => {
        await tx.signatureRequest.update({
          where: { id: sigReq.id },
          data: {
            status: sigReq.status === 'SENT' ? 'VIEWED' : sigReq.status,
            firstViewedAt: sigReq.firstViewedAt || new Date(),
          },
        });

        await tx.agreementParty.update({
          where: { id: sigReq.agreementPartyId },
          data: { status: 'VIEWED' },
        });

        await auditService.createEvent(
          {
            agreementId: sigReq.agreementId,
            eventType: 'INVITATION_VIEWED',
            actorType: 'COUNTERPARTY',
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
      });
    }

    const content = (sigReq.agreementVersion.content as any) || {};

    return {
      requiresAccessCode: false,
      agreementId: sigReq.agreementId,
      versionNumber: sigReq.agreementVersion.versionNumber,
      title: content.title || sigReq.agreement.title,
      referenceNumber: sigReq.agreement.referenceNumber,
      status: sigReq.agreement.status,
      contentHash: sigReq.agreementVersion.contentHash,
      effectiveDate: content.effectiveDate || null,
      expirationDate: content.expirationDate || null,
      parties: content.parties || [],
      clauses: content.clauses || [],
      paymentTerms: content.paymentTerms || null,
      participant: {
        id: sigReq.agreementPartyId,
        name: sigReq.party.name,
        companyName: sigReq.party.companyName,
        email: sigReq.party.email,
        role: sigReq.role,
        signingSequence: sigReq.signingSequence,
        status: sigReq.status === 'SENT' ? 'VIEWED' : sigReq.status,
        consentedAt: sigReq.consentedAt,
        signedAt: sigReq.signedAt,
      },
      consentText: STANDARD_ELECTRONIC_DISCLOSURE_TEXT,
      consentTextVersion: 'v1',
      consentTextSha256: STANDARD_CONSENT_SHA256,
    };
  }

  /**
   * Records affirmative consent to electronic record and signature disclosure.
   */
  public async recordConsent(
    input: ConsentInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    const tokenHash = this.hashToken(input.token);
    const sigReq = await prisma.signatureRequest.findUnique({
      where: { invitationTokenHash: tokenHash },
      include: { party: true },
    });

    if (!sigReq) {
      throw new NotFoundError('Invitation not found.');
    }

    if (sigReq.status === 'SIGNED') {
      throw new BadRequestError('Agreement has already been signed.');
    }

    const consentedAt = new Date();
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
          actorType: 'COUNTERPARTY',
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
    });

    return {
      success: true,
      consentedAt: consentedAt.toISOString(),
      consentTextSha256: STANDARD_CONSENT_SHA256,
    };
  }

  /**
   * Executes electronic signing with concurrency row lock (FOR UPDATE),
   * S3 signature image persistence, sequential queue advancement, and executed PDF trigger.
   */
  public async executeSigning(
    input: SignInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!input.token) {
      throw new BadRequestError('Invitation token is required.');
    }

    const tokenHash = this.hashToken(input.token);
    const now = new Date();

    let shouldTriggerExecutedPdf = false;
    let agreementIdToExecute = '';
    let organizationId = '';
    let completedVersionId = '';
    let agreementTitle = '';
    let nextSequenceDispatches: Array<{ email: string; name: string; token: string }> = [];

    const result = await prisma.$transaction(async (tx) => {
      // 1. Resolve and lock SignatureRequest
      const sigReq = await tx.signatureRequest.findUnique({
        where: { invitationTokenHash: tokenHash },
        include: {
          agreement: true,
          party: true,
          agreementVersion: true,
        },
      });

      if (!sigReq) {
        throw new NotFoundError('Invitation not found or has expired.');
      }

      if (sigReq.status === 'SIGNED') {
        throw new BadRequestError('You have already signed this document.');
      }

      if (sigReq.status === 'REVOKED' || sigReq.status === 'EXPIRED') {
        throw new AppError(`Cannot sign: invitation is ${sigReq.status.toLowerCase()}.`, 410, 'INVITATION_INVALID');
      }

      // 2. Concurrency lock on Agreement (SELECT ... FOR UPDATE)
      await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${sigReq.agreementId}::uuid FOR UPDATE`;

      const freshAgreement = await tx.agreement.findUnique({
        where: { id: sigReq.agreementId },
      });

      if (!freshAgreement) {
        throw new NotFoundError('Agreement not found.');
      }

      // Sequential signing sequence validation
      if (freshAgreement.signingOrder === 'SEQUENTIAL') {
        if (sigReq.signingSequence !== freshAgreement.currentSignerSequence) {
          throw new AppError(
            `It is not yet your turn to sign. Current sequence is ${freshAgreement.currentSignerSequence}.`,
            409,
            'SEQUENTIAL_ORDER_CONFLICT'
          );
        }
      }

      // 3. Process Signature Image and Storage
      let storageKey: string | null = null;
      let imageSha256: string | null = null;

      if (input.signatureType === 'DRAWN' || input.signatureType === 'UPLOADED') {
        if (!input.signatureData) {
          throw new BadRequestError('Signature image data is required.');
        }
        const imgBuffer = this.parseSignatureImage(input.signatureData);
        imageSha256 = crypto.createHash('sha256').update(imgBuffer).digest('hex');
        storageKey = `signatures/${sigReq.organizationId}/${sigReq.agreementId}/${sigReq.agreementPartyId}.png`;
        await storageService.putObject(storageKey, imgBuffer, 'image/png');
      } else if (input.signatureType === 'TYPED') {
        if (!input.typedName || input.typedName.trim().length === 0) {
          throw new BadRequestError('Typed name is required for typed signatures.');
        }
        // Minimal fallback image for typed signatures
        const placeholderBuf = Buffer.from(input.typedName.trim());
        imageSha256 = crypto.createHash('sha256').update(placeholderBuf).digest('hex');
        storageKey = `signatures/${sigReq.organizationId}/${sigReq.agreementId}/${sigReq.agreementPartyId}-typed.txt`;
        await storageService.putObject(storageKey, placeholderBuf, 'text/plain');
      }

      // 4. Create Signature record
      await tx.signature.create({
        data: {
          signatureRequestId: sigReq.id,
          agreementId: sigReq.agreementId,
          agreementVersionId: sigReq.agreementVersionId,
          signatureType: input.signatureType,
          typedName: input.typedName || null,
          fontId: input.fontId || null,
          storageKey,
          imageSha256,
          documentSha256: sigReq.agreementVersion.contentHash,
          consentTextVersion: 'v1',
          consentTextSha256: STANDARD_CONSENT_SHA256,
          consentedAt: sigReq.consentedAt || now,
          signedAt: now,
          ipAddress,
          userAgent,
        },
      });

      // 5. Update SignatureRequest & Party status
      await tx.signatureRequest.update({
        where: { id: sigReq.id },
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

      // 6. Record AGREEMENT_SIGNED audit event
      await auditService.createEvent(
        {
          agreementId: sigReq.agreementId,
          eventType: 'AGREEMENT_SIGNED',
          actorType: 'COUNTERPARTY',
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
            signingSequence: sigReq.signingSequence,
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
      const isComplete = completedSigners >= totalSigners;

      agreementIdToExecute = sigReq.agreementId;
      organizationId = sigReq.organizationId;
      completedVersionId = sigReq.agreementVersionId;
      agreementTitle = freshAgreement.title;

      if (isComplete) {
        // Complete Agreement
        await tx.agreement.update({
          where: { id: sigReq.agreementId },
          data: {
            status: 'COMPLETED',
            completedAt: now,
            completedSignersCount: completedSigners,
            rowVersion: { increment: 1 },
          },
        });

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
        // Advance sequential queue if applicable
        if (freshAgreement.signingOrder === 'SEQUENTIAL') {
          const nextSeq = sigReq.signingSequence + 1;
          const nextBatch = await tx.signatureRequest.findMany({
            where: { agreementId: sigReq.agreementId, signingSequence: nextSeq, status: 'PENDING' },
            include: { party: true },
          });

          if (nextBatch.length > 0) {
            await tx.signatureRequest.updateMany({
              where: { agreementId: sigReq.agreementId, signingSequence: nextSeq, status: 'PENDING' },
              data: { status: 'SENT', sentAt: now },
            });

            await tx.agreementParty.updateMany({
              where: { id: { in: nextBatch.map((b) => b.agreementPartyId) } },
              data: { status: 'SENT' },
            });

            // Prepare next sequence dispatches
            for (const b of nextBatch) {
              // Rotate token for next sequence
              const nextToken = crypto.randomBytes(32).toString('hex');
              const nextHash = crypto.createHash('sha256').update(nextToken).digest('hex');
              await tx.signatureRequest.update({
                where: { id: b.id },
                data: { invitationTokenHash: nextHash },
              });
              nextSequenceDispatches.push({
                email: b.party.email,
                name: b.party.name,
                token: nextToken,
              });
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
          // Parallel signing update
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

      return {
        agreementId: sigReq.agreementId,
        partyId: sigReq.agreementPartyId,
        status: isComplete ? 'COMPLETED' : 'PARTIALLY_SIGNED',
        signedAt: now.toISOString(),
      };
    });

    // 8. Outside Transaction: Dispatches and Jobs
    const clientUrl = env.CLIENT_URL || 'http://localhost:5173';

    // Dispatch next sequence emails
    for (const d of nextSequenceDispatches) {
      const signingUrl = `${clientUrl}/sign#${d.token}`;
      await enqueueTransactionalEmail({
        to: d.email,
        subject: `Your turn to sign: ${agreementTitle}`,
        html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2>It is your turn to sign: ${agreementTitle}</h2>
            <p>Hello ${d.name},</p>
            <p>Previous signers have completed their signatures. It is now your turn to review and sign <strong>${agreementTitle}</strong>.</p>
            <p><a href="${signingUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Review & Sign Document</a></p>
          </div>
        `,
        text: `Hello ${d.name},\n\nIt is now your turn to sign "${agreementTitle}".\n\nSign here:\n${signingUrl}`,
      }).catch((err) => logger.error({ err, email: d.email }, 'Failed to enqueue sequential invite email'));
    }

    // Trigger executed PDF generation when completed
    if (shouldTriggerExecutedPdf) {
      try {
        const executedDoc = await prisma.agreementDocument.create({
          data: {
            organizationId,
            agreementId: agreementIdToExecute,
            agreementVersionId: completedVersionId,
            documentType: 'EXECUTED_PDF',
            status: 'PENDING',
            requestedBy: (await prisma.agreement.findUnique({ where: { id: agreementIdToExecute } }))!.creatorId,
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
            jobId: `pdf-exec-${executedDoc.id}`,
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
   * Declines an agreement, marking it REJECTED and revoking all other tokens.
   */
  public async declineSigning(
    input: DeclineInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!input.token) {
      throw new BadRequestError('Invitation token is required.');
    }
    if (!input.reason || input.reason.trim().length < 5) {
      throw new BadRequestError('A decline reason of at least 5 characters is required.');
    }

    const tokenHash = this.hashToken(input.token);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const sigReq = await tx.signatureRequest.findUnique({
        where: { invitationTokenHash: tokenHash },
        include: { party: true, agreement: true },
      });

      if (!sigReq) {
        throw new NotFoundError('Invitation not found or has expired.');
      }

      if (sigReq.status === 'SIGNED') {
        throw new BadRequestError('You cannot decline an agreement you have already signed.');
      }

      // Lock agreement row
      await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${sigReq.agreementId}::uuid FOR UPDATE`;

      // Update signature request to DECLINED
      await tx.signatureRequest.update({
        where: { id: sigReq.id },
        data: {
          status: 'DECLINED',
          declinedAt: now,
          declineReason: input.reason.trim(),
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
          rejectionReason: input.reason.trim(),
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

      // Record AGREEMENT_DECLINED audit event
      await auditService.createEvent(
        {
          agreementId: sigReq.agreementId,
          eventType: 'AGREEMENT_DECLINED',
          actorType: 'COUNTERPARTY',
          actorId: null,
          actorName: sigReq.party.name,
          actorEmail: sigReq.party.email,
          ipAddress,
          userAgent,
          payload: {
            partyId: sigReq.agreementPartyId,
            reason: input.reason.trim(),
          },
        },
        tx
      );

      return {
        success: true,
        status: 'REJECTED',
        declinedAt: now.toISOString(),
      };
    });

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
      throw new BadRequestError('Invitation token is required.');
    }

    const tokenHash = this.hashToken(input.token);
    const now = new Date();

    return prisma.$transaction(async (tx) => {
      const sigReq = await tx.signatureRequest.findUnique({
        where: { invitationTokenHash: tokenHash },
        include: { party: true, agreement: true },
      });

      if (!sigReq) {
        throw new NotFoundError('Invitation not found or has expired.');
      }

      if (sigReq.role !== 'REVIEWER') {
        throw new BadRequestError('This action is only permitted for reviewers.');
      }

      if (input.decision === 'CHANGES_REQUESTED' && (!input.comment || input.comment.trim().length < 5)) {
        throw new BadRequestError('A comment of at least 5 characters is required when requesting changes.');
      }

      // Record ReviewResponse
      await tx.reviewResponse.create({
        data: {
          signatureRequestId: sigReq.id,
          agreementId: sigReq.agreementId,
          decision: input.decision,
          comment: input.comment ? input.comment.trim() : null,
          createdAt: now,
        },
      });

      if (input.decision === 'CHANGES_REQUESTED') {
        // Transition agreement back to DRAFT or PENDING_REVIEW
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
            actorType: 'COUNTERPARTY',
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
        // APPROVED
        await tx.signatureRequest.update({
          where: { id: sigReq.id },
          data: { status: 'SIGNED', signedAt: now },
        });

        await auditService.createEvent(
          {
            agreementId: sigReq.agreementId,
            eventType: 'REVIEW_APPROVED',
            actorType: 'COUNTERPARTY',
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

      return {
        success: true,
        decision: input.decision,
      };
    });
  }

  /**
   * Generates a 5-minute presigned download URL for completed agreement documents.
   */
  public async getDownloadUrl(token: string) {
    if (!token) {
      throw new NotFoundError('Token is required.');
    }

    const tokenHash = this.hashToken(token);
    const sigReq = await prisma.signatureRequest.findUnique({
      where: { invitationTokenHash: tokenHash },
      include: { agreement: true },
    });

    if (!sigReq) {
      throw new NotFoundError('Invitation not found.');
    }

    if (sigReq.agreement.status !== 'COMPLETED') {
      throw new BadRequestError('Agreement is not completed yet. Download is only available once fully executed.');
    }

    // Look for EXECUTED_PDF or fallback to GENERATED_PDF
    const doc = await prisma.agreementDocument.findFirst({
      where: {
        agreementId: sigReq.agreementId,
        status: 'READY',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!doc || !doc.storageKey) {
      throw new NotFoundError('Executed document is still being generated. Please check back shortly.');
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
}

export const signingService = new SigningService();
