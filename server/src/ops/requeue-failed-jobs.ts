import readline from 'node:readline';
import {
  CRON_SCHEDULER_QUEUE,
  INTEGRITY_CHECK_QUEUE,
  PDF_GENERATION_QUEUE,
  TRANSACTIONAL_EMAIL_QUEUE,
} from '../queues/names.js';

export const ALL_QUEUE_NAMES = [
  PDF_GENERATION_QUEUE,
  TRANSACTIONAL_EMAIL_QUEUE,
  CRON_SCHEDULER_QUEUE,
  INTEGRITY_CHECK_QUEUE,
] as const;

export interface FailedJobLike {
  id?: string | number;
  name: string;
  attemptsMade: number;
  failedReason?: string;
  timestamp: number;
  finishedOn?: number;
  retry: () => Promise<void>;
}

export interface QueueLike {
  name: string;
  getFailed: (start?: number, end?: number) => Promise<FailedJobLike[]>;
  getJob?: (id: string) => Promise<FailedJobLike | undefined>;
  getJobCounts?: (...types: string[]) => Promise<Record<string, number>>;
  close?: () => Promise<void>;
}

export interface QueueDepthCounts {
  queue: string;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
}

export interface SanitizedFailedJobSummary {
  queue: string;
  jobId: string;
  name: string;
  attemptsMade: number;
  failedReason: string;
  timestamp: string;
}

export function sanitizeFailureReason(reason: string | undefined): string {
  if (!reason || !reason.trim()) return 'Unknown failure reason';
  return reason
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/([?&](?:token|key|secret|password|sig|signature|X-Amz-[^=]+)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\b(?:eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/g, '[REDACTED_JWT]')
    .replace(/(bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/(password|secret|token)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .slice(0, 240);
}

export async function listFailedJobs(
  queues: Record<string, QueueLike>,
  options: { queue?: string; limit?: number } = {},
): Promise<SanitizedFailedJobSummary[]> {
  const limit = Math.max(1, Math.min(options.limit ?? 100, 500));
  const targetNames = options.queue ? [options.queue] : Object.keys(queues);
  const items: SanitizedFailedJobSummary[] = [];

  for (const queueName of targetNames) {
    const queue = queues[queueName];
    if (!queue) {
      throw new Error(`Unknown queue "${queueName}". Valid queues: ${Object.keys(queues).join(', ')}`);
    }
    const jobs = await queue.getFailed(0, limit - 1);
    for (const job of jobs) {
      items.push({
        queue: queueName,
        jobId: String(job.id ?? 'unknown'),
        name: job.name,
        attemptsMade: job.attemptsMade,
        failedReason: sanitizeFailureReason(job.failedReason),
        timestamp: new Date(job.finishedOn || job.timestamp || Date.now()).toISOString(),
      });
    }
  }

  return items;
}

export async function requeueFailedJobs(
  queues: Record<string, QueueLike>,
  options: {
    queue?: string;
    jobId?: string;
    all?: boolean;
    confirmed: boolean;
  },
): Promise<{ requeued: Array<{ queue: string; jobId: string }> }> {
  if (!options.confirmed) {
    throw new Error('Requeue operation aborted: explicit confirmation (--confirm) is required.');
  }

  const requeued: Array<{ queue: string; jobId: string }> = [];

  if (options.jobId) {
    if (!options.queue) {
      throw new Error('--queue <name> is required when requeuing a specific --requeue <jobId>.');
    }
    const queue = queues[options.queue];
    if (!queue) {
      throw new Error(`Unknown queue "${options.queue}".`);
    }
    const job = queue.getJob
      ? await queue.getJob(options.jobId)
      : (await queue.getFailed(0, 499)).find((j) => String(j.id) === options.jobId);
    if (!job) {
      throw new Error(`Failed job "${options.jobId}" not found in queue "${options.queue}".`);
    }
    await job.retry();
    requeued.push({ queue: options.queue, jobId: String(job.id ?? options.jobId) });
    return { requeued };
  }

  if (!options.all) {
    throw new Error('Specify either --requeue <jobId> or --requeue-all.');
  }

  const targetNames = options.queue ? [options.queue] : Object.keys(queues);
  for (const queueName of targetNames) {
    const queue = queues[queueName];
    if (!queue) {
      throw new Error(`Unknown queue "${queueName}".`);
    }
    const failedJobs = await queue.getFailed(0, 499);
    for (const job of failedJobs) {
      await job.retry();
      requeued.push({ queue: queueName, jobId: String(job.id ?? 'unknown') });
    }
  }

  return { requeued };
}

async function createRuntimeQueues() {
  const { Queue } = await import('bullmq');
  const { redis } = await import('../config/redis.js');
  const { getBullmqPrefixOption } = await import('../queues/index.js');
  const prefixOpt = getBullmqPrefixOption();
  const map: Record<string, QueueLike> = {};
  for (const queueName of ALL_QUEUE_NAMES) {
    map[queueName] = new Queue(queueName, {
      connection: redis,
      ...prefixOpt,
    }) as unknown as QueueLike;
  }
  return { queues: map, redis };
}

async function promptInteractiveConfirmation(message: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    return false;
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(`${message} Type "yes" to proceed: `, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'yes');
    });
  });
}

