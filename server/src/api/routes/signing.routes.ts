import { Router } from 'express';
import { signingController } from '../controllers/signing.controller.js';
import { signingRateLimiter, signingTokenRateLimiter } from '../middlewares/rate-limiter.middleware.js';

export const signingRouter = Router();

// Enforce anti-caching and strict Referrer-Policy on all signing portal responses (including errors)
signingRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// Rate limiting across all unauthenticated signing actions (per IP and per token hash)
signingRouter.use(signingRateLimiter);
signingRouter.use(signingTokenRateLimiter);

// 1. Resolve token and open document
signingRouter.post('/open', (req, res, next) => signingController.openSigning(req, res, next));

// 2. Affirmative consent
signingRouter.post('/consent', (req, res, next) => signingController.giveConsent(req, res, next));

// 3. Electronic signing
signingRouter.post('/sign', (req, res, next) => signingController.signDocument(req, res, next));

// 4. Decline signing
signingRouter.post('/decline', (req, res, next) => signingController.declineDocument(req, res, next));

// 5. Reviewer decision
signingRouter.post('/review', (req, res, next) => signingController.submitReview(req, res, next));

// 6. Download executed document
signingRouter.post('/download', (req, res, next) => signingController.downloadDocument(req, res, next));

// 7. Download / preview agreement attachment for invited participant
signingRouter.post('/attachments/:attachmentId/download', (req, res, next) =>
  signingController.downloadAttachment(req, res, next),
);
