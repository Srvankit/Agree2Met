import express, { Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { env, parseTrustProxy } from './config/env.js';
import { logger } from './utils/logger.js';
import { requestIdMiddleware } from './api/middlewares/request-id.middleware.js';
import { globalRateLimiter } from './api/middlewares/rate-limiter.middleware.js';
import { csrfMiddleware } from './api/middlewares/csrf.middleware.js';
import { notFoundMiddleware } from './api/middlewares/not-found.middleware.js';
import { errorHandlerMiddleware } from './api/middlewares/error.middleware.js';
import { healthRoutes } from './api/routes/health.routes.js';
import {
  healthCheckController,
  livenessController,
  readinessController,
} from './api/controllers/health.controller.js';
import { authRouter } from './api/routes/auth.routes.js';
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

export function createApp(trustProxyOverride?: string | boolean | number): Express {
  const app = express();

  // 0. Configure Express trust proxy so req.ip reflects real client IP behind Nginx/CDN in production
  const trustProxyValue =
    trustProxyOverride !== undefined ? parseTrustProxy(trustProxyOverride) : parseTrustProxy(env.TRUST_PROXY);
  app.set('trust proxy', trustProxyValue);

  // 1. Basic security headers
  app.use(helmet());
  app.use((_req, res, next) => {
    res.setHeader('X-API-Version', '1.0.0');
    next();
  });

  // 2. CORS configuration restricted to configured client origin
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

  // 3. Body parsers with strict size limits
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  // 4. Request ID tracing
  app.use(requestIdMiddleware);

  // 5. Structured HTTP logging with sensitive data redaction
  app.use(
    pinoHttp({
      logger,
      autoLogging: {
        ignore: (req) =>
          req.url === '/api/v1/health' ||
          req.url === '/health' ||
          req.url === '/api/v1/health/live' ||
          req.url === '/health/live' ||
          req.url === '/api/v1/health/ready' ||
          req.url === '/health/ready',
      },
    }),
  );

  // 6. Global rate limiting
  app.use(globalRateLimiter);

  // 7. CSRF protection (ADR-004)
  app.use(csrfMiddleware);

  // 8. API Routes
  app.use('/api/v1', healthRoutes);
  app.get('/health/live', livenessController);
  app.get('/health/ready', readinessController);
  app.get('/health', healthCheckController); // root convenience alias
  app.use('/api/v1/auth', authRouter);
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

  // Test/dev helper routes MUST NEVER be imported or mounted unless NODE_ENV=test AND isolated test env passes.
  // Source files live in ../test-support and are excluded from production builds (tsconfig.build.json).
  if (env.NODE_ENV === 'test' && process.env.NODE_ENV === 'test') {
    const supportDir = path.resolve(
      process.cwd(),
      fs.existsSync(path.resolve(process.cwd(), 'server/test-support')) ? 'server/test-support' : 'test-support',
    );
    const guardPath = path.join(supportDir, 'test-guard.ts');
    const devRoutesPath = path.join(supportDir, 'dev.routes.ts');
    if (fs.existsSync(guardPath) && fs.existsSync(devRoutesPath)) {
      app.use('/api/v1', async (req, res, next) => {
        try {
          if (env.NODE_ENV !== 'test' || process.env.NODE_ENV !== 'test') {
            next();
            return;
          }
          const guardMod = await import(/* @vite-ignore */ pathToFileURL(guardPath).href);
          guardMod.assertIsolatedTestEnvironment('express-test-routes', process.env);
          const devMod = await import(/* @vite-ignore */ pathToFileURL(devRoutesPath).href);
          if (devMod?.devRoutes) {
            devMod.devRoutes(req, res, next);
            return;
          }
          next();
        } catch {
          // Fail closed: remain 404 if test guard fails or test-support is absent
          next();
        }
      });
    }
  }

  // 9. 404 & Central Error Handlers
  app.use(notFoundMiddleware);
  app.use(errorHandlerMiddleware);

  return app;
}

export const app = createApp();
