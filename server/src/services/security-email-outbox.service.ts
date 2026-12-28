import crypto from 'node:crypto';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { emailService, EmailProviderError, sanitizeProviderDiagnostic } from './email.service.js';

export type SecurityEmailPurpose = 'VERIFY_EMAIL' | 'PASSWORD_RESET' | 'ACCOUNT_DELETED';

export interface EnqueueSecurityEmailInput {
  userId?: string | null;
  purpose: SecurityEmailPurpose;
  recipientEmail: string;
  subject: string;
  html: string;
  text: string;
  deliveryKey: string;
  expiresAt: Date;
}

export interface DispatchOutcome {
  outboxId: string;
  status: 'SENT' | 'RETRYABLE_FAILED' | 'PERMANENT_FAILED' | 'DUPLICATE_SUPPRESSED' | 'PENDING';
}

const MAX_RETRY_ATTEMPTS = 5;
const BASE_BACKOFF_SECONDS = 30;

function computeNextRetryAt(attemptCount: number, now: Date): Date {
  const exp = Math.min(Math.max(attemptCount - 1, 0), 6);
  const delaySec = BASE_BACKOFF_SECONDS * Math.pow(2, exp);
  return new Date(now.getTime() + delaySec * 1000);
}

/**
 * Durable write-ahead security-email outbox for user-scoped emails (verification,
 * password reset, account deletion). Works cleanly without 24/7 BullMQ workers
 * by performing one bounded inline send attempt and scrubbing sensitive links once
 * terminal (`SENT` / `DUPLICATE_SUPPRESSED` / `PERMANENT_FAILED`).
 */
export class SecurityEmailOutboxService {
  public async enqueueAndDispatch(input: EnqueueSecurityEmailInput): Promise<DispatchOutcome> {
    const email = input.recipientEmail.toLowerCase().trim();
    const deliveryKey = input.deliveryKey.slice(0, 220);

    const existing = await prisma.securityEmailOutbox.findUnique({
      where: { deliveryKey },
    });
    if (existing) {
      if (existing.status === 'SENT' || existing.status === 'DUPLICATE_SUPPRESSED') {
        return { outboxId: existing.id, status: existing.status };
      }
      return this.attemptDispatchById(existing.id);
    }

    const row = await prisma.securityEmailOutbox.create({
      data: {
        userId: input.userId ?? null,
        purpose: input.purpose,
        recipientEmail: email,
        subject: input.subject.slice(0, 300),
        payloadJson: {
          html: input.html,
          text: input.text,
        },
        deliveryKey,
        status: 'PENDING',
        attemptCount: 0,
        expiresAt: input.expiresAt,
      },
    });

    return this.attemptDispatchById(row.id);
  }

