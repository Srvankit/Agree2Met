import { Router } from 'express';
import { organizationController } from '../controllers/organization.controller.js';
import { notificationController } from '../controllers/notification.controller.js';
import { aiController } from '../controllers/ai.controller.js';
import { attachmentController } from '../controllers/attachment.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';

export const organizationRouter = Router();

organizationRouter.use(authenticate);

organizationRouter.get('/', organizationController.getOrganizations);
organizationRouter.post('/', organizationController.createOrganization);
organizationRouter.post('/invitations/accept', organizationController.acceptInvitation);
organizationRouter.get('/:id', organizationController.getOrganizationById);
organizationRouter.get('/:id/members', organizationController.getMembers);
organizationRouter.post('/:id/members', organizationController.inviteMember);
organizationRouter.patch('/:id/members/:memberId', organizationController.updateMemberRole);
organizationRouter.delete('/:id/members/:memberId', organizationController.removeMember);
organizationRouter.post('/:id/invitations/:invitationId/resend', organizationController.resendInvitation);
organizationRouter.delete('/:id/invitations/:invitationId', organizationController.revokeInvitation);
organizationRouter.get('/:id/reminder-defaults', (req, res, next) =>
  notificationController.getOrgReminderDefaults(req, res, next)
);
organizationRouter.put('/:id/reminder-defaults', (req, res, next) =>
  notificationController.updateOrgReminderDefaults(req, res, next)
);
organizationRouter.get('/:id/ai-settings', aiController.getOrgAiSettings);
organizationRouter.put('/:id/ai-settings', aiController.updateOrgAiSettings);
organizationRouter.get('/:id/storage-settings', (req, res, next) =>
  attachmentController.getOrgStorageSettings(req, res, next),
);
organizationRouter.put('/:id/storage-settings', (req, res, next) =>
  attachmentController.updateOrgStorageSettings(req, res, next),
);
