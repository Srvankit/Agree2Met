import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { auditService } from './audit.service.js';
import { Clock, systemClock, notificationService } from './notification.service.js';
import { emailService, EmailProviderError } from './email.service.js';
import { escapeHtml } from '../utils/html.js';
import { logger } from '../utils/logger.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../errors/app-error.js';
import { addCalendarDaysAtHourInTz, getLocalTimeParts, normalizeTimezone, zonedDateTimeToUtc } from '../utils/timezone.js';

const COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
const STALE_LOCK_MS = 5 * 60 * 1000; // 5 minutes
const MAX_RETRY_ATTEMPTS = 3;

function sanitizeErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || 'Reminder delivery error');
  return msg
    .replace(/\/sign#[A-Za-z0-9_-]+/g, '/sign#[REDACTED]')
    .replace(/postgres(ql)?:\/\/[^\s]+/gi, '[REDACTED_URL]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 450);
}

export class ReminderService {
  constructor(private readonly clock: Clock = systemClock) {}

  public async getOrgReminderDefaults(organizationId: string) {
    const row = await prisma.organizationReminderDefault.findUnique({
      where: { organizationId },
    });

    return {
      organizationId,
      enabled: row?.enabled ?? true,
      signingReminderDays: Array.isArray(row?.signingReminderDays)
        ? (row!.signingReminderDays as number[])
        : [2, 5],
      expirationReminderDays: Array.isArray(row?.expirationReminderDays)
        ? (row!.expirationReminderDays as number[])
        : [7, 3, 1],
      maxDailyPerSigner: row?.maxDailyPerSigner ?? 2,
      defaultSendHour: row?.defaultSendHour ?? 9,
      updatedAt: row?.updatedAt?.toISOString() || null,
    };
  }

  public async updateOrgReminderDefaults(
    organizationId: string,
    userId: string,
    userRole: string,
    input: {
      enabled?: boolean;
      signingReminderDays?: number[];
      expirationReminderDays?: number[];
      maxDailyPerSigner?: number;
      defaultSendHour?: number;
    },
    actorEmail?: string
  ) {
    if (userRole !== 'OWNER' && userRole !== 'ADMIN') {
      throw new ForbiddenError('Only organization owners or admins can update reminder defaults.');
    }

    const existing = await this.getOrgReminderDefaults(organizationId);
    const nextSigningDays = input.signingReminderDays
      ? Array.from(new Set(input.signingReminderDays.filter((n) => Number.isInteger(n) && n >= 1 && n <= 90))).sort((a, b) => a - b)
      : existing.signingReminderDays;
    const nextExpDays = input.expirationReminderDays
      ? Array.from(new Set(input.expirationReminderDays.filter((n) => Number.isInteger(n) && n >= 1 && n <= 90))).sort((a, b) => b - a)
      : existing.expirationReminderDays;

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.organizationReminderDefault.upsert({
        where: { organizationId },
        update: {
          enabled: input.enabled ?? existing.enabled,
          signingReminderDays: nextSigningDays as Prisma.InputJsonValue,
          expirationReminderDays: nextExpDays as Prisma.InputJsonValue,
          maxDailyPerSigner: input.maxDailyPerSigner ?? existing.maxDailyPerSigner,
          defaultSendHour: input.defaultSendHour ?? existing.defaultSendHour,
          updatedByUserId: userId,
        },
        create: {
          organizationId,
          enabled: input.enabled ?? existing.enabled,
          signingReminderDays: nextSigningDays as Prisma.InputJsonValue,
          expirationReminderDays: nextExpDays as Prisma.InputJsonValue,
          maxDailyPerSigner: input.maxDailyPerSigner ?? existing.maxDailyPerSigner,
          defaultSendHour: input.defaultSendHour ?? existing.defaultSendHour,
          updatedByUserId: userId,
        },
      });

      await tx.activityLog.create({
        data: {
          organizationId,
          userId,
          action: 'ORG_REMINDER_DEFAULTS_UPDATED',
          entityType: 'ORGANIZATION',
          entityId: organizationId,
          metadata: {
            actorEmail: actorEmail || null,
            enabled: saved.enabled,
            signingReminderDays: saved.signingReminderDays,
            expirationReminderDays: saved.expirationReminderDays,
            maxDailyPerSigner: saved.maxDailyPerSigner,
            defaultSendHour: saved.defaultSendHour,
          },
        },
      });

      return saved;
    });

    return {
      organizationId: updated.organizationId,
      enabled: updated.enabled,
      signingReminderDays: updated.signingReminderDays as number[],
      expirationReminderDays: updated.expirationReminderDays as number[],
      maxDailyPerSigner: updated.maxDailyPerSigner,
      defaultSendHour: updated.defaultSendHour,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  /**
   * Schedules automatic signing nudges and expiration alerts inside a transaction when an
   * agreement is sent or advances to a new sequential turn.
   */
  public async scheduleAutoRemindersInTx(
    agreementId: string,
    tx: Prisma.TransactionClient,
    options?: { includeExpiration?: boolean }
  ): Promise<number> {
    const now = this.clock.now();
    const agreement = await tx.agreement.findUnique({
      where: { id: agreementId },
      include: {
        organization: { select: { id: true, defaultTimezone: true } },
        creator: { select: { id: true, email: true, profile: { select: { displayName: true, firstName: true, lastName: true } } } },
        signatureRequests: {
          where: { status: { in: ['SENT', 'VIEWED', 'CONSENTED'] }, role: { in: ['SIGNER', 'APPROVER'] } },
          include: { party: true },
        },
      },
    });

    if (!agreement || !['SENT', 'AWAITING_SIGNATURES', 'PARTIALLY_SIGNED'].includes(agreement.status)) {
      return 0;
    }

    const defaultsRow = await tx.organizationReminderDefault.findUnique({
      where: { organizationId: agreement.organizationId },
    });
    const enabled = defaultsRow?.enabled ?? true;
    if (!enabled) return 0;

    const signingDays = Array.isArray(defaultsRow?.signingReminderDays)
      ? (defaultsRow!.signingReminderDays as number[])
      : [2, 5];
    const expDays = Array.isArray(defaultsRow?.expirationReminderDays)
      ? (defaultsRow!.expirationReminderDays as number[])
      : [7, 3, 1];
    const sendHour = defaultsRow?.defaultSendHour ?? 9;

    const creatorSetting = await tx.userNotificationSetting.findUnique({
      where: { uq_user_notif_settings_org_user: { organizationId: agreement.organizationId, userId: agreement.creatorId } },
      select: { timezone: true },
    });
    const tz = normalizeTimezone(creatorSetting?.timezone || agreement.organization.defaultTimezone);

    const rowsToCreate: Prisma.ReminderCreateManyInput[] = [];

    for (const sigReq of agreement.signatureRequests) {
      if (agreement.signingOrder === 'SEQUENTIAL' && sigReq.signingSequence !== agreement.currentSignerSequence) {
        continue;
      }

      for (const dayOffset of signingDays) {
        const scheduledFor = addCalendarDaysAtHourInTz(now, dayOffset, sendHour, tz);
        rowsToCreate.push({
          organizationId: agreement.organizationId,
          agreementId: agreement.id,
          agreementPartyId: sigReq.agreementPartyId,
          createdByUserId: agreement.creatorId,
          recipientType: 'SIGNER',
          recipientEmail: sigReq.party.email.toLowerCase(),
          recipientName: sigReq.party.name,
          reminderType: 'SIGNING_NUDGE',
          isAuto: true,
          autoKey: `SIGNING_NUDGE:${sigReq.agreementPartyId}:d${dayOffset}`,
          scheduledFor,
          status: 'PENDING',
        });
      }
    }

    if (options?.includeExpiration !== false && agreement.expirationDate && agreement.creator?.email) {
      const creatorName =
        agreement.creator.profile?.displayName ||
        `${agreement.creator.profile?.firstName || ''} ${agreement.creator.profile?.lastName || ''}`.trim() ||
        agreement.creator.email;

      for (const daysBefore of expDays) {
        const scheduledFor = addCalendarDaysAtHourInTz(agreement.expirationDate, -daysBefore, sendHour, tz);
        if (scheduledFor.getTime() > now.getTime()) {
          rowsToCreate.push({
            organizationId: agreement.organizationId,
            agreementId: agreement.id,
            agreementPartyId: null,
            createdByUserId: agreement.creatorId,
            recipientType: 'CREATOR',
            recipientEmail: agreement.creator.email.toLowerCase(),
            recipientName: creatorName,
            reminderType: 'EXPIRING_SOON',
            isAuto: true,
            autoKey: `EXPIRING_SOON:creator:d${daysBefore}`,
            scheduledFor,
            status: 'PENDING',
          });
        }
      }
    }

    if (rowsToCreate.length === 0) return 0;

    const inserted = await tx.reminder.createMany({
      data: rowsToCreate,
      skipDuplicates: true,
    });
    return inserted.count;
  }

  public async cancelPendingForAgreementInTx(agreementId: string, tx: Prisma.TransactionClient): Promise<number> {
    const res = await tx.reminder.updateMany({
      where: { agreementId, status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'CANCELLED', cancelledAt: this.clock.now(), lockedAt: null },
    });
    return res.count;
  }

  public async cancelPendingForPartyInTx(agreementPartyId: string, tx: Prisma.TransactionClient): Promise<number> {
    const res = await tx.reminder.updateMany({
      where: { agreementPartyId, status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'CANCELLED', cancelledAt: this.clock.now(), lockedAt: null },
    });
    return res.count;
  }

  public async createManualReminder(
    organizationId: string,
    userId: string,
    userRole: string,
    actorName: string,
    actorEmail: string,
    agreementId: string,
    input: {
      agreementPartyId?: string;
      recipientType?: 'SIGNER' | 'CREATOR';
      scheduledFor: string | Date;
      message?: string;
    },
    ipAddress?: string,
    userAgent?: string
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers cannot schedule agreement reminders.');
    }

    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      include: {
        parties: true,
        creator: { include: { profile: true } },
      },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    if (userRole === 'MEMBER' && agreement.creatorId !== userId) {
      throw new ForbiddenError('Members can only schedule reminders for their own agreements.');
    }

    if (['COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(agreement.status)) {
      throw new BadRequestError(`Cannot schedule reminders for agreement in status ${agreement.status}.`);
    }

    const scheduledDate = new Date(input.scheduledFor);
    if (Number.isNaN(scheduledDate.getTime())) {
      throw new BadRequestError('Invalid scheduledFor timestamp.');
    }

    const recipientType = input.recipientType || (input.agreementPartyId ? 'SIGNER' : 'CREATOR');
    let recipientEmail = '';
    let recipientName = '';
    let resolvedPartyId: string | null = null;

    if (recipientType === 'SIGNER') {
      if (!input.agreementPartyId) {
        throw new BadRequestError('agreementPartyId is required for SIGNER reminders.');
      }
      const party = agreement.parties.find((p) => p.id === input.agreementPartyId);
      if (!party) {
        throw new NotFoundError('Agreement party not found.');
      }
      if (['SIGNED', 'DECLINED', 'REVOKED'].includes(party.status)) {
        throw new BadRequestError(`Cannot schedule reminder for party in status ${party.status}.`);
      }
      recipientEmail = party.email.toLowerCase();
      recipientName = party.name;
      resolvedPartyId = party.id;
    } else {
      recipientEmail = (agreement.creator?.email || actorEmail).toLowerCase();
      recipientName =
        agreement.creator?.profile?.displayName ||
        `${agreement.creator?.profile?.firstName || ''} ${agreement.creator?.profile?.lastName || ''}`.trim() ||
        actorName;
    }

    const created = await prisma.$transaction(async (tx) => {
      const reminder = await tx.reminder.create({
        data: {
          organizationId,
          agreementId,
          agreementPartyId: resolvedPartyId,
          createdByUserId: userId,
          recipientType,
          recipientEmail,
          recipientName,
          reminderType: 'MANUAL',
          isAuto: false,
          scheduledFor: scheduledDate,
          status: 'PENDING',
          message: input.message?.trim() ? input.message.trim().slice(0, 500) : null,
        },
      });

      await auditService.createEvent(
        {
          agreementId,
          eventType: 'REMINDER_SCHEDULED',
          actorType: 'USER',
          actorId: userId,
          actorName,
          actorEmail,
          ipAddress,
          userAgent,
          payload: {
            reminderId: reminder.id,
            recipientType,
            recipientEmail,
            scheduledFor: scheduledDate.toISOString(),
          },
        },
        tx
      );

      return reminder;
    });

    return created;
  }

  public async cancelReminder(
    organizationId: string,
    userId: string,
    userRole: string,
    actorName: string,
    actorEmail: string,
    reminderId: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers cannot cancel reminders.');
    }

    const reminder = await prisma.reminder.findUnique({
      where: { id: reminderId },
      include: { agreement: { select: { id: true, creatorId: true, organizationId: true } } },
    });

    if (!reminder || reminder.organizationId !== organizationId) {
      throw new NotFoundError('Reminder not found.');
    }

    if (userRole === 'MEMBER' && reminder.agreement.creatorId !== userId && reminder.createdByUserId !== userId) {
      throw new ForbiddenError('Members can only cancel reminders on their own agreements.');
    }

    if (reminder.status === 'SENT' || reminder.status === 'CANCELLED') {
      throw new BadRequestError(`Reminder is already ${reminder.status} and cannot be cancelled.`);
    }

    const now = this.clock.now();
    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.reminder.update({
        where: { id: reminder.id },
        data: { status: 'CANCELLED', cancelledAt: now, lockedAt: null },
      });

      await auditService.createEvent(
        {
          agreementId: reminder.agreementId,
          eventType: 'REMINDER_CANCELLED',
          actorType: 'USER',
          actorId: userId,
          actorName,
          actorEmail,
          ipAddress,
          userAgent,
          payload: { reminderId: reminder.id },
        },
        tx
      );

      return saved;
    });

    return updated;
  }

  public async listAgreementReminders(organizationId: string, agreementId: string) {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: { id: true, organizationId: true, deletedAt: true },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    return prisma.reminder.findMany({
      where: { organizationId, agreementId },
      orderBy: [{ scheduledFor: 'asc' }, { createdAt: 'desc' }],
    });
  }

  public async listOrgReminders(
    organizationId: string,
    params: {
      from?: string;
      to?: string;
      status?: string;
      limit?: number;
    }
  ) {
    const where: Prisma.ReminderWhereInput = {
      organizationId,
      agreement: { deletedAt: null },
      ...(params.status ? { status: params.status } : {}),
    };

    if (params.from || params.to) {
      where.scheduledFor = {};
      if (params.from) {
        const f = new Date(params.from);
        if (!Number.isNaN(f.getTime())) where.scheduledFor.gte = f;
      }
      if (params.to) {
        const t = new Date(params.to);
        if (!Number.isNaN(t.getTime())) where.scheduledFor.lte = t;
      }
    }

    return prisma.reminder.findMany({
      where,
      include: {
        agreement: { select: { id: true, title: true, referenceNumber: true, status: true, expirationDate: true } },
      },
      orderBy: { scheduledFor: 'asc' },
      take: Math.min(Math.max(params.limit || 100, 1), 250),
    });
  }

  /**
   * Claims a batch of due PENDING reminders under PostgreSQL `FOR UPDATE SKIP LOCKED`,
   * recovers stale `PROCESSING` locks older than 5m, validates live state/caps/cooldown,
   * rotates tokens cleanly, sends emails/notifications idempotently, and handles exponential retries.
   */
  public async processDueReminders(
    batchSize = 25,
    options?: { agreementId?: string }
  ): Promise<{
    claimed: number;
    sent: number;
    deferred: number;
    cancelled: number;
    failed: number;
  }> {
    const now = this.clock.now();
    const staleThreshold = new Date(now.getTime() - STALE_LOCK_MS);

    // 1. Recover crashed workers leaving PROCESSING locks > 5 mins old
    await prisma.reminder.updateMany({
      where: {
        status: 'PROCESSING',
        lockedAt: { lt: staleThreshold },
        ...(options?.agreementId ? { agreementId: options.agreementId } : {}),
      },
      data: {
        status: 'PENDING',
        lockedAt: null,
      },
    });

    // 2. Claim up to `batchSize` due reminders atomically with FOR UPDATE SKIP LOCKED
    const claimedIds = await prisma.$transaction(async (tx) => {
      const agreementFilter = options?.agreementId
        ? Prisma.sql`AND agreement_id = ${options.agreementId}::uuid`
        : Prisma.empty;
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM reminders
        WHERE status = 'PENDING'
          AND scheduled_for <= ${now}
          AND (next_retry_at IS NULL OR next_retry_at <= ${now})
          ${agreementFilter}
        ORDER BY scheduled_for ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      `;

      const ids = rows.map((r) => r.id);
      if (ids.length === 0) return [];

      await tx.reminder.updateMany({
        where: { id: { in: ids } },
        data: { status: 'PROCESSING', lockedAt: now },
      });

      return ids;
    });

    const stats = { claimed: claimedIds.length, sent: 0, deferred: 0, cancelled: 0, failed: 0 };

    for (const id of claimedIds) {
      try {
        const outcome = await this.executeSingleReminder(id);
        stats[outcome]++;
      } catch (err) {
        logger.error({ err, reminderId: id }, 'Unhandled reminder processing error');
        stats.failed++;
      }
    }

    return stats;
  }

  private async executeSingleReminder(reminderId: string): Promise<'sent' | 'deferred' | 'cancelled' | 'failed'> {
    const now = this.clock.now();
    const reminder = await prisma.reminder.findUnique({
      where: { id: reminderId },
      include: {
        agreement: { include: { organization: true } },
        party: true,
      },
    });

    if (!reminder || reminder.status !== 'PROCESSING') {
      return 'cancelled';
    }

    const ag = reminder.agreement;
    if (!ag || ag.deletedAt !== null || ['COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(ag.status)) {
      await prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: 'CANCELLED', cancelledAt: now, lockedAt: null },
      });
      return 'cancelled';
    }

    const orgDefaults = await this.getOrgReminderDefaults(reminder.organizationId);
    const tz = normalizeTimezone(ag.organization?.defaultTimezone);

    // Handle CREATOR expiring-soon reminders
    if (reminder.recipientType === 'CREATOR') {
      const targetUserId = reminder.createdByUserId || ag.creatorId;
      try {
        await notificationService.emit({
          kind: 'INTERNAL',
          organizationId: reminder.organizationId,
          userId: targetUserId,
          agreementId: ag.id,
          eventType: 'AGREEMENT_EXPIRING_SOON',
          title: `Expiring soon: ${ag.title}`,
          body: ag.expirationDate
            ? `${ag.title} (${ag.referenceNumber}) expires on ${ag.expirationDate.toISOString().slice(0, 10)}.`
            : `${ag.title} (${ag.referenceNumber}) has an upcoming deadline.`,
          linkPath: `/app/agreements/${ag.id}`,
          dedupeKey: `exp-reminder:${reminder.id}`,
          emailSubject: `Expiring soon: ${ag.title}`,
          emailActionLabel: 'Review Agreement',
        });

        await prisma.reminder.update({
          where: { id: reminder.id },
          data: { status: 'SENT', sentAt: now, lockedAt: null, lastError: null },
        });
        return 'sent';
      } catch (err) {
        return this.recordAttemptFailure(reminder.id, reminder.attemptCount, err);
      }
    }

    // Handle SIGNER / external participant signing nudges
    if (!reminder.agreementPartyId) {
      await prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: 'CANCELLED', cancelledAt: now, lockedAt: null },
      });
      return 'cancelled';
    }

    const sigReq = await prisma.signatureRequest.findFirst({
      where: { agreementId: ag.id, agreementPartyId: reminder.agreementPartyId },
      include: { party: true },
    });

    if (!sigReq || !['SENT', 'VIEWED', 'CONSENTED'].includes(sigReq.status)) {
      // Cancel if party already SIGNED/DECLINED/REVOKED/EXPIRED, or defer if still PENDING sequential turn
      if (sigReq && sigReq.status === 'PENDING' && ag.signingOrder === 'SEQUENTIAL') {
        await prisma.reminder.update({
          where: { id: reminder.id },
          data: { status: 'CANCELLED', cancelledAt: now, lockedAt: null },
        });
      } else {
        await prisma.reminder.update({
          where: { id: reminder.id },
          data: { status: 'CANCELLED', cancelledAt: now, lockedAt: null },
        });
      }
      return 'cancelled';
    }

    if (ag.signingOrder === 'SEQUENTIAL' && sigReq.signingSequence > ag.currentSignerSequence) {
      await prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: 'CANCELLED', cancelledAt: now, lockedAt: null },
      });
      return 'cancelled';
    }

    // Check 10-minute resend cooldown
    if (sigReq.lastResentAt) {
      const elapsed = now.getTime() - sigReq.lastResentAt.getTime();
      if (elapsed < COOLDOWN_MS) {
        const nextAllowed = new Date(sigReq.lastResentAt.getTime() + COOLDOWN_MS + 1000);
        await prisma.reminder.update({
          where: { id: reminder.id },
          data: { status: 'PENDING', scheduledFor: nextAllowed, lockedAt: null },
        });
        return 'deferred';
      }
    }

    // Check per-signer daily cap (today in org timezone)
    const localParts = getLocalTimeParts(now, tz);
    const localDayStart = zonedDateTimeToUtc(localParts.year, localParts.month, localParts.day, 0, 0, tz);
    const sentTodayCount = await prisma.reminder.count({
      where: {
        organizationId: reminder.organizationId,
        recipientEmail: reminder.recipientEmail.toLowerCase(),
        status: 'SENT',
        sentAt: { gte: localDayStart, lte: now },
      },
    });

    if (sentTodayCount >= orgDefaults.maxDailyPerSigner) {
      const tomorrowSend = addCalendarDaysAtHourInTz(now, 1, orgDefaults.defaultSendHour, tz);
      await prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: 'PENDING', scheduledFor: tomorrowSend, lockedAt: null },
      });
      return 'deferred';
    }

    // Rotate signing invitation token + update lastResentAt + send email delivery
    try {
      const nextAttempt = reminder.attemptCount + 1;
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

      const clientUrl = env.CLIENT_URL || 'http://localhost:5173';
      const signingUrl = `${clientUrl}/sign#${rawToken}`;
      const safeTitle = escapeHtml(ag.title);
      const safePartyName = escapeHtml(sigReq.party.name);
      const customNoteHtml = reminder.message
        ? `<blockquote style="border-left:4px solid #3b82f6;padding-left:12px;margin:16px 0;color:#4b5563;">${escapeHtml(reminder.message)}</blockquote>`
        : '';

      const subject = `Reminder: Your signature is requested on ${ag.title}`;
      const html = emailService.getBaseHtmlTemplate(
        escapeHtml(subject),
        `
          <h2 style="margin-top:0;color:#111827;">Signature Reminder: ${safeTitle}</h2>
          <p>Hello ${safePartyName},</p>
          <p>This is a reminder that your action is requested on <strong>${safeTitle}</strong> (${escapeHtml(ag.referenceNumber)}).</p>
          ${customNoteHtml}
          <p style="margin:24px 0;">
            <a href="${signingUrl}" style="background-color:#2563eb;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:bold;display:inline-block;">Review &amp; Sign Document</a>
          </p>
          <p style="font-size:12px;color:#6b7280;">A fresh link was generated for security; any older link has been replaced.</p>
        `
      );
      const text = `Hello ${sigReq.party.name},\n\nReminder: Your action is requested on "${ag.title}" (${ag.referenceNumber}).\n${reminder.message ? `\nNote: ${reminder.message}\n` : ''}\nOpen your link:\n${signingUrl}`;

      const deliveryKey = `reminder-email:${reminder.id}:attempt:${nextAttempt}`;

      // Record delivery row idempotently and dispatch email cleanly
      const delRow = await prisma.notificationDelivery.upsert({
        where: {
          uq_delivery_channel_key: { channel: 'EMAIL', deliveryKey },
        },
        update: {},
        create: {
          organizationId: reminder.organizationId,
          reminderId: reminder.id,
          userId: null,
          channel: 'EMAIL',
          eventType: 'REMINDER_SENT',
          recipientEmail: sigReq.party.email.toLowerCase(),
          subject,
          payload: { agreementId: ag.id },
          status: 'PENDING',
          sendAfter: now,
          deliveryKey,
          attemptCount: 1,
        },
      });

      let duplicateSuppressed = delRow.status === 'DUPLICATE_SUPPRESSED';
      if (delRow.status !== 'SENT' && delRow.status !== 'DUPLICATE_SUPPRESSED') {
        try {
          await emailService.sendEmail({
            to: sigReq.party.email,
            subject,
            html,
            text,
            deliveryId: delRow.id,
          });
        } catch (sendErr) {
          if (
            sendErr instanceof EmailProviderError &&
            sendErr.code === 'EMAIL_DUPLICATE_SUPPRESSED'
          ) {
            duplicateSuppressed = true;
            logger.warn(
              { reminderId: reminder.id, deliveryId: delRow.id, code: sendErr.code },
              'Reminder email duplicate retry suppressed by provider idempotencyKey',
            );
          } else {
            throw sendErr;
          }
        }
      }

      const remOutbox = await prisma.$transaction(async (tx) => {
        if (!duplicateSuppressed) {
          await tx.signatureRequest.update({
            where: { id: sigReq.id },
            data: { invitationTokenHash: tokenHash, lastResentAt: now },
          });
        }

        await tx.notificationDelivery.update({
          where: { id: delRow.id },
          data: duplicateSuppressed
            ? {
                status: 'DUPLICATE_SUPPRESSED',
                lastError:
                  'Duplicate retry suppressed by provider idempotencyKey (prior request accepted within 30m window)',
              }
            : { status: 'SENT', sentAt: now, lastError: null },
        });

        await tx.reminder.update({
          where: { id: reminder.id },
          data: {
            status: 'SENT',
            sentAt: now,
            attemptCount: nextAttempt,
            lockedAt: null,
            lastError: duplicateSuppressed
              ? 'Duplicate retry suppressed by provider idempotencyKey'
              : null,
          },
        });

        await auditService.createEvent(
          {
            agreementId: ag.id,
            eventType: 'REMINDER_SENT',
            actorType: 'SYSTEM',
            actorId: null,
            actorName: 'Reminder Scheduler',
            actorEmail: 'system@agree2met.internal',
            payload: {
              reminderId: reminder.id,
              partyId: sigReq.agreementPartyId,
              recipientEmail: sigReq.party.email,
              isAuto: reminder.isAuto,
            },
          },
          tx
        );

        return notificationService.recordInTx(
          {
            kind: 'INTERNAL',
            organizationId: reminder.organizationId,
            userId: ag.creatorId,
            agreementId: ag.id,
            eventType: 'REMINDER_SENT',
            title: `Reminder sent to ${sigReq.party.name}`,
            body: `A reminder was delivered to ${sigReq.party.name} for ${ag.title}.`,
            linkPath: `/app/agreements/${ag.id}`,
            dedupeKey: `rem-sent:${reminder.id}`,
          },
          tx
        );
      });

      await notificationService.dispatchOutboxItems(remOutbox);

      return 'sent';
    } catch (err) {
      return this.recordAttemptFailure(reminder.id, reminder.attemptCount, err);
    }
  }

  private async recordAttemptFailure(reminderId: string, prevAttempts: number, err: unknown): Promise<'failed' | 'deferred'> {
    const now = this.clock.now();
    const nextAttempt = prevAttempts + 1;
    const sanitizedError = sanitizeErrorMessage(err);

    if (nextAttempt >= MAX_RETRY_ATTEMPTS) {
      await prisma.reminder.update({
        where: { id: reminderId },
        data: {
          status: 'FAILED',
          attemptCount: nextAttempt,
          lockedAt: null,
          lastError: sanitizedError,
        },
      });
      return 'failed';
    }

    const backoffMs = 60_000 * Math.pow(2, nextAttempt); // 2m after 1st fail, 4m after 2nd fail
    await prisma.reminder.update({
      where: { id: reminderId },
      data: {
        status: 'PENDING',
        attemptCount: nextAttempt,
        lockedAt: null,
        nextRetryAt: new Date(now.getTime() + backoffMs),
        lastError: sanitizedError,
      },
    });
    return 'deferred';
  }
}

export const reminderService = new ReminderService();
