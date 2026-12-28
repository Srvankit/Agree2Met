import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { enqueueTransactionalEmail } from '../queues/index.js';
import { emailService, EmailOptions, EmailProviderError } from './email.service.js';
import { auditService } from './audit.service.js';
import { escapeHtml } from '../utils/html.js';
import { logger } from '../utils/logger.js';
import { AppError, BadRequestError, NotFoundError } from '../errors/app-error.js';
import {
  NOTIFICATION_EVENT_CATALOGUE,
  NOTIFICATION_EVENT_TYPES,
  NotificationEventType,
  isValidNotificationEventType,
  sanitizeRelativeLinkPath,
} from '../constants/notification-events.js';
import {
  computeQuietHoursDeferral,
  getLocalTimeParts,
  isValidIanaTimezone,
  normalizeTimezone,
  parseHhMmToMinutes,
} from '../utils/timezone.js';

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

export interface InternalNotificationInput {
  kind: 'INTERNAL';
  organizationId: string;
  userId: string;
  agreementId?: string | null;
  eventType: NotificationEventType;
  title: string;
  body: string;
  linkPath?: string | null;
  dedupeKey: string;
  emailSubject?: string;
  emailActionLabel?: string;
  /** Security-critical notices bypass opt-outs, quiet hours, and digest batching */
  forceSecurityBypass?: boolean;
  metadata?: Record<string, unknown>;
}

export interface ExternalEmailInput {
  kind: 'EXTERNAL_EMAIL';
  organizationId: string;
  agreementId?: string | null;
  eventType: NotificationEventType;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  html: string;
  text: string;
  deliveryKey: string;
}

export interface SecurityEmailInput {
  organizationId?: string | null;
  userId?: string | null;
  agreementId?: string | null;
  toEmail: string;
  subject: string;
  html: string;
  text: string;
  deliveryKey: string;
  inAppTitle?: string;
  inAppBody?: string;
  inAppLinkPath?: string;
}

export type OutboxDispatchItem = {
  deliveryId: string;
  sendAfter: Date;
  deferredToDigest: boolean;
};

