import { Request, Response, NextFunction } from 'express';
import { notificationService } from '../../services/notification.service.js';
import { reminderService } from '../../services/reminder.service.js';
import { sendSuccess } from '../../utils/response.js';
import {
  listNotificationsQuerySchema,
  updatePreferencesSchema,
  createReminderSchema,
  listRemindersQuerySchema,
  updateOrgReminderDefaultsSchema,
} from '../validators/notification.validator.js';
import { prisma } from '../../config/db.js';
import { ForbiddenError, NotFoundError } from '../../errors/app-error.js';
import { getAgreementParamsSchema } from '../../validators/agreement.validator.js';

export class NotificationController {
  public async listNotifications(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = listNotificationsQuerySchema.parse(req.query);
      const data = await notificationService.listNotifications({
        organizationId: req.organization!.id,
        userId: req.user!.id,
        unreadOnly: parsed.unreadOnly,
        eventType: parsed.eventType,
        cursor: parsed.cursor,
        limit: parsed.limit,
      });
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    }
  }

  public async getUnreadCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { unreadCount, etag } = await notificationService.getUnreadCountWithEtag(
        req.organization!.id,
        req.user!.id
      );

      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, no-cache');

      const ifNoneMatch = req.header('if-none-match');
      if (ifNoneMatch && ifNoneMatch.trim() === etag) {
        res.status(304).end();
        return;
      }

      sendSuccess(res, { unreadCount });
    } catch (error) {
      next(error);
    }
  }

  public async markRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await notificationService.markReadState(
        req.organization!.id,
        req.user!.id,
        req.params.id,
        true
      );
      sendSuccess(res, updated, 'Notification marked as read.');
    } catch (error) {
      next(error);
    }
  }

  public async markUnread(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await notificationService.markReadState(
        req.organization!.id,
        req.user!.id,
        req.params.id,
        false
      );
      sendSuccess(res, updated, 'Notification marked as unread.');
    } catch (error) {
      next(error);
    }
  }

  public async markAllRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await notificationService.markAllAsRead(req.organization!.id, req.user!.id);
      sendSuccess(res, result, 'All notifications marked as read.');
    } catch (error) {
      next(error);
    }
  }

  public async deleteNotification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await notificationService.deleteNotification(
        req.organization!.id,
        req.user!.id,
        req.params.id
      );
      sendSuccess(res, result, 'Notification removed.');
    } catch (error) {
      next(error);
    }
  }

  public async getPreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await notificationService.getPreferencesAndSettings(
        req.organization!.id,
        req.user!.id
      );
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  }

  public async updatePreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = updatePreferencesSchema.parse(req.body);
      const result = await notificationService.updatePreferencesAndSettings(
        req.organization!.id,
        req.user!.id,
        parsed,
        req.user!.email
      );
      sendSuccess(res, result, 'Notification preferences updated.');
    } catch (error) {
      next(error);
    }
  }

  public async listAgreementReminders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const items = await reminderService.listAgreementReminders(req.organization!.id, req.params.id);
      sendSuccess(res, { items });
    } catch (error) {
      next(error);
    }
  }

  public async createAgreementReminder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = createReminderSchema.parse(req.body);
      const actorName =
        req.user!.profile?.displayName ||
        `${req.user!.profile?.firstName || ''} ${req.user!.profile?.lastName || ''}`.trim() ||
        req.user!.email;

      const created = await reminderService.createManualReminder(
        req.organization!.id,
        req.user!.id,
        req.orgMember!.role,
        actorName,
        req.user!.email,
        req.params.id,
        parsed,
        req.ip,
        req.header('user-agent')
      );
      sendSuccess(res, created, 'Reminder scheduled successfully.', 201);
    } catch (error) {
      next(error);
    }
  }

  public async listOrgReminders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = listRemindersQuerySchema.parse(req.query);
      const items = await reminderService.listOrgReminders(req.organization!.id, parsed);
      sendSuccess(res, { items });
    } catch (error) {
      next(error);
    }
  }

  public async cancelReminder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorName =
        req.user!.profile?.displayName ||
        `${req.user!.profile?.firstName || ''} ${req.user!.profile?.lastName || ''}`.trim() ||
        req.user!.email;

      const updated = await reminderService.cancelReminder(
        req.organization!.id,
        req.user!.id,
        req.orgMember!.role,
        actorName,
        req.user!.email,
        req.params.id,
        req.ip,
        req.header('user-agent')
      );
      sendSuccess(res, updated, 'Reminder cancelled.');
    } catch (error) {
      next(error);
    }
  }

  public async getOrgReminderDefaults(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id: targetOrgId } = getAgreementParamsSchema.parse(req.params);
      const membership = await prisma.organizationMember.findUnique({
        where: { uq_org_user: { organizationId: targetOrgId, userId: req.user!.id } },
      });
      if (!membership || !membership.isActive) {
        throw new NotFoundError('Organization not found.');
      }
      const data = await reminderService.getOrgReminderDefaults(targetOrgId);
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    }
  }

  public async updateOrgReminderDefaults(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id: targetOrgId } = getAgreementParamsSchema.parse(req.params);
      const membership = await prisma.organizationMember.findUnique({
        where: { uq_org_user: { organizationId: targetOrgId, userId: req.user!.id } },
      });
      if (!membership || !membership.isActive) {
        throw new NotFoundError('Organization not found.');
      }
      if (!['OWNER', 'ADMIN'].includes(membership.role)) {
        throw new ForbiddenError('Only Owners and Admins can update organization reminder defaults.');
      }
      const parsed = updateOrgReminderDefaultsSchema.parse(req.body);
      const data = await reminderService.updateOrgReminderDefaults(
        targetOrgId,
        req.user!.id,
        membership.role,
        parsed,
        req.user!.email
      );
      sendSuccess(res, data, 'Organization reminder defaults updated.');
    } catch (error) {
      next(error);
    }
  }
}

export const notificationController = new NotificationController();
