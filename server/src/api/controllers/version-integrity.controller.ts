import { Request, Response, NextFunction } from 'express';
import { versionOpsService } from '../../services/version-ops.service.js';
import { integrityService } from '../../services/integrity.service.js';
import { sendSuccess } from '../../utils/response.js';
import { getAgreementParamsSchema } from '../../validators/agreement.validator.js';
import {
  getVersionParamsSchema,
  integrityCheckParamSchema,
  versionCompareQuerySchema,
  versionRestoreBodySchema,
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

export class VersionIntegrityController {
  public async restoreVersion(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const params = getVersionParamsSchema.parse(req.params);
      const body = versionRestoreBodySchema.parse(req.body || {});
      const { actorName, actorEmail } = getActorInfo(req);
      const idempotencyKey = req.header('Idempotency-Key');

      const result = await versionOpsService.restoreVersionAsNewDraft(
        req.organization!.id,
        req.user!.id,
        req.orgMember!.role,
        actorName,
        actorEmail,
        params.id,
        params.versionNumber,
        body,
        idempotencyKey,
        req.ip,
        req.header('user-agent'),
      );

      if (result.isReplay) {
        res.setHeader('Idempotent-Replay', 'true');
      }

      sendSuccess(
        res,
        result.agreement,
        `Version v${params.versionNumber} restored as a new draft agreement.`,
        result.status,
      );
    } catch (error) {
      next(error);
    }
  }

  public async compareVersions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = getAgreementParamsSchema.parse(req.params);
      const { from, to } = versionCompareQuerySchema.parse(req.query);
      const diff = await versionOpsService.compareVersions(req.organization!.id, id, from, to);
      sendSuccess(res, diff, 'Version comparison computed successfully.');
    } catch (error) {
      next(error);
    }
  }

  public async triggerIntegrityCheck(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = getAgreementParamsSchema.parse(req.params);
      const check = await integrityService.enqueueIntegrityCheck(
        req.organization!.id,
        req.user!.id,
        req.orgMember!.role,
        id,
      );
      sendSuccess(res, check, 'Cryptographic integrity check queued.', 202);
    } catch (error) {
      next(error);
    }
  }

  public async listIntegrityChecks(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = getAgreementParamsSchema.parse(req.params);
      const checks = await integrityService.listIntegrityChecks(req.organization!.id, id);
      sendSuccess(res, checks, 'Integrity check history retrieved.');
    } catch (error) {
      next(error);
    }
  }

  public async getIntegrityCheck(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id, checkId } = integrityCheckParamSchema.parse(req.params);
      const check = await integrityService.getIntegrityCheckById(req.organization!.id, id, checkId!);
      sendSuccess(res, check, 'Integrity check status retrieved.');
    } catch (error) {
      next(error);
    }
  }
}

export const versionIntegrityController = new VersionIntegrityController();