function sanitizePlainText(value: string, maxLen = 250): string {
  // Strip control characters and collapse whitespace; store plain text (no HTML tags)
  return (value || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function assertNoSensitiveLeak(text: string): void {
  const lower = (text || '').toLowerCase();
  if (lower.includes('/sign#') || lower.includes('?token=')) {
    throw new BadRequestError('Notification text or metadata must not contain raw invitation links.');
  }
}

export class NotificationService {
  constructor(private readonly clock: Clock = systemClock) {}

  /**
   * Builds standard sanitized HTML/Text email markup for internal notifications.
   * All dynamic strings are HTML-escaped via `escapeHtml`.
   */
  private buildInternalEmailContent(params: {
    subject: string;
    title: string;
    body: string;
    linkPath: string | null;
    actionLabel?: string;
  }): { html: string; text: string } {
    const clientUrl = env.CLIENT_URL || 'http://localhost:5173';
    const fullUrl = params.linkPath ? `${clientUrl}${params.linkPath}` : `${clientUrl}/app/notifications`;
    const actionLabel = params.actionLabel || 'Open in Agree2Met';
    const safeTitle = escapeHtml(params.title);
    const safeBody = escapeHtml(params.body);
    const safeAction = escapeHtml(actionLabel);

    const html = emailService.getBaseHtmlTemplate(
      escapeHtml(params.subject),
      `
        <h2 style="margin-top:0;color:#111827;">${safeTitle}</h2>
        <p>${safeBody}</p>
        <p style="margin:24px 0;">
          <a href="${escapeHtml(fullUrl)}" style="background-color:#2563eb;color:#ffffff;padding:10px 20px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:600;">${safeAction}</a>
        </p>
        <p style="font-size:12px;color:#6b7280;">You are receiving this notification based on your Agree2Met notification settings.</p>
      `
    );

    const text = `${params.title}\n\n${params.body}\n\nOpen in Agree2Met: ${fullUrl}`;
    return { html, text };
  }

  /**
   * Transactional Outbox writer: records in-app notifications & email delivery rows inside `tx`.
   * Duplicate `dedupeKey` or `deliveryKey` values are safely ignored via `skipDuplicates: true`
   * so PostgreSQL transactions are never aborted by unique constraint conflicts.
   */
  public async recordInTx(
    input: InternalNotificationInput | ExternalEmailInput,
    tx: Prisma.TransactionClient
  ): Promise<OutboxDispatchItem[]> {
    const now = this.clock.now();
    const outboxItems: OutboxDispatchItem[] = [];

    if (!isValidNotificationEventType(input.eventType)) {
      throw new BadRequestError(`Unsupported notification event type: ${input.eventType}`);
    }

    if (input.kind === 'EXTERNAL_EMAIL') {
      // External signers/counterparties are STRICTLY email-only: never create in-app rows or digest items.
      const deliveryId = crypto.randomUUID();
      const inserted = await tx.notificationDelivery.createMany({
        data: [
          {
            id: deliveryId,
            organizationId: input.organizationId,
            notificationId: null,
            userId: null,
            channel: 'EMAIL',
            eventType: input.eventType,
            recipientEmail: input.recipientEmail.toLowerCase(),
            subject: sanitizePlainText(input.subject, 450),
            payload: {
              html: input.html,
              text: input.text,
              recipientName: input.recipientName,
              agreementId: input.agreementId || null,
            },
            status: 'PENDING',
            sendAfter: now,
            deliveryKey: input.deliveryKey,
          },
        ],
        skipDuplicates: true,
      });

      if (inserted.count > 0) {
        outboxItems.push({ deliveryId, sendAfter: now, deferredToDigest: false });
      }
      return outboxItems;
    }

    // Internal user notification path
    const safeTitle = sanitizePlainText(input.title, 250);
    const safeBody = sanitizePlainText(input.body, 1000);
    assertNoSensitiveLeak(safeTitle);
    assertNoSensitiveLeak(safeBody);

    const safeLinkPath = sanitizeRelativeLinkPath(input.linkPath);
    if (input.linkPath && !safeLinkPath) {
      throw new BadRequestError(`Invalid relative notification linkPath: ${input.linkPath}`);
    }

    const meta = NOTIFICATION_EVENT_CATALOGUE[input.eventType];
    const isSecurity = Boolean(input.forceSecurityBypass || meta.isSecurityCritical);

    const [user, pref, settings] = await Promise.all([
      tx.user.findUnique({
        where: { id: input.userId },
        select: { id: true, email: true },
      }),
      tx.notificationPreference.findUnique({
        where: {
          uq_notif_pref_org_user_event: {
            organizationId: input.organizationId,
            userId: input.userId,
            eventType: input.eventType,
          },
        },
      }),
      tx.userNotificationSetting.findUnique({
        where: {
          uq_user_notif_settings_org_user: {
            organizationId: input.organizationId,
            userId: input.userId,
          },
        },
      }),
    ]);

    if (!user) {
      return outboxItems;
    }

    const inAppEnabled = isSecurity ? true : (pref ? pref.inAppEnabled : meta.defaultInApp);
    const emailEnabled = isSecurity ? true : (pref ? pref.emailEnabled : meta.defaultEmail);

    let createdNotificationId: string | null = null;
    if (inAppEnabled) {
      const candidateId = crypto.randomUUID();
      const notifInsert = await tx.notification.createMany({
        data: [
          {
            id: candidateId,
            organizationId: input.organizationId,
            userId: input.userId,
            agreementId: input.agreementId || null,
            eventType: input.eventType,
            title: safeTitle,
            body: safeBody,
            linkPath: safeLinkPath,
            isRead: false,
            dedupeKey: input.dedupeKey,
            metadata: (input.metadata || {}) as Prisma.InputJsonValue,
            createdAt: now,
          },
        ],
        skipDuplicates: true,
      });

      if (notifInsert.count > 0) {
        createdNotificationId = candidateId;
      } else {
        // Idempotent duplicate: if notification already exists, skip redundant email re-creation too unless unique email key
        const existingNotif = await tx.notification.findUnique({
          where: { uq_notifications_user_dedupe: { userId: input.userId, dedupeKey: input.dedupeKey } },
          select: { id: true },
        });
        createdNotificationId = existingNotif?.id || null;
      }
    }

    if (emailEnabled && user.email) {
      const subject = sanitizePlainText(input.emailSubject || safeTitle, 450);
      const emailContent = this.buildInternalEmailContent({
        subject,
        title: safeTitle,
        body: safeBody,
        linkPath: safeLinkPath,
        actionLabel: input.emailActionLabel,
      });

      const tz = normalizeTimezone(settings?.timezone);
      const digestMode = isSecurity ? 'IMMEDIATE' : (settings?.digestMode || 'IMMEDIATE');

      if (digestMode === 'DAILY_DIGEST' && !isSecurity) {
        const localNow = getLocalTimeParts(now, tz);
        const deliveryId = crypto.randomUUID();
        const delInsert = await tx.notificationDelivery.createMany({
          data: [
            {
              id: deliveryId,
              organizationId: input.organizationId,
              notificationId: createdNotificationId,
              userId: input.userId,
              channel: 'DIGEST_EMAIL',
              eventType: input.eventType,
              recipientEmail: user.email.toLowerCase(),
              subject,
              payload: {
                title: safeTitle,
                body: safeBody,
                linkPath: safeLinkPath,
                agreementId: input.agreementId || null,
              },
              status: 'DEFERRED',
              sendAfter: now,
              digestBucketDate: localNow.dateKey,
              deliveryKey: `digest:${input.userId}:${input.dedupeKey}`,
            },
          ],
          skipDuplicates: true,
        });

        if (delInsert.count > 0) {
          outboxItems.push({ deliveryId, sendAfter: now, deferredToDigest: true });
        }
      } else {
        let sendAfter = now;
        let status: 'PENDING' | 'DEFERRED' = 'PENDING';

        if (!isSecurity && settings?.quietHoursEnabled) {
          const deferredUntil = computeQuietHoursDeferral(now, settings);
          if (deferredUntil && deferredUntil.getTime() > now.getTime()) {
            sendAfter = deferredUntil;
            status = 'DEFERRED';
          }
        }

        const deliveryId = crypto.randomUUID();
        const delInsert = await tx.notificationDelivery.createMany({
          data: [
            {
              id: deliveryId,
              organizationId: input.organizationId,
              notificationId: createdNotificationId,
              userId: input.userId,
              channel: 'EMAIL',
              eventType: input.eventType,
              recipientEmail: user.email.toLowerCase(),
              subject,
              payload: {
                html: emailContent.html,
                text: emailContent.text,
                agreementId: input.agreementId || null,
              },
              status,
              sendAfter,
              deliveryKey: `email:${input.userId}:${input.dedupeKey}`,
            },
          ],
          skipDuplicates: true,
        });

        if (delInsert.count > 0) {
          outboxItems.push({ deliveryId, sendAfter, deferredToDigest: false });
        }
      }
    }

    return outboxItems;
  }

  /**
   * Post-commit BullMQ dispatcher: MUST only be called AFTER the database transaction commits!
   */
  public async dispatchOutboxItems(items: OutboxDispatchItem[]): Promise<void> {
    if (!items || items.length === 0) return;

    const nowMs = this.clock.now().getTime();
    for (const item of items) {
      if (item.deferredToDigest) {
        // Daily digest items are swept cleanly by the hourly/minute cron digest runner
        continue;
      }

      const delayMs = Math.max(0, item.sendAfter.getTime() - nowMs);
      const delivery = await prisma.notificationDelivery.findUnique({
        where: { id: item.deliveryId },
      });
      if (!delivery || delivery.status === 'SENT') continue;

      const payload = (delivery.payload as Record<string, any>) || {};
      const emailOpts: EmailOptions & { deliveryId: string } = {
        to: delivery.recipientEmail,
        subject: delivery.subject,
        html: payload.html,
        text: payload.text,
        deliveryId: delivery.id,
      };

      await enqueueTransactionalEmail(emailOpts, 'notification-delivery', {
        jobId: `notif-delivery-${delivery.id}`,
        delay: delayMs > 0 ? delayMs : undefined,
      }).catch((err) => {
        logger.error({ err, deliveryId: delivery.id }, 'Failed to enqueue notification delivery job');
      });
    }
  }

  /**
   * Convenience standalone emit (runs transaction + post-commit BullMQ dispatch).
   */
  public async emit(input: InternalNotificationInput | ExternalEmailInput): Promise<OutboxDispatchItem[]> {
    const items = await prisma.$transaction(async (tx) => this.recordInTx(input, tx));
    await this.dispatchOutboxItems(items);
    return items;
  }

  /**
   * Security-critical email helper (password reset, email verification, access-code lockouts).
   * Always bypasses user opt-outs, quiet hours, and digest batching.
   */
  public async sendSecurityEmail(input: SecurityEmailInput): Promise<void> {
    const now = this.clock.now();
    if (input.organizationId) {
      const deliveryId = crypto.randomUUID();
      const inserted = await prisma.notificationDelivery.createMany({
        data: [
          {
            id: deliveryId,
            organizationId: input.organizationId,
            userId: input.userId || null,
            channel: 'EMAIL',
            eventType: 'SECURITY_CRITICAL',
            recipientEmail: input.toEmail.toLowerCase(),
            subject: sanitizePlainText(input.subject, 450),
            payload: {
              html: input.html,
              text: input.text,
              agreementId: input.agreementId || null,
            },
            status: 'PENDING',
            sendAfter: now,
            deliveryKey: `security:${input.deliveryKey}`,
          },
        ],
        skipDuplicates: true,
      });

      if (inserted.count === 0) return;

      await enqueueTransactionalEmail(
        {
          to: input.toEmail.toLowerCase(),
          subject: input.subject,
          html: input.html,
          text: input.text,
          deliveryId,
        },
        'security-email',
        { jobId: `notif-delivery-${deliveryId}` },
      ).catch((err) => logger.error({ err, deliveryId }, 'Failed to enqueue security email job'));
    } else {
      await enqueueTransactionalEmail(
        {
          to: input.toEmail.toLowerCase(),
          subject: input.subject,
          html: input.html,
          text: input.text,
        },
        'security-email',
        {
          jobId: `security-email-${crypto.createHash('sha256').update(input.deliveryKey).digest('hex').slice(0, 24)}`,
        },
      ).catch((err) => logger.error({ err, to: input.toEmail }, 'Failed to enqueue user security email'));
    }
  }

  /**
   * Idempotent delivery execution called by email.worker.ts (and quiet-hours recovery sweep).
   */
  public async executeDeliveryById(deliveryId: string): Promise<{ delivered: boolean; skipped?: boolean }> {
    const now = this.clock.now();
    const delivery = await prisma.notificationDelivery.findUnique({ where: { id: deliveryId } });
    if (!delivery) return { delivered: false, skipped: true };
    if (
      delivery.status === 'SENT' ||
      delivery.status === 'SKIPPED' ||
      delivery.status === 'DUPLICATE_SUPPRESSED'
    ) {
      return { delivered: false, skipped: true };
    }
    if (delivery.sendAfter.getTime() > now.getTime()) {
      return { delivered: false, skipped: true };
    }

    const payload = (delivery.payload as Record<string, any>) || {};
    try {
      await emailService.sendEmail({
        to: delivery.recipientEmail,
        subject: delivery.subject,
        html: payload.html,
        text: payload.text,
        deliveryId: delivery.id,
      });

      await prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'SENT',
          sentAt: now,
          attemptCount: { increment: 1 },
          lastError: null,
        },
      });
      return { delivered: true };
    } catch (err: any) {
      if (err instanceof EmailProviderError && err.code === 'EMAIL_DUPLICATE_SUPPRESSED') {
        await prisma.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'DUPLICATE_SUPPRESSED',
            attemptCount: { increment: 1 },
            lastError:
              'Duplicate retry suppressed by provider idempotencyKey (prior request accepted within 30m window)',
          },
        });
        logger.warn(
          { deliveryId: delivery.id, provider: err.provider, code: err.code },
          'Outbox delivery duplicate retry suppressed by email provider',
        );
        return { delivered: false, skipped: true };
      }

      const nextAttempts = delivery.attemptCount + 1;
      await prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: nextAttempts >= 3 ? 'FAILED' : delivery.status,
          attemptCount: nextAttempts,
          lastError: String(err?.message || 'Delivery failed').slice(0, 480),
        },
      });
      throw err;
    }
  }

  /**
   * Flushes any quiet-hours DEFERRED email deliveries whose `sendAfter <= now`,
   * plus orphaned PENDING outbox rows whose initial Redis enqueue failed.
   */
  public async sweepDueDeferredEmails(options?: { includeRecentPending?: boolean }): Promise<{ enqueuedCount: number }> {
    const now = this.clock.now();
    const pendingCutoff = options?.includeRecentPending ? now : new Date(now.getTime() - 15_000);
    const due = await prisma.notificationDelivery.findMany({
      where: {
        channel: 'EMAIL',
        sendAfter: { lte: now },
        OR: [
          { status: 'DEFERRED' },
          { status: 'PENDING', attemptCount: 0, createdAt: { lte: pendingCutoff } },
        ],
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 500,
    });

    for (const del of due) {
      const payload = (del.payload as Record<string, any>) || {};
      await enqueueTransactionalEmail(
        {
          to: del.recipientEmail,
          subject: del.subject,
          html: payload.html,
          text: payload.text,
          deliveryId: del.id,
        },
        'notification-delivery',
        { jobId: `notif-delivery-${del.id}` },
      ).catch((err) => logger.error({ err, deliveryId: del.id }, 'Failed to re-enqueue deferred/pending delivery'));
    }

    return { enqueuedCount: due.length };
  }

  /**
   * Batches daily digest notifications once per local day at or after each user's configured `digestHour`.
   */
  public async processDailyDigests(overrideNow?: Date): Promise<{ digestsSent: number; itemsBatched: number }> {
    const now = overrideNow || this.clock.now();
    const digestUsers = await prisma.userNotificationSetting.findMany({
      where: { digestMode: 'DAILY_DIGEST' },
      include: {
        user: { select: { id: true, email: true } },
        organization: { select: { id: true, name: true } },
      },
    });

    let digestsSent = 0;
    let itemsBatched = 0;

    for (const setting of digestUsers) {
      if (!setting.user?.email) continue;
      const tz = normalizeTimezone(setting.timezone);
      const localNow = getLocalTimeParts(now, tz);

      // Only send at or after configured local digest hour
      if (localNow.hour < setting.digestHour) continue;

      // Ensure at most one digest per local calendar day
      if (setting.lastDigestSentAt) {
        const lastLocal = getLocalTimeParts(setting.lastDigestSentAt, tz);
        if (lastLocal.dateKey === localNow.dateKey) continue;
      }

      const pendingItems = await prisma.notificationDelivery.findMany({
        where: {
          organizationId: setting.organizationId,
          userId: setting.userId,
          channel: 'DIGEST_EMAIL',
          status: 'DEFERRED',
        },
        orderBy: { createdAt: 'asc' },
        take: 100,
      });

      if (pendingItems.length === 0) continue;

      const clientUrl = env.CLIENT_URL || 'http://localhost:5173';
      const safeOrgName = escapeHtml(setting.organization.name);
      const listHtml = pendingItems
        .map((item) => {
          const p = (item.payload as Record<string, any>) || {};
          const link = sanitizeRelativeLinkPath(p.linkPath) || '/app/notifications';
          return `<li style="margin-bottom:12px;">
            <strong>${escapeHtml(p.title || item.subject)}</strong><br/>
            <span style="color:#4b5563;">${escapeHtml(p.body || '')}</span><br/>
            <a href="${escapeHtml(`${clientUrl}${link}`)}" style="color:#2563eb;font-size:13px;">Open in Agree2Met</a>
          </li>`;
        })
        .join('');

      const listText = pendingItems
        .map((item, idx) => {
          const p = (item.payload as Record<string, any>) || {};
          const link = sanitizeRelativeLinkPath(p.linkPath) || '/app/notifications';
          return `${idx + 1}. ${p.title || item.subject} — ${p.body || ''} (${clientUrl}${link})`;
        })
        .join('\n');

      const subject = `Daily Digest (${pendingItems.length} updates) — ${setting.organization.name}`;
      const html = emailService.getBaseHtmlTemplate(
        escapeHtml(subject),
        `
          <h2 style="margin-top:0;color:#111827;">Your Daily Summary — ${safeOrgName}</h2>
          <p>You have <strong>${pendingItems.length}</strong> activity update${pendingItems.length === 1 ? '' : 's'} for ${escapeHtml(localNow.dateKey)}:</p>
          <ul style="padding-left:20px;">${listHtml}</ul>
          <p style="margin-top:20px;">
            <a href="${escapeHtml(`${clientUrl}/app/notifications`)}" style="background-color:#2563eb;color:#ffffff;padding:10px 18px;text-decoration:none;border-radius:6px;display:inline-block;">View All Notifications</a>
          </p>
        `
      );
      const text = `Daily Summary (${setting.organization.name} — ${localNow.dateKey}):\n\n${listText}\n\nView all: ${clientUrl}/app/notifications`;

      await emailService.sendEmail({
        to: setting.user.email,
        subject,
        html,
        text,
      });

      const itemIds = pendingItems.map((i) => i.id);
      await prisma.$transaction([
        prisma.notificationDelivery.updateMany({
          where: { id: { in: itemIds } },
          data: { status: 'SENT', sentAt: now, attemptCount: { increment: 1 } },
        }),
        prisma.userNotificationSetting.update({
          where: { id: setting.id },
          data: { lastDigestSentAt: now },
        }),
      ]);

      digestsSent++;
      itemsBatched += pendingItems.length;
    }

    return { digestsSent, itemsBatched };
  }

  /**
   * 90-day retention purge for old notifications and completed email deliveries.
   */
  public async purgeOldRecords(retentionDays = 90): Promise<{ deletedNotifications: number; deletedDeliveries: number }> {
    const cutoff = new Date(this.clock.now().getTime() - retentionDays * 24 * 60 * 60 * 1000);
    const [notifs, deliveries] = await prisma.$transaction([
      prisma.notification.deleteMany({
        where: { createdAt: { lt: cutoff } },
      }),
      prisma.notificationDelivery.deleteMany({
        where: {
          createdAt: { lt: cutoff },
          status: { in: ['SENT', 'SKIPPED', 'DUPLICATE_SUPPRESSED'] },
        },
      }),
    ]);
    return {
      deletedNotifications: notifs.count,
      deletedDeliveries: deliveries.count,
    };
  }

  // =========================================================================
  // Phase 8D REST Service Methods
  // =========================================================================

  public async listNotifications(params: {
    organizationId: string;
    userId: string;
    unreadOnly?: boolean;
    eventType?: string;
    cursor?: string;
    limit?: number;
  }) {
    const limit = Math.min(Math.max(params.limit || 20, 1), 100);
    const where: Prisma.NotificationWhereInput = {
      organizationId: params.organizationId,
      userId: params.userId,
      archivedAt: null,
      ...(params.unreadOnly ? { isRead: false } : {}),
      ...(params.eventType ? { eventType: params.eventType } : {}),
    };

    const [rows, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(params.cursor
          ? {
              cursor: { id: params.cursor },
              skip: 1,
            }
          : {}),
      }),
      prisma.notification.count({
        where: {
          organizationId: params.organizationId,
          userId: params.userId,
          archivedAt: null,
          isRead: false,
        },
      }),
    ]);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? items[items.length - 1].id : null;

    return {
      items,
      nextCursor,
      hasMore,
      unreadCount,
    };
  }

  public async getUnreadCountWithEtag(organizationId: string, userId: string): Promise<{ unreadCount: number; etag: string }> {
    const [unreadCount, latest] = await Promise.all([
      prisma.notification.count({
        where: {
          organizationId,
          userId,
          archivedAt: null,
          isRead: false,
        },
      }),
      prisma.notification.findFirst({
        where: { organizationId, userId, archivedAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, createdAt: true, readAt: true },
      }),
    ]);

    const rawSignature = `${organizationId}:${userId}:${unreadCount}:${latest?.id || 'none'}:${latest?.createdAt?.getTime() || 0}:${latest?.readAt?.getTime() || 0}`;
    const digest = crypto.createHash('sha1').update(rawSignature).digest('hex').slice(0, 16);
    const etag = `W/"${digest}"`;
    return { unreadCount, etag };
  }

  public async markReadState(organizationId: string, userId: string, notificationId: string, read: boolean) {
    const existing = await prisma.notification.findFirst({
      where: { id: notificationId, organizationId, userId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundError('Notification not found.');
    }

    return prisma.notification.update({
      where: { id: existing.id },
      data: {
        isRead: read,
        readAt: read ? this.clock.now() : null,
      },
    });
  }

  public async markAllAsRead(organizationId: string, userId: string): Promise<{ updatedCount: number }> {
    const res = await prisma.notification.updateMany({
      where: {
        organizationId,
        userId,
        archivedAt: null,
        isRead: false,
      },
      data: {
        isRead: true,
        readAt: this.clock.now(),
      },
    });
    return { updatedCount: res.count };
  }

  public async deleteNotification(organizationId: string, userId: string, notificationId: string) {
    const existing = await prisma.notification.findFirst({
      where: { id: notificationId, organizationId, userId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundError('Notification not found.');
    }

    await prisma.notification.update({
      where: { id: existing.id },
      data: { archivedAt: this.clock.now() },
    });
    return { deleted: true, id: existing.id };
  }

  public async getPreferencesAndSettings(organizationId: string, userId: string) {
    const [prefs, settings] = await Promise.all([
      prisma.notificationPreference.findMany({
        where: { organizationId, userId },
      }),
      prisma.userNotificationSetting.findUnique({
        where: { uq_user_notif_settings_org_user: { organizationId, userId } },
      }),
    ]);

    const prefMap = new Map(prefs.map((p) => [p.eventType, p]));
    const events = NOTIFICATION_EVENT_TYPES.map((eventType) => {
      const meta = NOTIFICATION_EVENT_CATALOGUE[eventType];
      const userRow = prefMap.get(eventType);
      return {
        eventType: meta.eventType,
        label: meta.label,
        description: meta.description,
        category: meta.category,
        inAppEnabled: userRow ? userRow.inAppEnabled : meta.defaultInApp,
        emailEnabled: userRow ? userRow.emailEnabled : meta.defaultEmail,
        isSecurityCritical: meta.isSecurityCritical,
      };
    });

    return {
      settings: {
        timezone: settings?.timezone || 'UTC',
        digestMode: settings?.digestMode || 'IMMEDIATE',
        digestHour: settings?.digestHour ?? 8,
        quietHoursEnabled: settings?.quietHoursEnabled ?? false,
        quietHoursStart: settings?.quietHoursStart || '22:00',
        quietHoursEnd: settings?.quietHoursEnd || '07:00',
      },
      events,
      securityEmailPolicy: {
        locked: true,
        notice:
          'Security-critical emails (account verification, password resets, and access-code lockouts) are always enabled and bypass quiet hours and digest batching.',
      },
    };
  }

  public async updatePreferencesAndSettings(
    organizationId: string,
    userId: string,
    input: {
      settings?: {
        timezone?: string;
        digestMode?: 'IMMEDIATE' | 'DAILY_DIGEST';
        digestHour?: number;
        quietHoursEnabled?: boolean;
        quietHoursStart?: string;
        quietHoursEnd?: string;
      };
      events?: Array<{
        eventType: string;
        inAppEnabled: boolean;
        emailEnabled: boolean;
      }>;
    },
    actorEmail?: string
  ) {
    if (input.settings) {
      if (input.settings.timezone !== undefined && !isValidIanaTimezone(input.settings.timezone)) {
        throw new BadRequestError(`Invalid IANA timezone: ${input.settings.timezone}`);
      }
      if (input.settings.quietHoursStart !== undefined) {
        parseHhMmToMinutes(input.settings.quietHoursStart);
      }
      if (input.settings.quietHoursEnd !== undefined) {
        parseHhMmToMinutes(input.settings.quietHoursEnd);
      }
    }

    if (input.events) {
      for (const item of input.events) {
        if (!isValidNotificationEventType(item.eventType)) {
          throw new BadRequestError(`Unknown notification eventType: ${item.eventType}`);
        }
        const meta = NOTIFICATION_EVENT_CATALOGUE[item.eventType];
        if (meta.isSecurityCritical && !item.emailEnabled) {
          throw new AppError('Security-critical email alerts cannot be disabled.', 422, 'SECURITY_PREFERENCE_LOCKED');
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      if (input.settings) {
        const s = input.settings;
        await tx.userNotificationSetting.upsert({
          where: { uq_user_notif_settings_org_user: { organizationId, userId } },
          update: {
            ...(s.timezone !== undefined ? { timezone: s.timezone } : {}),
            ...(s.digestMode !== undefined ? { digestMode: s.digestMode } : {}),
            ...(s.digestHour !== undefined ? { digestHour: s.digestHour } : {}),
            ...(s.quietHoursEnabled !== undefined ? { quietHoursEnabled: s.quietHoursEnabled } : {}),
            ...(s.quietHoursStart !== undefined ? { quietHoursStart: s.quietHoursStart } : {}),
            ...(s.quietHoursEnd !== undefined ? { quietHoursEnd: s.quietHoursEnd } : {}),
          },
          create: {
            organizationId,
            userId,
            timezone: s.timezone || 'UTC',
            digestMode: s.digestMode || 'IMMEDIATE',
            digestHour: s.digestHour ?? 8,
            quietHoursEnabled: s.quietHoursEnabled ?? false,
            quietHoursStart: s.quietHoursStart || '22:00',
            quietHoursEnd: s.quietHoursEnd || '07:00',
          },
        });
      }

      if (input.events) {
        for (const item of input.events) {
          await tx.notificationPreference.upsert({
            where: {
              uq_notif_pref_org_user_event: {
                organizationId,
                userId,
                eventType: item.eventType,
              },
            },
            update: {
              inAppEnabled: item.inAppEnabled,
              emailEnabled: item.emailEnabled,
            },
            create: {
              organizationId,
              userId,
              eventType: item.eventType,
              inAppEnabled: item.inAppEnabled,
              emailEnabled: item.emailEnabled,
            },
          });
        }
      }

      // Record organization activity log entry for auditability
      await tx.activityLog.create({
        data: {
          organizationId,
          userId,
          action: 'NOTIFICATION_PREFERENCES_UPDATED',
          entityType: 'USER',
          entityId: userId,
          metadata: {
            actorEmail: actorEmail || null,
            updatedSettings: Boolean(input.settings),
            updatedEventsCount: input.events?.length || 0,
          },
        },
      });
    });

    // Keep auditService reference used cleanly for agreement-level audits where applicable
    void auditService;
    return this.getPreferencesAndSettings(organizationId, userId);
  }
}

export const notificationService = new NotificationService();
