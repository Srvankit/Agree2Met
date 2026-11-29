/**
 * Agree2Met — Document Management & PDF Generation Controller
 */

import { Request, Response, NextFunction } from 'express';
import { documentService } from '../../services/document.service.js';
import { sendSuccess } from '../../utils/response.js';
import {
  getAgreementParamsSchema,
  getDocumentParamsSchema,
  generatePdfSchema,
  listDocumentsQuerySchema,
} from '../../validators/agreement.validator.js';

export class DocumentController {
  /**
   * POST /api/v1/agreements/:id/documents/pdf
   * Request PDF generation (idempotent, returns 200 if already ready, 202 if queued).
   */
  public async requestPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const params = getAgreementParamsSchema.parse(req.params);
      const body = generatePdfSchema.parse(req.body);
      const orgId = req.organization!.id;
      const userId = req.user!.id;
      const userRole = req.orgMember!.role;
      const idempotencyKey = req.header('Idempotency-Key');

      const result = await documentService.requestPdfGeneration(
        orgId,
        userId,
        userRole,
        params.id,
        body,
        idempotencyKey
      );

      if (result.isReplay) {
        res.setHeader('Idempotent-Replay', 'true');
      }

      sendSuccess(
        res,
        result.document,
        result.status === 200 ? 'PDF document already available.' : 'PDF generation queued successfully.',
        result.status
      );
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/agreements/:id/documents
   * List all documents for an agreement.
   */
  public async listAgreementDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const params = getAgreementParamsSchema.parse(req.params);
      const orgId = req.organization!.id;

      const documents = await documentService.getAgreementDocuments(orgId, params.id);
      sendSuccess(res, documents, 'Agreement documents retrieved successfully.');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/agreements/:id/documents/:documentId
   * GET /api/v1/documents/:documentId
   * Get document metadata and processing status.
   */
  public async getDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const params = getDocumentParamsSchema.parse({
        documentId: req.params.documentId || req.params.id,
      });
      const orgId = req.organization!.id;

      const document = await documentService.getDocumentById(orgId, params.documentId);
      sendSuccess(res, document, 'Document details retrieved successfully.');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/agreements/:id/documents/:documentId/download
   * GET /api/v1/documents/:documentId/download
   * Download ready PDF document via secure presigned URL.
   */
  public async downloadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const params = getDocumentParamsSchema.parse({
        documentId: req.params.documentId || req.params.id,
      });
      const orgId = req.organization!.id;
      const userId = req.user!.id;
      const userRole = req.orgMember!.role;
      const actorName = req.user!.profile?.displayName || `${req.user!.profile?.firstName} ${req.user!.profile?.lastName}`.trim() || req.user!.email;
      const actorEmail = req.user!.email;
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await documentService.downloadDocument(
        orgId,
        userId,
        userRole,
        actorName,
        actorEmail,
        params.documentId,
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, 'Document download URL generated successfully.');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/documents
   * Organization Documents Library.
   */
  public async listLibrary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = listDocumentsQuerySchema.parse(req.query);
      const orgId = req.organization!.id;

      const result = await documentService.listOrganizationDocuments(orgId, query);
      sendSuccess(res, result.documents, 'Organization documents library retrieved successfully.', 200, result.pagination);
    } catch (error) {
      next(error);
    }
  }
}

export const documentController = new DocumentController();
