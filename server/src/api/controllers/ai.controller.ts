import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/db.js';
import { ForbiddenError, NotFoundError } from '../../errors/app-error.js';
import { sendSuccess } from '../../utils/response.js';
import { aiService } from '../../services/ai/ai.service.js';
import {
  aiUuidParamSchema,
  chatRequestSchema,
  draftClauseRequestSchema,
  explainClauseRequestSchema,
  listConversationsQuerySchema,
  messageFeedbackSchema,
  renameConversationSchema,
  reviewRisksRequestSchema,
  summarizeRequestSchema,
  updateOrgAiSettingsSchema,
} from '../validators/ai.validator.js';

function getActorDisplayName(req: Request): string {
  const user: any = req.user;
  return (
    user?.profile?.displayName ||
    `${user?.profile?.firstName || ''} ${user?.profile?.lastName || ''}`.trim() ||
    user?.email ||
    'Agree2Met User'
  );
}

function attachClientAbortController(req: Request, res: Response): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort(new Error('Client closed request'));
    }
  };
  res.on('close', onClose);
  return {
    signal: controller.signal,
    cleanup: () => {
      res.removeListener('close', onClose);
    },
  };
}

export class AiController {
  public async draftClause(req: Request, res: Response, next: NextFunction): Promise<void> {
    const abortHandle = attachClientAbortController(req, res);
    try {
      const parsed = draftClauseRequestSchema.parse(req.body);
      const data = await aiService.executeAssistance({
        organizationId: req.organization!.id,
        userId: req.user!.id,
        userRole: req.orgMember!.role,
        userName: getActorDisplayName(req),
        userEmail: req.user!.email,
        input: {
          mode: 'draft-clause',
          ...parsed,
          signal: abortHandle.signal,
          ipAddress: req.ip,
          userAgent: req.header('user-agent'),
        },
      });
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    } finally {
      abortHandle.cleanup();
    }
  }

  public async explainClause(req: Request, res: Response, next: NextFunction): Promise<void> {
    const abortHandle = attachClientAbortController(req, res);
    try {
      const parsed = explainClauseRequestSchema.parse(req.body);
      const data = await aiService.executeAssistance({
        organizationId: req.organization!.id,
        userId: req.user!.id,
        userRole: req.orgMember!.role,
        userName: getActorDisplayName(req),
        userEmail: req.user!.email,
        input: {
          mode: 'explain-clause',
          ...parsed,
          signal: abortHandle.signal,
          ipAddress: req.ip,
          userAgent: req.header('user-agent'),
        },
      });
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    } finally {
      abortHandle.cleanup();
    }
  }

  public async summarize(req: Request, res: Response, next: NextFunction): Promise<void> {
    const abortHandle = attachClientAbortController(req, res);
    try {
      const parsed = summarizeRequestSchema.parse(req.body);
      const data = await aiService.executeAssistance({
        organizationId: req.organization!.id,
        userId: req.user!.id,
        userRole: req.orgMember!.role,
        userName: getActorDisplayName(req),
        userEmail: req.user!.email,
        input: {
          mode: 'summarize',
          ...parsed,
          signal: abortHandle.signal,
          ipAddress: req.ip,
          userAgent: req.header('user-agent'),
        },
      });
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    } finally {
      abortHandle.cleanup();
    }
  }

  public async reviewRisks(req: Request, res: Response, next: NextFunction): Promise<void> {
    const abortHandle = attachClientAbortController(req, res);
    try {
      const parsed = reviewRisksRequestSchema.parse(req.body);
      const data = await aiService.executeAssistance({
        organizationId: req.organization!.id,
        userId: req.user!.id,
        userRole: req.orgMember!.role,
        userName: getActorDisplayName(req),
        userEmail: req.user!.email,
        input: {
          mode: 'review-risks',
          ...parsed,
          signal: abortHandle.signal,
          ipAddress: req.ip,
          userAgent: req.header('user-agent'),
        },
      });
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    } finally {
      abortHandle.cleanup();
    }
  }

  public async chat(req: Request, res: Response, next: NextFunction): Promise<void> {
    const abortHandle = attachClientAbortController(req, res);
    try {
      const parsed = chatRequestSchema.parse(req.body);
      const data = await aiService.executeAssistance({
        organizationId: req.organization!.id,
        userId: req.user!.id,
        userRole: req.orgMember!.role,
        userName: getActorDisplayName(req),
        userEmail: req.user!.email,
        input: {
          mode: 'chat',
          ...parsed,
          signal: abortHandle.signal,
          ipAddress: req.ip,
          userAgent: req.header('user-agent'),
        },
      });
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    } finally {
      abortHandle.cleanup();
    }
  }

  public async listConversations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = listConversationsQuerySchema.parse(req.query);
      const data = await aiService.listConversations(req.organization!.id, req.user!.id, parsed);
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    }
  }

  public async getConversation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = aiUuidParamSchema.parse({ id: req.params.id });
      const data = await aiService.getConversation(req.organization!.id, req.user!.id, id);
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    }
  }

  public async renameConversation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = aiUuidParamSchema.parse({ id: req.params.id });
      const { title } = renameConversationSchema.parse(req.body);
      const data = await aiService.renameConversation(req.organization!.id, req.user!.id, id, title);
      sendSuccess(res, data, 'Conversation updated.');
    } catch (error) {
      next(error);
    }
  }

  public async deleteConversation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = aiUuidParamSchema.parse({ id: req.params.id });
      const data = await aiService.deleteConversation(req.organization!.id, req.user!.id, id);
      sendSuccess(res, data, 'Conversation permanently deleted.');
    } catch (error) {
      next(error);
    }
  }

  public async submitFeedback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = aiUuidParamSchema.parse({ id: req.params.id });
      const { feedback } = messageFeedbackSchema.parse(req.body);
      const data = await aiService.recordMessageFeedback(req.organization!.id, req.user!.id, id, feedback);
      sendSuccess(res, data, 'Feedback saved.');
    } catch (error) {
      next(error);
    }
  }

  public async getOrgAiSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id: targetOrgId } = aiUuidParamSchema.parse({ id: req.params.id });
      const membership = await prisma.organizationMember.findUnique({
        where: { uq_org_user: { organizationId: targetOrgId, userId: req.user!.id } },
      });
      if (!membership || !membership.isActive) {
        throw new NotFoundError('Organization not found.');
      }
      const data = await aiService.getOrgAiSettings(targetOrgId);
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    }
  }

  public async updateOrgAiSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id: targetOrgId } = aiUuidParamSchema.parse({ id: req.params.id });
      const membership = await prisma.organizationMember.findUnique({
        where: { uq_org_user: { organizationId: targetOrgId, userId: req.user!.id } },
      });
      if (!membership || !membership.isActive) {
        throw new NotFoundError('Organization not found.');
      }
      if (!['OWNER', 'ADMIN'].includes(membership.role)) {
        throw new ForbiddenError('Only Organization Owners and Admins can update AI settings.');
      }
      const parsed = updateOrgAiSettingsSchema.parse(req.body);
      const data = await aiService.updateOrgAiSettings(
        targetOrgId,
        req.user!.id,
        membership.role,
        parsed,
      );
      sendSuccess(res, data, 'Organization AI settings updated.');
    } catch (error) {
      next(error);
    }
  }
}

export const aiController = new AiController();
