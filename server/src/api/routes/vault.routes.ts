import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../middlewares/auth.middleware.js';
import { vaultService } from '../../services/vault.service.js';
import { sendSuccess } from '../../utils/response.js';

export const vaultRouter = Router();

vaultRouter.use(authenticate, requireVerifiedEmail);

vaultRouter.get('/usage', async (req, res, next) => {
  try {
    const orgId = await vaultService.getPersonalOrganizationId(req.user!.id);
    const usage = await vaultService.getUsageSummary(req.user!.id, orgId);
    sendSuccess(res, usage, 'Vault usage retrieved.');
  } catch (err) {
    next(err);
  }
});

vaultRouter.get('/documents', async (req, res, next) => {
  try {
    const orgId = await vaultService.getPersonalOrganizationId(req.user!.id);
    const documents = await vaultService.listDocuments(req.user!.id, orgId);
    sendSuccess(res, { documents }, 'Vault documents retrieved.');
  } catch (err) {
    next(err);
  }
});

vaultRouter.post('/documents', async (req, res, next) => {
  try {
    const orgId = await vaultService.getPersonalOrganizationId(req.user!.id);
    const document = await vaultService.uploadDocument(req, req.user!.id, orgId);
    sendSuccess(res, { document }, 'Document uploaded to quarantine pending security scan.', 201);
  } catch (err) {
    next(err);
  }
});

vaultRouter.get('/documents/:id', async (req, res, next) => {
  try {
    const orgId = await vaultService.getPersonalOrganizationId(req.user!.id);
    const document = await vaultService.getDocumentById(req.user!.id, orgId, req.params.id);
    sendSuccess(res, { document }, 'Document metadata retrieved.');
  } catch (err) {
    next(err);
  }
});

vaultRouter.get('/documents/:id/download', async (req, res, next) => {
  try {
    const orgId = await vaultService.getPersonalOrganizationId(req.user!.id);
    const disposition = req.query.disposition === 'inline' ? 'inline' : 'attachment';
    const data = await vaultService.getDownloadUrl(req.user!.id, orgId, req.params.id, disposition);
    sendSuccess(res, data, 'Presigned download URL generated.');
  } catch (err) {
    next(err);
  }
});

vaultRouter.delete('/documents/:id', async (req, res, next) => {
  try {
    const orgId = await vaultService.getPersonalOrganizationId(req.user!.id);
    const result = await vaultService.deleteDocument(req.user!.id, orgId, req.params.id);
    sendSuccess(res, result, 'Document deleted.');
  } catch (err) {
    next(err);
  }
});
