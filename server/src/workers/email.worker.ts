import { Worker, Job, UnrecoverableError } from 'bullmq';
import { redis } from '../config/redis.js';
import { TRANSACTIONAL_EMAIL_QUEUE, getBullmqPrefixOption } from '../queues/index.js';
import { emailService, EmailOptions, EmailProviderError } from '../services/email.service.js';
import { notificationService } from '../services/notification.service.js';
import { logger } from '../utils/logger.js';
import { runWithRequestId } from '../utils/request-context.js';

export function createEmailWorker(): Worker<EmailOptions> {
  const worker = new Worker<EmailOptions>(
    TRANSACTIONAL_EMAIL_QUEUE,
    async (job: Job<EmailOptions>) =>
      runWithRequestId(job.data.requestId, async () => {
        logger.info(
          {
            jobId: job.id,
            requestId: job.data.requestId,
            deliveryId: job.data.deliveryId,
            provider: emailService.getProvider(),
          },
          'Processing email job',
        );
        try {
          if (job.data.deliveryId) {
            return await notificationService.executeDeliveryById(job.data.deliveryId);
          }
          return await emailService.sendEmail(job.data);
        } catch (error) {
          if (error instanceof EmailProviderError && !error.retryable) {
            throw new UnrecoverableError(error.message);
          }
          throw error;
        }
      }),
    {
      connection: redis,
      ...getBullmqPrefixOption(),
      concurrency: 5,
      lockDuration: 30000,
      stalledInterval: 15000,
    },
  );

  worker.on('completed', (job: Job<EmailOptions>) => {
    logger.info({ jobId: job.id, requestId: job.data?.requestId }, 'Email job completed successfully');
  });

  worker.on('failed', (job: Job<EmailOptions> | undefined, error: Error) => {
    logger.error({ jobId: job?.id, requestId: job?.data?.requestId, error }, 'Email job failed');
  });

  return worker;
}
