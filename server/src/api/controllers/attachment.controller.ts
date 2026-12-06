import { Request, Response, NextFunction } from 'express';
import { attachmentService } from '../../services/attachment.service.js';
import { ForbiddenError } from '../../errors/app-error.js';
import { sendSuccess } from '../../utils/response.js';
import { getAgreementParamsSchema } from '../../validators/agreement.validator.js';
import {
  attachmentDownloadQuerySchema,
  attachmentIdParamSchema,
  listDocumentsLibraryQuerySchema,
  orgStorageSettingsUpdateSchema,
} from '../validators/attachment.validator.js';

function getActorInfo(req: Request) {
  const user: any = req.user;
  const actorName =
    user?.profile?.displayName ||
    `${user?.profile?.firstName || ''} ${user?.profile?.lastName || ''}`.trim() ||
    user?.email ||
    'Agree2Met User';
  return {
    actorName,
    actorEmail: user?.email || '',
  };
}

export class AttachmentController {
  public async uploadAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = getAgreementParamsSchema.parse(req.params);
      const { actorName, actorEmail } = getActorInfo(req);
      const created = await attachmentService.uploadFromRequest(req, res, {
        organizationId: req.organization!.id,
        userId: req.user!.id,
        userRole: req.orgMember!.role,
        actorName,
        actorEmail,
        agreementId: id,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      });
      sendSuccess(res, created, 'Attachment uploaded successfully.', 201);
    } catch (error) {
      next(error);
    }
  }

  public async listAttachments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = getAgreementParamsSchema.parse(req.params);
      const attachments = await attachmentService.listAgreementAttachments(req.organization!.id, id);
      sendSuccess(res, attachments, 'Agreement attachments retrieved successfully.');
    } catch (error) {
      next(error);
    }
  }

  public async downloadAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id, attachmentId } = attachmentIdParamSchema.parse(req.params);
      const { disposition } = attachmentDownloadQuerySchema.parse(req.query);
      const { actorName, actorEmail } = getActorInfo(req);

      const data = await attachmentService.getAttachmentDownloadUrl(
        req.organization!.id,
        req.user!.id,
        actorName,
        actorEmail,
        id,
        attachmentId,
        disposition,
        req.ip,
        req.header('user-agent'),
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      sendSuccess(res, data, 'Presigned attachment URL generated.');
    } catch (error) {
      next(error);
    }
  }

  public async deleteAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id, attachmentId } = attachmentIdParamSchema.parse(req.params);
      const { actorName, actorEmail } = getActorInfo(req);
      const result = await attachmentService.softDeleteAttachment(
        req.organization!.id,
        req.user!.id,
        req.orgMember!.role,
        actorName,
        actorEmail,
        id,
        attachmentId,
        req.ip,
        req.header('user-agent'),
      );
      sendSuccess(res, result, 'Attachment moved to soft-deleted retention queue.');
    } catch (error) {
      next(error);
    }
  }

  public async getStorageUsage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const usage = await attachmentService.getStorageUsage(req.organization!.id);
      sendSuccess(res, usage, 'Organization storage usage retrieved.');
    } catch (error) {
      next(error);
    }
  }

  public async listLibrary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = listDocumentsLibraryQuerySchema.parse(req.query);
      const result = await attachmentService.listUnifiedLibrary(req.organization!.id, query);
      sendSuccess(res, result, 'Unified documents library retrieved.');
    } catch (error) {
      next(error);
    }
  }

  public async getOrgStorageSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = getAgreementParamsSchema.parse(req.params);
      const membership = await prismaMembershipCheck(id, req.user!.id);
      const settings = await attachmentService.getOrCreateOrgStorageSettings(membership.organizationId);
      sendSuccess(res, settings, 'Organization storage settings retrieved.');
    } catch (error) {
      next(error);
    }
  }

  public async updateOrgStorageSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = getAgreementParamsSchema.parse(req.params);
      const membership = await prismaMembershipCheck(id, req.user!.id);
      if (!['OWNER', 'ADMIN'].includes(membership.role)) {
        throw new ForbiddenError('Only Organization Owners and Admins can update storage settings.');
      }
      const body = orgStorageSettingsUpdateSchema.parse(req.body);
      const updated = await attachmentService.updateOrgStorageSettings(
        membership.organizationId,
        req.user!.id,
        membership.role,
        body,
        req.ip,
      );
      sendSuccess(res, updated, 'Organization storage settings updated.');
    } catch (error) {
      next(error);
    }
  }
}

async function prismaMembershipCheck(organizationId: string, userId: string) {
  const { prisma } = await import('../../config/db.js');
  const { NotFoundError } = await import('../../errors/app-error.js');
  const membership = await prisma.organizationMember.findUnique({
    where: { uq_org_user: { organizationId, userId } },
    include: { organization: { select: { isActive: true } } },
  });
  if (!membership || !membership.isActive || !membership.organization.isActive) {
    throw new NotFoundError('Organization not found.');
  }
  return membership;
}

export const attachmentController = new AttachmentController();
