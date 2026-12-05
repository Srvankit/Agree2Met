import { Router } from 'express';
import { notificationController } from '../controllers/notification.controller.js';
import { authenticate, requireOrgMember, requireRole } from '../middlewares/auth.middleware.js';

export const reminderRouter = Router();

reminderRouter.use(authenticate, requireOrgMember);

reminderRouter.get('/', (req, res, next) => notificationController.listOrgReminders(req, res, next));
reminderRouter.delete('/:id', requireRole(['OWNER', 'ADMIN', 'MEMBER']), (req, res, next) => notificationController.cancelReminder(req, res, next));
