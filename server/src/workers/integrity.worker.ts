import { Worker, Job } from 'bullmq';
import { redis } from '../config/redis.js';
import { INTEGRITY_CHECK_QUEUE, getBullmqPrefixOption } from '../queues/index.js';
import { integrityService } from '../services/integrity.service.js';
import { logger } from '../utils/logger.js';

export function createIntegrityWorker(): Worker {
  const worker = new Worker(
    INTEGRITY_CHECK_QUEUE,
    async (job: Job<{ checkId: string; organizationId: string; agreementId: string }>) => {
      logger.info({ jobId: job.id, checkId: job.data.checkId }, 'Processing integrity verification job');
      return integrityService.processIntegrityCheck(job.data.checkId);
    },
    {
      connection: redis,
      ...getBullmqPrefixOption(),
      concurrency: 3,
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, checkId: job?.data?.checkId, err: err.message }, 'Integrity worker job failed');
  });

  return worker;
}
