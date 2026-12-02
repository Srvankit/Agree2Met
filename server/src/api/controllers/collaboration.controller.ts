import { Request, Response, NextFunction } from 'express';
import { collaborationService } from '../../services/collaboration.service.js';
import { sendSuccess } from '../../utils/response.js';

export class CollaborationController {
  public async sendForSignature(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.organization!.id;
      const userId = req.user!.id;
      const userRole = req.orgMember!.role;
      const actorName =
        req.user!.profile?.displayName ||
        `${req.user!.profile?.firstName} ${req.user!.profile?.lastName}`.trim() ||
        req.user!.email;
      const actorEmail = req.user!.email;
      const agreementId = req.params.id;
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await collaborationService.sendAgreementForSignature(
        orgId,
        userId,
        userRole,
        actorName,
        actorEmail,
        agreementId,
        req.body,
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, 'Agreement sent for signatures successfully.', 200);
    } catch (error) {
      next(error);
    }
  }

  public async resendInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.organization!.id;
      const userId = req.user!.id;
      const userRole = req.orgMember!.role;
      const actorName =
        req.user!.profile?.displayName ||
        `${req.user!.profile?.firstName} ${req.user!.profile?.lastName}`.trim() ||
        req.user!.email;
      const actorEmail = req.user!.email;
      const agreementId = req.params.id;
      const partyId = req.params.partyId;
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await collaborationService.resendInvitation(
        orgId,
        userId,
        userRole,
        actorName,
        actorEmail,
        agreementId,
        partyId,
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, result.message, 200);
    } catch (error) {
      next(error);
    }
  }

  public async revokeInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.organization!.id;
      const userId = req.user!.id;
      const userRole = req.orgMember!.role;
      const actorName =
        req.user!.profile?.displayName ||
        `${req.user!.profile?.firstName} ${req.user!.profile?.lastName}`.trim() ||
        req.user!.email;
      const actorEmail = req.user!.email;
      const agreementId = req.params.id;
      const partyId = req.params.partyId;
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await collaborationService.revokeInvitation(
        orgId,
        userId,
        userRole,
        actorName,
        actorEmail,
        agreementId,
        partyId,
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, result.message, 200);
    } catch (error) {
      next(error);
    }
  }

  public async getSigningStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.organization!.id;
      const agreementId = req.params.id;

      const result = await collaborationService.getSigningStatus(orgId, agreementId);
      sendSuccess(res, result, 'Agreement signing status retrieved successfully.', 200);
    } catch (error) {
      next(error);
    }
  }

  public async cancelAgreement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.organization!.id;
      const userId = req.user!.id;
      const userRole = req.orgMember!.role;
      const actorName =
        req.user!.profile?.displayName ||
        `${req.user!.profile?.firstName} ${req.user!.profile?.lastName}`.trim() ||
        req.user!.email;
      const actorEmail = req.user!.email;
      const agreementId = req.params.id;
      const reason = req.body?.reason;
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await collaborationService.cancelAgreement(
        orgId,
        userId,
        userRole,
        actorName,
        actorEmail,
        agreementId,
        reason,
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, result.message, 200);
    } catch (error) {
      next(error);
    }
  }
}

export const collaborationController = new CollaborationController();
