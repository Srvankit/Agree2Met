import { Worker, Job } from 'bullmq';
import { redis } from '../config/redis.js';
import { CRON_SCHEDULER_QUEUE, cronSchedulerQueue, getBullmqPrefixOption } from '../queues/index.js';
import { collaborationService } from '../services/collaboration.service.js';
import { reminderService } from '../services/reminder.service.js';
import { notificationService } from '../services/notification.service.js';
import { attachmentService } from '../services/attachment.service.js';
import { integrityService } from '../services/integrity.service.js';
import { pdfGenerationService } from './pdf.worker.js';
import { logger } from '../utils/logger.js';
import { runWithRequestId } from '../utils/request-context.js';

export const JOB_SWEEP_EXPIRED = 'sweep-expired-invitations';
export const JOB_RECOVER_PDFS = 'recover-missing-executed-pdfs';
export const JOB_DUE_REMINDERS = 'process-due-reminders';
export const JOB_SWEEP_NOTIFICATIONS = 'sweep-deferred-notifications';
export const JOB_RETENTION_PURGE = 'purge-old-notifications';
export const JOB_PURGE_ATTACHMENTS = 'purge-expired-attachments';
export const JOB_ROLLING_INTEGRITY_CHECK = 'rolling-completed-integrity-check';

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

  await cronSchedulerQueue.add(
    JOB_DUE_REMINDERS,
    {},
    {
      repeat: { pattern: '* * * * *' }, // Every minute due reminder sweep
      jobId: 'minute-due-reminders',
    }
  );

  await cronSchedulerQueue.add(
    JOB_SWEEP_NOTIFICATIONS,
    {},
    {
      repeat: { pattern: '* * * * *' }, // Every minute quiet-hours deferral wakeups + digest eligibility check
      jobId: 'minute-notification-sweep',
    }
  );

  await cronSchedulerQueue.add(
    JOB_RETENTION_PURGE,
    {},
    {
      repeat: { pattern: '0 3 * * *' }, // Daily 03:00 UTC 90-day retention purge
      jobId: 'daily-retention-purge',
    }
  );

  await cronSchedulerQueue.add(
    JOB_PURGE_ATTACHMENTS,
    {},
    {
      repeat: { pattern: '30 3 * * *' }, // Daily 03:30 UTC soft-deleted attachment retention purge
      jobId: 'daily-attachment-purge',
    }
  );

  await cronSchedulerQueue.add(
    JOB_ROLLING_INTEGRITY_CHECK,
    {},
    {
      repeat: { pattern: '0 */6 * * *' }, // Every 6h rolling verification of COMPLETED agreements
      jobId: 'rolling-integrity-check',
    }
  );

  logger.info('Registered repeatable BullMQ cron schedules');
}

export function createCronWorker(): Worker {
  const worker = new Worker(
    CRON_SCHEDULER_QUEUE,
    async (job: Job) =>
      runWithRequestId(`cron:${job.name}:${job.id}`, async () => {
        if (job.name === JOB_SWEEP_EXPIRED) {
          return collaborationService.sweepExpiredInvitations();
        }
        if (job.name === JOB_RECOVER_PDFS) {
          return pdfGenerationService.recoverMissingExecutedPdfs();
        }
        if (job.name === JOB_DUE_REMINDERS) {
          return reminderService.processDueReminders();
        }
        if (job.name === JOB_SWEEP_NOTIFICATIONS) {
          const deferred = await notificationService.sweepDueDeferredEmails();
          const digest = await notificationService.processDailyDigests();
          return { deferred, digest };
        }
        if (job.name === JOB_RETENTION_PURGE) {
          return notificationService.purgeOldRecords(90);
        }
        if (job.name === JOB_PURGE_ATTACHMENTS) {
          return attachmentService.purgeExpiredDeletedAttachments(100);
        }
        if (job.name === JOB_ROLLING_INTEGRITY_CHECK) {
          return integrityService.runRollingCompletedIntegrityChecks(15);
        }
        logger.warn({ jobName: job.name, jobId: job.id }, 'Unhandled cron job name');
        return { skipped: true };
      }),
    {
      connection: redis,
      ...getBullmqPrefixOption(),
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
