import { Request, Response, NextFunction } from 'express';
import { signingService } from '../../services/signing.service.js';
import { sendSuccess } from '../../utils/response.js';
import { signingAttachmentDownloadBodySchema, signingAttachmentParamSchema } from '../validators/attachment.validator.js';

export class SigningController {
  private applySecurityHeaders(res: Response): void {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Referrer-Policy', 'no-referrer');
  }

  private extractToken(req: Request): string {
    return (req.body?.token || req.header('x-signing-token') || '').trim();
  }

  public async openSigning(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      this.applySecurityHeaders(res);
      const token = this.extractToken(req);
      const accessCode = req.body?.accessCode;
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await signingService.openSigningSession(
        { token, accessCode },
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, 'Signing session opened.', 200);
    } catch (error) {
      next(error);
    }
  }

  public async giveConsent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      this.applySecurityHeaders(res);
      const token = this.extractToken(req);
      const consentTextVersion = req.body?.consentTextVersion || 'v1';
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await signingService.recordConsent(
        { token, consentTextVersion },
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, 'Electronic consent recorded.', 200);
    } catch (error) {
      next(error);
    }
  }

  public async signDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      this.applySecurityHeaders(res);
      const token = this.extractToken(req);
      const { signatureType, signatureData, typedName, fontId, documentHash } = req.body;
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await signingService.executeSigning(
        {
          token,
          signatureType,
          signatureData,
          typedName,
          fontId,
          documentHash,
        },
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, 'Document signed successfully.', 200);
    } catch (error) {
      next(error);
    }
  }

  public async declineDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      this.applySecurityHeaders(res);
      const token = this.extractToken(req);
      const { reason } = req.body;
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await signingService.declineSigning(
        { token, reason },
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, 'Document declined.', 200);
    } catch (error) {
      next(error);
    }
  }

  public async submitReview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      this.applySecurityHeaders(res);
      const token = this.extractToken(req);
      const { decision, comment } = req.body;
      const ipAddress = req.ip;
      const userAgent = req.header('user-agent');

      const result = await signingService.submitReview(
        { token, decision, comment },
        ipAddress,
        userAgent
      );

      sendSuccess(res, result, 'Review submitted successfully.', 200);
    } catch (error) {
      next(error);
    }
  }

  public async downloadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      this.applySecurityHeaders(res);
      const token = this.extractToken(req);

      const result = await signingService.getDownloadUrl(token);
      sendSuccess(res, result, 'Download URL generated.', 200);
    } catch (error) {
      next(error);
    }
  }

  public async downloadAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      this.applySecurityHeaders(res);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const { attachmentId } = signingAttachmentParamSchema.parse(req.params);
      const parsedBody = signingAttachmentDownloadBodySchema.parse(req.body || {});
      const token = (parsedBody.token || this.extractToken(req)).trim();

      const result = await signingService.getAttachmentDownloadUrl(
        token,
        attachmentId,
        parsedBody.disposition,
        req.ip,
        req.header('user-agent'),
      );
      sendSuccess(res, result, 'Attachment download URL generated.', 200);
    } catch (error) {
      next(error);
    }
  }
}

export const signingController = new SigningController();
