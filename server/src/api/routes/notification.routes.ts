import { Router } from 'express';
import { notificationController } from '../controllers/notification.controller.js';
import { authenticate, requireOrgMember } from '../middlewares/auth.middleware.js';
import { notificationPollingRateLimiter } from '../middlewares/rate-limiter.middleware.js';

export const notificationRouter = Router();

notificationRouter.use(authenticate, requireOrgMember);

notificationRouter.get('/', (req, res, next) => notificationController.listNotifications(req, res, next));
notificationRouter.get('/unread-count', notificationPollingRateLimiter, (req, res, next) =>
  notificationController.getUnreadCount(req, res, next)
);
notificationRouter.get('/preferences', (req, res, next) =>
  notificationController.getPreferences(req, res, next)
);
notificationRouter.put('/preferences', (req, res, next) =>
  notificationController.updatePreferences(req, res, next)
);
notificationRouter.post('/read-all', (req, res, next) =>
  notificationController.markAllRead(req, res, next)
);
notificationRouter.post('/:id/read', (req, res, next) =>
  notificationController.markRead(req, res, next)
);
notificationRouter.post('/:id/unread', (req, res, next) =>
  notificationController.markUnread(req, res, next)
);
notificationRouter.delete('/:id', (req, res, next) =>
  notificationController.deleteNotification(req, res, next)
);
