import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import type { IncomingMessage, ServerResponse } from 'node:http';
import pinoHttp, { type Options as PinoHttpOptions } from 'pino-http';
import { env, parseTrustProxy } from './config/env.js';
import {
  logger,
  isValidRequestId,
  stripUrlQuery,
  safeReqSerializer,
  safeResSerializer,
  sanitizeErrorForLog,
} from './utils/logger.js';
import { requestIdMiddleware } from './api/middlewares/request-id.middleware.js';
import { globalRateLimiter } from './api/middlewares/rate-limiter.middleware.js';
import { csrfMiddleware } from './api/middlewares/csrf.middleware.js';
import { notFoundMiddleware } from './api/middlewares/not-found.middleware.js';
import { errorHandlerMiddleware } from './api/middlewares/error.middleware.js';
import { livenessController, readinessController } from './api/controllers/health.controller.js';
import { betaAuthRouter } from './api/routes/beta-auth.routes.js';
import { betaAuthController } from './api/controllers/beta-auth.controller.js';
import { authenticate } from './api/middlewares/auth.middleware.js';
import { userRouter } from './api/routes/user.routes.js';
import { organizationRouter } from './api/routes/organization.routes.js';
import { dashboardRouter } from './api/routes/dashboard.routes.js';
import { analyticsRouter } from './api/routes/analytics.routes.js';
import { agreementRouter } from './api/routes/agreement.routes.js';
import { categoryRouter } from './api/routes/category.routes.js';
import { documentRouter } from './api/routes/document.routes.js';
import { signingRouter } from './api/routes/signing.routes.js';
import { notificationRouter } from './api/routes/notification.routes.js';
import { reminderRouter } from './api/routes/reminder.routes.js';
import { aiRouter } from './api/routes/ai.routes.js';
import { vaultRouter } from './api/routes/vault.routes.js';
import { betaOpsRouter } from './api/routes/beta-ops.routes.js';

/**
 * Public Beta v2.0 Express application (free-tier profile).
 *
 * Mounts:
 *   - /health/live, /health/ready
 *   - /api/v1/auth/* (beta auth + Google OAuth 2.0/OIDC + account linking)
 *   - /api/v1/users/*, /api/v1/organizations/*, /api/v1/dashboard/*, /api/v1/analytics/*
 *   - /api/v1/agreements/*, /api/v1/agreement-categories/*, /api/v1/categories/*
 *   - /api/v1/documents/* (pure-Node pdf-lib engine when PDF_ENGINE=pdf-lib)
 *   - /api/v1/signing/*, /api/v1/notifications/*, /api/v1/reminders/*
 *   - /api/v1/ai/* (disabled/off by default unless AI_PROVIDER=gemini with AI_API_KEY)
 *   - /api/v1/vault/* (private Tigris quarantine document vault)
 *   - /api/v1/ops/* (token-authenticated drains & scan-worker queues)
 *   - Optional same-origin built real-mode SPA static files (served before /api rate limiter)
 */
export function createBetaHttpLoggingOptions(
  targetLogger = logger,
): PinoHttpOptions<IncomingMessage, ServerResponse> {
  return {
    logger: targetLogger,
    wrapSerializers: false,
    quietReqLogger: true,
    quietResLogger: true,
    genReqId(req) {
      return isValidRequestId(req.id) ? req.id : crypto.randomUUID();
    },
    autoLogging: {
      ignore(req) {
        const raw = (req as { originalUrl?: unknown; url?: unknown }).originalUrl ?? req.url;
        const pathname = stripUrlQuery(raw);
        return pathname === '/health/live' || pathname === '/health/ready';
      },
    },
    serializers: {
      req: safeReqSerializer,
      res: safeResSerializer,
      err: sanitizeErrorForLog,
    },
    customSuccessObject(req, _res, val) {
      return { ...val, req: safeReqSerializer(req) };
    },
    customErrorObject(req, _res, _error, val) {
      return { ...val, req: safeReqSerializer(req) };
    },
  };
}

export function createBetaApp(options?: { clientDistDir?: string }): Express {
  const app = express();
  app.set('trust proxy', parseTrustProxy(env.TRUST_PROXY));

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.t3.storage.dev'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'", 'https://*.t3.storage.dev'],
          frameSrc: ["'self'", 'blob:'],
          objectSrc: ["'self'", 'blob:'],
          workerSrc: ["'self'", 'blob:'],
          baseUri: ["'self'"],
          formAction: ["'self'", 'https://accounts.google.com'],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );

  app.use((_req, res, next) => {
    res.setHeader('X-API-Version', '2.0.0-beta');
    res.setHeader('X-Agree2Met-Profile', 'public-beta-v2');
    next();
  });

  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Requested-With',
        'X-CSRF-Token',
        'X-Request-Id',
        'X-Organization-ID',
        'Idempotency-Key',
        'X-Signing-Token',
      ],
      exposedHeaders: ['Idempotent-Replay', 'X-API-Version'],
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestIdMiddleware);
  app.use(pinoHttp(createBetaHttpLoggingOptions(logger)));

  // Serve immutable static SPA assets BEFORE globalRateLimiter so loading ~30 lazy JS/CSS/font
  // chunks never consumes a user's API rate-limit budget (all /api/* routes stay rate-limited & CSRF-gated).
  const clientDistDir = (options?.clientDistDir || env.CLIENT_DIST_DIR || '').trim();
  const resolvedDist = clientDistDir && fs.existsSync(clientDistDir) ? path.resolve(clientDistDir) : '';
  if (resolvedDist) {
    app.use(express.static(resolvedDist, { index: false, maxAge: '1d' }));
  }

  app.use('/api', globalRateLimiter);
  app.use(csrfMiddleware);

  // Health endpoints
  app.get('/health/live', livenessController);
  app.get('/health/ready', readinessController);
  app.get('/api/v1/health/live', livenessController);
  app.get('/api/v1/health/ready', readinessController);

  // Full Public Beta v2.0 API endpoints (inline outbox, pdf-lib engine, fail-closed quarantine)
  app.use('/api/v1/auth', betaAuthRouter);
  app.delete('/api/v1/users/account', authenticate, betaAuthController.deleteAccountWithCleanup);
  app.use('/api/v1/users', userRouter);
  app.use('/api/v1/organizations', organizationRouter);
  app.use('/api/v1/dashboard', dashboardRouter);
  app.use('/api/v1/analytics', analyticsRouter);
  app.use('/api/v1/agreements', agreementRouter);
  app.use('/api/v1/agreement-categories', categoryRouter);
  app.use('/api/v1/categories', categoryRouter);
  app.use('/api/v1/documents', documentRouter);
  app.use('/api/v1/signing', signingRouter);
  app.use('/api/v1/notifications', notificationRouter);
  app.use('/api/v1/reminders', reminderRouter);
  app.use('/api/v1/ai', aiRouter);
  app.use('/api/v1/vault', vaultRouter);
  app.use('/api/v1/ops', betaOpsRouter);

  // Optional same-origin real-mode frontend SPA fallback (static files mounted above)
  if (resolvedDist) {
    const indexHtml = path.join(resolvedDist, 'index.html');
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/health/')) {
        next();
        return;
      }
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
        return;
      }
      next();
    });
  }

  app.use(notFoundMiddleware);
  app.use(errorHandlerMiddleware);

  return app;
}
