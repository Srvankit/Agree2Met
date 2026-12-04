import { Router } from 'express';
import { notificationController } from '../controllers/notification.controller.js';
import { authenticate, requireOrgMember } from '../middlewares/auth.middleware.js';

export const reminderRouter = Router();

reminderRouter.use(authenticate, requireOrgMember);

reminderRouter.get('/', (req, res, next) => notificationController.listOrgReminders(req, res, next));
reminderRouter.delete('/:id', (req, res, next) => notificationController.cancelReminder(req, res, next));
