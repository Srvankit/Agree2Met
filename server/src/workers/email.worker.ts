import { Worker, Job } from 'bullmq';
import { redis } from '../config/redis.js';
import { TRANSACTIONAL_EMAIL_QUEUE, getBullmqPrefixOption } from '../queues/index.js';
import { emailService, EmailOptions } from '../services/email.service.js';
import { notificationService } from '../services/notification.service.js';
import { logger } from '../utils/logger.js';
import { runWithRequestId } from '../utils/request-context.js';

export function createEmailWorker(): Worker<EmailOptions> {
  const worker = new Worker<EmailOptions>(
    TRANSACTIONAL_EMAIL_QUEUE,
    async (job: Job<EmailOptions>) =>
      runWithRequestId(job.data.requestId, async () => {
        logger.info(
          { jobId: job.id, requestId: job.data.requestId, deliveryId: job.data.deliveryId, to: job.data.to, subject: job.data.subject },
          'Processing email job',
        );
        if (job.data.deliveryId) {
          return notificationService.executeDeliveryById(job.data.deliveryId);
        }
        return emailService.sendEmail(job.data);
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
