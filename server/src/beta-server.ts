import { env } from './config/env.js';
import { prisma, checkDatabaseHealth } from './config/db.js';
import { logger, sanitizeErrorForLog } from './utils/logger.js';
import { createBetaApp } from './beta-app.js';
import { APPROVED_BREVO_API_URL, isApprovedBrevoApiUrl } from './services/email.service.js';
import { ensureSystemCategories } from './services/system-categories.service.js';

/**
 * Isolated Public Beta v1.0 startup entrypoint.
 *
 * Explicitly requires BETA_PROFILE=true so it cannot be accidentally substituted
 * for the full production server (`src/server.ts`) and its ClamAV / PDF-worker /
 * BullMQ preflight requirements.
 */
async function assertBetaStartupReady(): Promise<void> {
  const failures: string[] = [];

  if (!env.BETA_PROFILE) {
    failures.push('BETA_PROFILE must be set to "true" to start the isolated beta server.');
  }
  if (env.NODE_ENV === 'production') {
    if (!env.CLIENT_URL.startsWith('https://')) {
      failures.push('CLIENT_URL must use https:// in production.');
    }
    if (env.JWT_ACCESS_SECRET.length < 32 || env.JWT_REFRESH_SECRET.length < 32 || env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      failures.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct and >= 32 characters.');
    }
    if (!env.TRUST_PROXY || env.TRUST_PROXY === 'false' || env.TRUST_PROXY === '0') {
      failures.push('TRUST_PROXY must be enabled behind Render reverse proxy.');
    }
    if (env.EMAIL_PROVIDER === 'brevo' && !isApprovedBrevoApiUrl(env.BREVO_API_URL)) {
      failures.push(`BREVO_API_URL must match ${APPROVED_BREVO_API_URL}.`);
    }
    if ((env.SCANNER_WORKER_TOKEN ?? '').trim().length < 32) {
      failures.push('SCANNER_WORKER_TOKEN must be at least 32 characters in production beta.');
    }
    if ((env.OPS_TOKEN ?? '').trim().length < 32) {
      failures.push('OPS_TOKEN must be at least 32 characters in production beta.');
    }
    if (env.AI_PROVIDER === 'gemini' && !(env.AI_API_KEY ?? '').trim()) {
      failures.push('AI_API_KEY is required when AI_PROVIDER=gemini.');
    }
  }

  const dbOk = await checkDatabaseHealth();
  if (!dbOk) {
    failures.push('PostgreSQL connectivity check failed.');
  }

  if (failures.length > 0) {
    for (const f of failures) {
      logger.error({ failure: f }, 'Public Beta startup check FAILED');
    }
    throw new Error(`Public Beta startup aborted: ${failures.join('; ')}`);
  }
}

async function bootstrap() {
  await assertBetaStartupReady();
  try {
    const catResult = await ensureSystemCategories(prisma);
    if (catResult.categoriesCreated > 0 || catResult.clausesCreated > 0) {
      logger.info(catResult, 'Initialized missing system default agreement categories');
    }
  } catch (err) {
    logger.warn(
      { err: sanitizeErrorForLog(err) },
      'Unable to auto-initialize system default agreement categories on startup; run dist/ops/seed-system-categories.js if missing',
    );
  }
  const app = createBetaApp();
  const server = app.listen(env.PORT, () => {
    logger.info(
      {
        mode: 'public-beta-v2',
        port: env.PORT,
        registrationMode: env.REGISTRATION_MODE,
        betaEnrollmentEnabled: env.BETA_ENROLLMENT_ENABLED,
        maxUsers: env.BETA_MAX_USERS,
        maxSignupsPerHour: env.BETA_MAX_SIGNUPS_PER_HOUR,
        googleOAuthEnabled: env.GOOGLE_OAUTH_ENABLED,
        emailProvider: env.EMAIL_PROVIDER,
        emailDispatchMode: env.EMAIL_DISPATCH_MODE,
        pdfEngine: env.PDF_ENGINE ?? 'pdf-lib',
        aiProvider: env.AI_PROVIDER,
      },
      'Agree2Met Public Beta v2.0 server started (inline outbox, pdf-lib engine, local ClamAV quarantine worker)',
    );
  });

  let shuttingDown = false;
  async function shutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down Public Beta server');
    server.close(async () => {
      await prisma.$disconnect().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  logger.error({ err: sanitizeErrorForLog(err) }, 'Public Beta server failed to start');
  process.exit(1);
});
