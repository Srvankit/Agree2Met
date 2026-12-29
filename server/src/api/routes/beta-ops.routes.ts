import crypto from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { vaultService } from '../../services/vault.service.js';
import { attachmentService } from '../../services/attachment.service.js';
import { securityEmailOutboxService } from '../../services/security-email-outbox.service.js';
import { reminderService } from '../../services/reminder.service.js';
import { notificationService } from '../../services/notification.service.js';
import { documentService } from '../../services/document.service.js';
import { sendSuccess, sendError } from '../../utils/response.js';

function timingSafeBearerCheck(req: Request, configuredToken: string): boolean {
  const expected = configuredToken.trim();
  if (expected.length < 32) return false;
  const auth = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  const match = /^Bearer\s+(.+)$/i.exec(auth);
  const provided = match?.[1]?.trim() ?? '';
  if (!provided) return false;
  const a = crypto.createHash('sha256').update(expected).digest();
  const b = crypto.createHash('sha256').update(provided).digest();
  return crypto.timingSafeEqual(a, b);
}

function requireScannerToken(req: Request, res: Response, next: NextFunction): void {
  const token = (process.env.SCANNER_WORKER_TOKEN || env.SCANNER_WORKER_TOKEN || '').trim();
  if (token.length < 32) {
    sendError(res, 'SERVICE_UNAVAILABLE', 'Scanner worker endpoint is not configured.', 503);
    return;
  }
  if (!timingSafeBearerCheck(req, token)) {
    sendError(res, 'UNAUTHORIZED', 'Invalid scanner worker credential.', 401);
    return;
  }
  next();
}

function requireOpsToken(req: Request, res: Response, next: NextFunction): void {
  const token = (process.env.OPS_TOKEN || env.OPS_TOKEN || '').trim();
  if (token.length < 32) {
    sendError(res, 'SERVICE_UNAVAILABLE', 'Ops endpoint is not configured.', 503);
    return;
  }
  if (!timingSafeBearerCheck(req, token)) {
    sendError(res, 'UNAUTHORIZED', 'Invalid ops credential.', 401);
    return;
  }
  next();
}

const scanResultSchema = z.object({
  status: z.enum(['CLEAN', 'INFECTED', 'SCAN_ERROR']),
  sha256: z.string().max(64).optional(),
  cleanKey: z.string().max(500).optional(),
  detail: z.string().max(200).optional(),
});

export const betaOpsRouter = Router();

betaOpsRouter.get('/vault/pending-scans', requireScannerToken, async (req, res, next) => {
  try {
    const limit = Number(req.query.limit || 10);
    const items = await vaultService.listPendingScans(Number.isFinite(limit) ? limit : 10);
    sendSuccess(res, { items }, 'Pending vault scans retrieved.');
  } catch (err) {
    next(err);
  }
});

betaOpsRouter.post('/vault/:id/scan-result', requireScannerToken, async (req, res, next) => {
  try {
    const parsed = scanResultSchema.parse(req.body);
    const doc = await vaultService.recordScanResult(req.params.id, parsed);
    sendSuccess(res, { document: doc }, 'Scan result recorded.');
  } catch (err) {
    next(err);
  }
});

betaOpsRouter.post('/email-outbox/drain', requireOpsToken, async (req, res, next) => {
  try {
    const maxItems = Number(req.body?.limit || 10);
    const summary = await securityEmailOutboxService.drainPendingBatch(
      Number.isFinite(maxItems) ? maxItems : 10,
    );
    sendSuccess(res, summary, 'Security email outbox batch processed.');
  } catch (err) {
    next(err);
  }
});

// Agreement attachment quarantine scan endpoints (shared with local Docker ClamAV worker)
betaOpsRouter.get('/attachments/pending-scans', requireScannerToken, async (req, res, next) => {
  try {
    const limit = Number(req.query.limit || 10);
    const items = await attachmentService.listPendingScans(Number.isFinite(limit) ? limit : 10);
    sendSuccess(res, { items }, 'Pending agreement attachment scans retrieved.');
  } catch (err) {
    next(err);
  }
});

betaOpsRouter.post('/attachments/:id/scan-result', requireScannerToken, async (req, res, next) => {
  try {
    const parsed = scanResultSchema.parse(req.body);
    const attachment = await attachmentService.recordScanResult(req.params.id, parsed);
    sendSuccess(res, { attachment }, 'Attachment scan result recorded.');
  } catch (err) {
    next(err);
  }
});

// Bounded manual/scheduled ops drain for due reminders (replaces 24/7 BullMQ cron polling)
betaOpsRouter.post('/reminders/process-due', requireOpsToken, async (req, res, next) => {
  try {
    const rawBatch = Number(req.body?.batchSize || 20);
    const batchSize = Number.isFinite(rawBatch) ? Math.min(Math.max(Math.floor(rawBatch), 1), 25) : 20;
    const summary = await reminderService.processDueReminders(batchSize);
    sendSuccess(res, summary, 'Due reminders batch processed.');
  } catch (err) {
    next(err);
  }
});

// Bounded manual/scheduled ops drain for deferred or orphaned notification email deliveries
betaOpsRouter.post('/notifications/drain-outbox', requireOpsToken, async (_req, res, next) => {
  try {
    const summary = await notificationService.sweepDueDeferredEmails({ includeRecentPending: true });
    sendSuccess(res, summary, 'Notification delivery outbox swept.');
  } catch (err) {
    next(err);
  }
});

// Bounded recovery for interrupted in-process PDF renders (PENDING/PROCESSING stuck after restart)
betaOpsRouter.post('/documents/recover-stale', requireOpsToken, async (req, res, next) => {
  try {
    const rawMs = Number(req.body?.staleAfterMs || 120_000);
    const staleAfterMs = Number.isFinite(rawMs) ? Math.min(Math.max(Math.floor(rawMs), 10_000), 3_600_000) : 120_000;
    const summary = await documentService.recoverStalePdfJobs(staleAfterMs);
    sendSuccess(res, summary, 'Stale PDF generation records recovered.');
  } catch (err) {
    next(err);
  }
});

// Bounded drain for deferred Tigris/S3 object deletions recorded by vault/account cleanup
betaOpsRouter.post('/storage-deletions/drain', requireOpsToken, async (req, res, next) => {
  try {
    const rawLimit = Number(req.body?.limit || 25);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 50) : 25;
    const summary = await vaultService.drainStorageDeletionOutbox(limit);
    sendSuccess(res, summary, 'Storage deletion outbox processed.');
  } catch (err) {
    next(err);
  }
});