  public async attemptDispatchById(outboxId: string): Promise<DispatchOutcome> {
    const now = new Date();
    const row = await prisma.securityEmailOutbox.findUnique({ where: { id: outboxId } });
    if (!row) {
      return { outboxId, status: 'PERMANENT_FAILED' };
    }

    if (
      row.status === 'SENT' ||
      row.status === 'DUPLICATE_SUPPRESSED' ||
      row.status === 'PERMANENT_FAILED'
    ) {
      return { outboxId: row.id, status: row.status };
    }

    // Expired security tokens must never be sent; scrub sensitive content.
    if (row.expiresAt.getTime() <= now.getTime()) {
      await prisma.securityEmailOutbox.update({
        where: { id: row.id },
        data: {
          status: 'PERMANENT_FAILED',
          payloadJson: {},
          lastError: 'Security email expired before delivery; payload scrubbed.',
        },
      });
      return { outboxId: row.id, status: 'PERMANENT_FAILED' };
    }

    const payload = (row.payloadJson as { html?: string; text?: string }) || {};
    if (!payload.html && !payload.text) {
      await prisma.securityEmailOutbox.update({
        where: { id: row.id },
        data: {
          status: 'PERMANENT_FAILED',
          lastError: 'Missing email payload body.',
        },
      });
      return { outboxId: row.id, status: 'PERMANENT_FAILED' };
    }

    try {
      await emailService.sendEmail({
        to: row.recipientEmail,
        subject: row.subject,
        html: payload.html,
        text: payload.text,
        deliveryId: row.id,
      });

      // Scrub sensitive link/body immediately after confirmed provider acceptance.
      await prisma.securityEmailOutbox.update({
        where: { id: row.id },
        data: {
          status: 'SENT',
          sentAt: now,
          attemptCount: { increment: 1 },
          nextRetryAt: null,
          lastError: null,
          payloadJson: {},
        },
      });

      return { outboxId: row.id, status: 'SENT' };
    } catch (err: unknown) {
      const nextAttempt = row.attemptCount + 1;
      const safeErr = sanitizeProviderDiagnostic(
        err instanceof Error ? err.message : String(err),
        env.BREVO_API_KEY,
      ).slice(0, 290);

      if (err instanceof EmailProviderError && err.code === 'EMAIL_DUPLICATE_SUPPRESSED') {
        await prisma.securityEmailOutbox.update({
          where: { id: row.id },
          data: {
            status: 'DUPLICATE_SUPPRESSED',
            attemptCount: nextAttempt,
            nextRetryAt: null,
            lastError: 'Duplicate retry suppressed by provider idempotencyKey.',
            payloadJson: {},
          },
        });
        logger.warn({ outboxId: row.id, purpose: row.purpose }, 'Security email duplicate suppressed');
        return { outboxId: row.id, status: 'DUPLICATE_SUPPRESSED' };
      }

      const retryable =
        err instanceof EmailProviderError ? err.retryable : true;
      const exhausted = nextAttempt >= MAX_RETRY_ATTEMPTS;

      if (!retryable || exhausted) {
        await prisma.securityEmailOutbox.update({
          where: { id: row.id },
          data: {
            status: 'PERMANENT_FAILED',
            attemptCount: nextAttempt,
            nextRetryAt: null,
            lastError: safeErr || 'Permanent delivery failure',
            payloadJson: {},
          },
        });
        logger.error(
          { outboxId: row.id, purpose: row.purpose, attempts: nextAttempt, retryable },
          'Security email permanently failed; payload scrubbed',
        );
        return { outboxId: row.id, status: 'PERMANENT_FAILED' };
      }

      await prisma.securityEmailOutbox.update({
        where: { id: row.id },
        data: {
          status: 'RETRYABLE_FAILED',
          attemptCount: nextAttempt,
          nextRetryAt: computeNextRetryAt(nextAttempt, now),
          lastError: safeErr || 'Temporary delivery failure',
        },
      });
      logger.warn(
        { outboxId: row.id, purpose: row.purpose, attempts: nextAttempt },
        'Security email deferred for bounded retry',
      );
      return { outboxId: row.id, status: 'RETRYABLE_FAILED' };
    }
  }

  /**
   * Bounded authenticated ops drain (max 10 emails per invocation) for retrying
   * RETRYABLE_FAILED or orphaned PENDING rows without running a 24/7 worker.
   */
  public async drainPendingBatch(maxItems = 10): Promise<{
    processed: number;
    sent: number;
    suppressed: number;
    retryable: number;
    failed: number;
  }> {
    const limit = Math.min(Math.max(Math.floor(maxItems), 1), 25);
    const now = new Date();
    const candidates = await prisma.securityEmailOutbox.findMany({
      where: {
        OR: [
          { status: 'PENDING', attemptCount: 0, createdAt: { lte: new Date(now.getTime() - 15_000) } },
          { status: 'RETRYABLE_FAILED', nextRetryAt: { lte: now } },
        ],
      },
      orderBy: [{ createdAt: 'asc' }],
      take: limit,
      select: { id: true },
    });

    const summary = { processed: 0, sent: 0, suppressed: 0, retryable: 0, failed: 0 };
    for (const c of candidates) {
      summary.processed += 1;
      const result = await this.attemptDispatchById(c.id);
      if (result.status === 'SENT') summary.sent += 1;
      else if (result.status === 'DUPLICATE_SUPPRESSED') summary.suppressed += 1;
      else if (result.status === 'RETRYABLE_FAILED') summary.retryable += 1;
      else if (result.status === 'PERMANENT_FAILED') summary.failed += 1;
    }
    return summary;
  }

  public async canResendVerification(email: string): Promise<{ allowed: boolean; reason?: string }> {
    const normalized = email.toLowerCase().trim();
    const now = Date.now();
    const oneMinuteAgo = new Date(now - 60_000);
    const oneHourAgo = new Date(now - 3_600_000);

    const recent = await prisma.securityEmailOutbox.findMany({
      where: {
        recipientEmail: normalized,
        purpose: 'VERIFY_EMAIL',
        createdAt: { gte: oneHourAgo },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
      take: 5,
    });

    if (recent.length > 0 && recent[0]!.createdAt.getTime() >= oneMinuteAgo.getTime()) {
      return { allowed: false, reason: 'cooldown' };
    }
    if (recent.length >= 3) {
      return { allowed: false, reason: 'hourly_cap' };
    }
    return { allowed: true };
  }

  public buildDeliveryKey(purpose: SecurityEmailPurpose, userId: string, tokenHashPrefix: string): string {
    const nonce = crypto.randomBytes(6).toString('hex');
    return `${purpose.toLowerCase()}:${userId}:${tokenHashPrefix.slice(0, 16)}:${nonce}`;
  }
}

export const securityEmailOutboxService = new SecurityEmailOutboxService();
