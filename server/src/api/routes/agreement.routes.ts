import { Router } from 'express';
import { agreementController } from '../controllers/agreement.controller.js';
import { documentController } from '../controllers/document.controller.js';
import { attachmentController } from '../controllers/attachment.controller.js';
import { versionIntegrityController } from '../controllers/version-integrity.controller.js';
import { collaborationController } from '../controllers/collaboration.controller.js';
import { notificationController } from '../controllers/notification.controller.js';
import { authenticate, requireOrgMember } from '../middlewares/auth.middleware.js';
import { pdfGenerationRateLimiter, reminderCreateRateLimiter } from '../middlewares/rate-limiter.middleware.js';

export const agreementRouter = Router();

// All agreement endpoints require authentication and active organization membership
agreementRouter.use(authenticate, requireOrgMember);

// List agreements with pagination, filtering & sorting
agreementRouter.get('/', (req, res, next) => agreementController.listAgreements(req, res, next));

// Bulk agreement operations (archive, unarchive, delete-draft)
agreementRouter.post('/bulk', (req, res, next) => agreementController.bulkAction(req, res, next));

// Create agreement draft (with atomic reference number, v1 version snapshot, audit trail)
agreementRouter.post('/', (req, res, next) => agreementController.createAgreement(req, res, next));

// PDF Document Generation & Retrieval for Agreement
agreementRouter.post('/:id/documents/pdf', pdfGenerationRateLimiter, (req, res, next) => documentController.requestPdf(req, res, next));
agreementRouter.get('/:id/documents', (req, res, next) => documentController.listAgreementDocuments(req, res, next));
agreementRouter.get('/:id/documents/:documentId', (req, res, next) => documentController.getDocument(req, res, next));
agreementRouter.get('/:id/documents/:documentId/download', (req, res, next) => documentController.downloadDocument(req, res, next));

// Single agreement details with parties, clauses, payment terms, and cryptographic audit trail
agreementRouter.get('/:id', (req, res, next) => agreementController.getAgreementById(req, res, next));

// Full update of draft agreement (with optimistic locking & new version snapshot)
agreementRouter.put('/:id', (req, res, next) => agreementController.updateAgreement(req, res, next));

// Debounced lightweight autosave of draft agreement
agreementRouter.patch('/:id/autosave', (req, res, next) => agreementController.autosaveAgreement(req, res, next));

// Lifecycle state machine status transition (Phase 5: DRAFT <-> PENDING_REVIEW, CANCELLED)
agreementRouter.patch('/:id/status', (req, res, next) => agreementController.changeStatus(req, res, next));

// Duplicate agreement as a new draft
agreementRouter.post('/:id/duplicate', (req, res, next) => agreementController.duplicateAgreement(req, res, next));

// Archive agreement
agreementRouter.post('/:id/archive', (req, res, next) => agreementController.archiveAgreement(req, res, next));

// Unarchive agreement
agreementRouter.post('/:id/unarchive', (req, res, next) => agreementController.unarchiveAgreement(req, res, next));

// Soft delete agreement (strictly drafts)
agreementRouter.delete('/:id', (req, res, next) => agreementController.deleteAgreement(req, res, next));

// Historical version snapshots, comparison & restoration (compare BEFORE :versionNumber)
agreementRouter.get('/:id/versions', (req, res, next) => agreementController.listVersions(req, res, next));
agreementRouter.get('/:id/versions/compare', (req, res, next) =>
  versionIntegrityController.compareVersions(req, res, next),
);
agreementRouter.get('/:id/versions/:versionNumber', (req, res, next) => agreementController.getVersion(req, res, next));
agreementRouter.post('/:id/versions/:versionNumber/restore', (req, res, next) =>
  versionIntegrityController.restoreVersion(req, res, next),
);

// Cryptographic integrity verification
agreementRouter.post('/:id/integrity-check', (req, res, next) =>
  versionIntegrityController.triggerIntegrityCheck(req, res, next),
);
agreementRouter.get('/:id/integrity-checks', (req, res, next) =>
  versionIntegrityController.listIntegrityChecks(req, res, next),
);
agreementRouter.get('/:id/integrity-checks/:checkId', (req, res, next) =>
  versionIntegrityController.getIntegrityCheck(req, res, next),
);

// Phase 7 Collaboration & Electronic Signing (Creator APIs)
agreementRouter.post('/:id/send', (req, res, next) => collaborationController.sendForSignature(req, res, next));
agreementRouter.post('/:id/invitations/:partyId/resend', (req, res, next) => collaborationController.resendInvitation(req, res, next));
agreementRouter.delete('/:id/invitations/:partyId', (req, res, next) => collaborationController.revokeInvitation(req, res, next));
agreementRouter.get('/:id/signing-status', (req, res, next) => collaborationController.getSigningStatus(req, res, next));
agreementRouter.post('/:id/cancel', (req, res, next) => collaborationController.cancelAgreement(req, res, next));

// Phase 8 Agreement Reminders
agreementRouter.get('/:id/reminders', (req, res, next) =>
  notificationController.listAgreementReminders(req, res, next)
);
agreementRouter.post('/:id/reminders', reminderCreateRateLimiter, (req, res, next) =>
  notificationController.createAgreementReminder(req, res, next)
);

// Phase 10 File Attachments (streamed upload, presigned preview/download, soft-delete)
agreementRouter.post('/:id/attachments', (req, res, next) => attachmentController.uploadAttachment(req, res, next));
agreementRouter.get('/:id/attachments', (req, res, next) => attachmentController.listAttachments(req, res, next));
agreementRouter.get('/:id/attachments/:attachmentId/download', (req, res, next) =>
  attachmentController.downloadAttachment(req, res, next),
);
agreementRouter.delete('/:id/attachments/:attachmentId', (req, res, next) =>
  attachmentController.deleteAttachment(req, res, next),
);
