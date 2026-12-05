import { Router } from 'express';
import { documentController } from '../controllers/document.controller.js';
import { attachmentController } from '../controllers/attachment.controller.js';
import { authenticate, requireOrgMember } from '../middlewares/auth.middleware.js';

export const documentRouter = Router();

documentRouter.use(authenticate, requireOrgMember);

// Organization Storage Usage & Unified Documents Library (registered before /:id)
documentRouter.get('/storage-usage', (req, res, next) => attachmentController.getStorageUsage(req, res, next));
documentRouter.get('/library', (req, res, next) => attachmentController.listLibrary(req, res, next));

// Organization Documents Library (PDFs)
documentRouter.get('/', (req, res, next) => documentController.listLibrary(req, res, next));

// Document Details & Download
documentRouter.get('/:id', (req, res, next) => documentController.getDocument(req, res, next));
documentRouter.get('/:id/download', (req, res, next) => documentController.downloadDocument(req, res, next));
