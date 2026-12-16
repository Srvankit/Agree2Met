import { describe, expect, it, vi } from 'vitest';
import {
  QueueLike,
  getQueueDepthSummary,
  listFailedJobs,
  requeueFailedJobs,
  sanitizeFailureReason,
} from '../../src/ops/requeue-failed-jobs.js';

describe('ops/requeue-failed-jobs dead-letter CLI (1D / 12E.4)', () => {
  it('sanitizes emails, tokens, JWTs, and secrets in failed job reasons', () => {
    const raw =
      'SMTP failed for user@example.com; token=secret12345 url=https://s3.local/doc?X-Amz-Signature=deadbeef&token=abc jwt=eyJhbGciOiJIUzI1NiJ9.eyJhIjoxfQ.sig';
    const clean = sanitizeFailureReason(raw);
    expect(clean).not.toContain('user@example.com');
    expect(clean).not.toContain('secret12345');
    expect(clean).not.toContain('deadbeef');
    expect(clean).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(clean).toContain('[REDACTED_EMAIL]');
    expect(clean).toContain('[REDACTED_JWT]');
  });

  it('lists failed jobs, requires explicit confirmation, and requeues one or all failed jobs', async () => {
    const retryA = vi.fn().mockResolvedValue(undefined);
    const retryB = vi.fn().mockResolvedValue(undefined);
    const queues: Record<string, QueueLike> = {
      'pdf-generation-queue': {
        name: 'pdf-generation-queue',
        getFailed: async () => [
          {
            id: 'pdf-1',
            name: 'generate-executed-pdf',
            attemptsMade: 3,
            failedReason: 'Timeout rendering for signer@acme.com',
            timestamp: 1_700_000_000_000,
            retry: retryA,
          },
        ],
        getJob: async (id: string) =>
          id === 'pdf-1'
            ? {
                id: 'pdf-1',
                name: 'generate-executed-pdf',
                attemptsMade: 3,
                failedReason: 'Timeout',
                timestamp: 1_700_000_000_000,
                retry: retryA,
              }
            : undefined,
      },
      'transactional-email-queue': {
        name: 'transactional-email-queue',
        getFailed: async () => [
          {
            id: 'mail-1',
            name: 'send-transactional-email',
            attemptsMade: 5,
            failedReason: 'SMTP auth password=supersecret',
            timestamp: 1_700_000_005_000,
            retry: retryB,
          },
        ],
      },
    };

    const listed = await listFailedJobs(queues);
    expect(listed).toHaveLength(2);
    expect(listed[0]?.failedReason).not.toContain('signer@acme.com');
    expect(listed[1]?.failedReason).not.toContain('supersecret');

    await expect(
      requeueFailedJobs(queues, { all: true, confirmed: false }),
    ).rejects.toThrow(/confirmation/i);
    expect(retryA).not.toHaveBeenCalled();

    const single = await requeueFailedJobs(queues, {
      queue: 'pdf-generation-queue',
      jobId: 'pdf-1',
      confirmed: true,
    });
    expect(single.requeued).toEqual([{ queue: 'pdf-generation-queue', jobId: 'pdf-1' }]);
    expect(retryA).toHaveBeenCalledTimes(1);
    expect(retryB).not.toHaveBeenCalled();

    const all = await requeueFailedJobs(queues, { all: true, confirmed: true });
    expect(all.requeued).toHaveLength(2);
    expect(retryA).toHaveBeenCalledTimes(2);
    expect(retryB).toHaveBeenCalledTimes(1);

    const summary = await getQueueDepthSummary({
      'pdf-generation-queue': {
        name: 'pdf-generation-queue',
        getFailed: async () => [],
        getJobCounts: async () => ({ wait: 4, active: 1, delayed: 2, failed: 0 }),
      },
      'transactional-email-queue': {
        name: 'transactional-email-queue',
        getFailed: async () => [],
        getJobCounts: async () => ({ wait: 1, active: 0, delayed: 0, failed: 3 }),
      },
    });
    expect(summary.totals).toEqual({ waiting: 5, active: 1, delayed: 2, failed: 3 });
  });
});
