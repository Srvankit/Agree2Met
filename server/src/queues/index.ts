import { Queue, JobsOptions } from 'bullmq';
import {
  PDF_GENERATION_QUEUE,
  TRANSACTIONAL_EMAIL_QUEUE,
  CRON_SCHEDULER_QUEUE,
  INTEGRITY_CHECK_QUEUE,
} from './names.js';
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { getRequestId } from '../utils/request-context.js';
import { EmailOptions } from '../services/email.service.js';

export function getBullmqPrefixOption(): { prefix?: string } {
  const sanitized = (env.REDIS_KEY_PREFIX ?? '').replace(/:+$/, '').trim();
  return sanitized ? { prefix: sanitized } : {};
}

export * from './names.js';

export const pdfGenerationQueue = new Queue(PDF_GENERATION_QUEUE, {
  connection: redis,
  ...getBullmqPrefixOption(),
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

export const transactionalEmailQueue = new Queue<EmailOptions>(TRANSACTIONAL_EMAIL_QUEUE, {
  connection: redis,
  ...getBullmqPrefixOption(),
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: 200,
    removeOnFail: 1000,
  },
});

export const cronSchedulerQueue = new Queue(CRON_SCHEDULER_QUEUE, {
  connection: redis,
  ...getBullmqPrefixOption(),
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'fixed', delay: 5000 },
    removeOnComplete: 50,
  },
});

export const integrityCheckQueue = new Queue<{
  checkId: string;
  organizationId: string;
  agreementId: string;
  requestId?: string;
}>(
  INTEGRITY_CHECK_QUEUE,
  {
    connection: redis,
    ...getBullmqPrefixOption(),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    },
  },
);

export function attachRequestId<T extends Record<string, any>>(payload: T): T & { requestId?: string } {
  const requestId = payload.requestId ?? getRequestId();
  return requestId ? { ...payload, requestId } : payload;
}

const ENQUEUE_TIMEOUT_MS = 2500;

async function enqueueWithFastFail<T>(
  queue: Queue<T>,
  jobName: string,
  data: T,
  jobOpts?: JobsOptions,
) {
  if (redis.status === 'reconnecting' || redis.status === 'close' || redis.status === 'end') {
    throw new Error(`Redis queue broker unavailable (status: ${redis.status})`);
  }

  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      queue.add(jobName as any, data as any, jobOpts),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Timed out enqueuing ${queue.name}:${jobName} after ${ENQUEUE_TIMEOUT_MS}ms`));
        }, ENQUEUE_TIMEOUT_MS);
        timer.unref();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function enqueueTransactionalEmail(
  options: EmailOptions,
  jobName: string = 'send-transactional-email',
  jobOpts?: JobsOptions,
) {
  const enriched = attachRequestId(options);

  // Free-tier / workerless mode: dispatch directly via durable inline outbox (zero BullMQ polling)
  if (env.EMAIL_DISPATCH_MODE === 'outbox_inline') {
    logger.info(
      { mode: 'outbox_inline', deliveryId: enriched.deliveryId, requestId: enriched.requestId },
      'Dispatching transactional email inline',
    );
    if (enriched.deliveryId) {
      const { notificationService } = await import('../services/notification.service.js');
      // Quiet-hours deferred deliveries stay in DB until sweepDueDeferredEmails() or ops drain
      const res = await notificationService.executeDeliveryById(enriched.deliveryId);
      return { id: `inline-${enriched.deliveryId}`, ...res };
    }
    const { emailService } = await import('../services/email.service.js');
    const info = await emailService.sendEmail(enriched);
    return { id: `inline-${info?.messageId || 'sent'}` };
  }

  logger.info(
    { mode: 'queue', deliveryId: enriched.deliveryId, requestId: enriched.requestId },
    'Enqueuing transactional email',
  );
  return enqueueWithFastFail(transactionalEmailQueue, jobName, enriched, jobOpts);
}

export async function enqueuePdfGeneration<T extends Record<string, any>>(
  jobName: string,
  payload: T,
  jobOpts?: JobsOptions,
) {
  const enriched = attachRequestId(payload);

  // Low-memory / Render Free mode: render real PDFs via pure-Node pdf-lib (zero Chromium, zero BullMQ)
  const usePdfLite =
    env.PDF_ENGINE === 'pdf-lib' || (env.BETA_PROFILE && env.PDF_ENGINE !== 'puppeteer');
  if (usePdfLite) {
    logger.info(
      {
        mode: 'pdf-lib',
        documentId: (enriched as any).documentId,
        agreementId: (enriched as any).agreementId,
        requestId: enriched.requestId,
      },
      'Rendering agreement PDF inline via pdf-lib',
    );
    const { pdfLiteService } = await import('../services/pdf-lite.service.js');
    return pdfLiteService.renderDocument({
      documentId: String((enriched as any).documentId),
      organizationId: String((enriched as any).organizationId),
      agreementId: String((enriched as any).agreementId),
      agreementVersionId: String((enriched as any).agreementVersionId),
      requestedBy: String((enriched as any).requestedBy),
      templateVersion: (enriched as any).templateVersion,
    });
  }

  logger.info(
    {
      mode: 'queue',
      documentId: (enriched as any).documentId,
      agreementId: (enriched as any).agreementId,
      requestId: enriched.requestId,
    },
    'Enqueuing PDF generation job',
  );
  return enqueueWithFastFail(pdfGenerationQueue, jobName, enriched, jobOpts);
}

export async function enqueueIntegrityCheck(
  jobName: string,
  payload: { checkId: string; organizationId: string; agreementId: string; requestId?: string },
  jobOpts?: JobsOptions,
) {
  const enriched = attachRequestId(payload);

  // Low-memory / workerless mode: run SHA-256 chain check directly (pure DB/S3, zero BullMQ)
  if (env.BETA_PROFILE) {
    logger.info(
      { mode: 'inline', checkId: enriched.checkId, agreementId: enriched.agreementId, requestId: enriched.requestId },
      'Running cryptographic integrity check inline',
    );
    const { integrityService } = await import('../services/integrity.service.js');
    return integrityService.processIntegrityCheck(enriched.checkId);
  }

  logger.info(
    { mode: 'queue', checkId: enriched.checkId, agreementId: enriched.agreementId, requestId: enriched.requestId },
    'Enqueuing integrity check job',
  );
  return enqueueWithFastFail(integrityCheckQueue, jobName, enriched, jobOpts);
}

export async function closeQueues(): Promise<void> {
  await Promise.allSettled([
    pdfGenerationQueue.close(),
    transactionalEmailQueue.close(),
    cronSchedulerQueue.close(),
    integrityCheckQueue.close(),
  ]);
  logger.info('All BullMQ queues closed successfully');
}
