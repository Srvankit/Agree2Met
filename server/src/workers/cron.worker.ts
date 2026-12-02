import { Worker, Job } from 'bullmq';
import { redis } from '../config/redis.js';
import { CRON_SCHEDULER_QUEUE, cronSchedulerQueue } from '../queues/index.js';
import { collaborationService } from '../services/collaboration.service.js';
import { pdfGenerationService } from './pdf.worker.js';
import { logger } from '../utils/logger.js';

export const JOB_SWEEP_EXPIRED = 'sweep-expired-invitations';
export const JOB_RECOVER_PDFS = 'recover-missing-executed-pdfs';

/**
 * Registers repeatable BullMQ schedules on cron-scheduler-queue.
 */
export async function registerCronSchedules(): Promise<void> {
  await cronSchedulerQueue.add(
    JOB_SWEEP_EXPIRED,
    {},
    {
      repeat: { pattern: '0 * * * *' }, // Hourly expiry sweep
      jobId: 'hourly-expiry-sweep',
    }
  );

  await cronSchedulerQueue.add(
    JOB_RECOVER_PDFS,
    {},
    {
      repeat: { pattern: '*/5 * * * *' }, // Every 5 mins recovery for failed/missing executed PDFs
      jobId: 'executed-pdf-recovery',
    }
  );

  logger.info('Registered repeatable BullMQ cron schedules');
}

export function createCronWorker(): Worker {
  const worker = new Worker(
    CRON_SCHEDULER_QUEUE,
    async (job: Job) => {
      if (job.name === JOB_SWEEP_EXPIRED) {
        return collaborationService.sweepExpiredInvitations();
      }
      if (job.name === JOB_RECOVER_PDFS) {
        return pdfGenerationService.recoverMissingExecutedPdfs();
      }
      logger.warn({ jobName: job.name, jobId: job.id }, 'Unhandled cron job name');
      return { skipped: true };
    },
    {
      connection: redis,
      concurrency: 1,
    }
  );

  worker.on('completed', (job) => {
    logger.info({ jobId: job.id, jobName: job.name }, 'Cron job completed');
  });

  worker.on('failed', (job, error) => {
    logger.error({ jobId: job?.id, jobName: job?.name, error }, 'Cron job failed');
  });

  return worker;
}