export async function getQueueDepthSummary(
  queues: Record<string, QueueLike>,
  options: { queue?: string } = {},
): Promise<{
  queues: QueueDepthCounts[];
  totals: { waiting: number; active: number; delayed: number; failed: number };
}> {
  const targetNames = options.queue ? [options.queue] : Object.keys(queues);
  const items: QueueDepthCounts[] = [];
  const totals = { waiting: 0, active: 0, delayed: 0, failed: 0 };

  for (const queueName of targetNames) {
    const queue = queues[queueName];
    if (!queue) {
      throw new Error(`Unknown queue "${queueName}". Valid queues: ${Object.keys(queues).join(', ')}`);
    }
    const raw = queue.getJobCounts
      ? await queue.getJobCounts('wait', 'active', 'delayed', 'failed')
      : { wait: 0, active: 0, delayed: 0, failed: (await queue.getFailed(0, 499)).length };
    const entry: QueueDepthCounts = {
      queue: queueName,
      waiting: Number(raw.wait ?? raw.waiting ?? 0),
      active: Number(raw.active ?? 0),
      delayed: Number(raw.delayed ?? 0),
      failed: Number(raw.failed ?? 0),
    };
    totals.waiting += entry.waiting;
    totals.active += entry.active;
    totals.delayed += entry.delayed;
    totals.failed += entry.failed;
    items.push(entry);
  }

  return { queues: items, totals };
}

function parseCliArgs(argv: string[]) {
  const opts: {
    list: boolean;
    counts: boolean;
    queue?: string;
    requeueId?: string;
    requeueAll: boolean;
    confirm: boolean;
    json: boolean;
    limit: number;
  } = {
    list: false,
    counts: false,
    requeueAll: false,
    confirm: false,
    json: false,
    limit: 100,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--list') opts.list = true;
    else if (arg === '--counts') opts.counts = true;
    else if (arg === '--queue' && argv[i + 1]) opts.queue = argv[++i];
    else if (arg === '--requeue' && argv[i + 1]) opts.requeueId = argv[++i];
    else if (arg === '--requeue-all') opts.requeueAll = true;
    else if (arg === '--confirm' || arg === '--yes') opts.confirm = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--limit' && argv[i + 1]) opts.limit = Number(argv[++i]) || 100;
  }

  if (!opts.requeueId && !opts.requeueAll && !opts.counts) {
    opts.list = true;
  }
  return opts;
}

if (typeof require !== 'undefined' && require.main === module) {
  (async () => {
    const argv = process.argv.slice(2);
    if (argv.includes('--help') || argv.includes('-h')) {
      console.log(
        [
          'Usage: node ops/requeue-failed-jobs.mjs [options]',
          '  --list [--limit <count>]            List failed jobs (default)',
          '  --counts [--queue <name>]           Show queue depth & failed counts',
          '  --queue <name> --requeue <jobId>    Retry one failed job',
          '  --requeue-all [--queue <name>]      Retry failed jobs',
          '  --confirm, --yes                    Confirm retries without prompting',
          '  --json                              Print JSON results',
        ].join('\n'),
      );
      return;
    }
    const cli = parseCliArgs(argv);
    const { env } = await import('../config/env.js');
    if (!env.REDIS_URL) {
      throw new Error('REDIS_URL is required.');
    }
    const { queues, redis } = await createRuntimeQueues();
    try {
      if (cli.counts) {
        const summary = await getQueueDepthSummary(queues, { queue: cli.queue });
        if (cli.json) {
          console.log(JSON.stringify(summary));
        } else {
          for (const q of summary.queues) {
            console.log(
              `[${q.queue}] waiting=${q.waiting} active=${q.active} delayed=${q.delayed} failed=${q.failed}`,
            );
          }
          console.log(
            `[totals] waiting=${summary.totals.waiting} active=${summary.totals.active} delayed=${summary.totals.delayed} failed=${summary.totals.failed}`,
          );
        }
        return;
      }

      if (cli.list) {
        const items = await listFailedJobs(queues, { queue: cli.queue, limit: cli.limit });
        if (cli.json) {
          console.log(JSON.stringify({ failedJobs: items, count: items.length }));
        } else if (items.length === 0) {
          console.log('[requeue-failed-jobs] No failed jobs across checked queues.');
        } else {
          for (const item of items) {
            console.log(
              `[${item.queue}] id=${item.jobId} name=${item.name} attempts=${item.attemptsMade} at=${item.timestamp} reason="${item.failedReason}"`,
            );
          }
        }
        return;
      }

      let confirmed = cli.confirm;
      if (!confirmed) {
        confirmed = await promptInteractiveConfirmation(
          `Requeue failed job(s) (${cli.requeueId ? `id=${cli.requeueId}` : 'ALL'}${cli.queue ? ` in ${cli.queue}` : ''})?`,
        );
      }

      const result = await requeueFailedJobs(queues, {
        queue: cli.queue,
        jobId: cli.requeueId,
        all: cli.requeueAll,
        confirmed,
      });

      if (cli.json) {
        console.log(JSON.stringify(result));
      } else {
        console.log(`[requeue-failed-jobs] Requeued ${result.requeued.length} failed job(s).`);
      }
    } finally {
      await Promise.allSettled([
        ...Object.values(queues).map((q) => q.close?.()),
        redis.quit(),
      ]);
    }
  })()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(
        `[requeue-failed-jobs] Error: ${err instanceof Error ? err.message : String(err)}`,
      );
      process.exit(1);
    });
}
