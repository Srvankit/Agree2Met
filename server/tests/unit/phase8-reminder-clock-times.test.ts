import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ReminderService } from '../../src/services/reminder.service.js';
import { NotificationService } from '../../src/services/notification.service.js';
import { prisma } from '../../src/config/db.js';
import { emailService } from '../../src/services/email.service.js';
import { auditService } from '../../src/services/audit.service.js';
import { cronSchedulerQueue } from '../../src/queues/index.js';
import { registerCronSchedules, JOB_DUE_REMINDERS, JOB_SWEEP_NOTIFICATIONS } from '../../src/workers/cron.worker.js';

const SIMULATED_UTC_CASES = [
  '2026-12-11T00:30:00.000Z',
  '2026-12-11T03:00:15.000Z',
  '2026-12-11T09:00:45.000Z',
  '2026-12-11T14:00:59.000Z',
  '2026-12-11T22:00:30.000Z',
] as const;

describe('Sub-Phase 8C/11F.5 — Reminder & Notification Clock Determinism Across UTC Times', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(SIMULATED_UTC_CASES)(
    'dispatches due SIGNER reminder deterministically at simulated UTC time %s regardless of minute offset or creator quiet hours',
    async (isoTimestamp) => {
      const fixedNow = new Date(isoTimestamp);
      const service = new ReminderService({ now: () => new Date(fixedNow.getTime()) });

      const sendEmailSpy = vi.spyOn(emailService, 'sendEmail').mockResolvedValue({ messageId: 'msg-1' } as any);
      vi.spyOn(auditService, 'createEvent').mockResolvedValue({} as any);

      vi.spyOn(prisma.reminder, 'updateMany').mockResolvedValue({ count: 0 } as any);
      vi.spyOn(prisma.organizationReminderDefault, 'findUnique').mockResolvedValue({
        organizationId: 'org-1',
        enabled: true,
        signingReminderDays: [2, 5],
        expirationReminderDays: [7, 3, 1],
        maxDailyPerSigner: 2,
        defaultSendHour: 9,
      } as any);
      vi.spyOn(prisma.reminder, 'findUnique').mockResolvedValue({
        id: 'rem-1',
        organizationId: 'org-1',
        agreementId: 'ag-1',
        agreementPartyId: 'party-1',
        recipientType: 'SIGNER',
        recipientEmail: 'signer@example.com',
        recipientName: 'Signer',
        status: 'PROCESSING',
        attemptCount: 0,
        isAuto: false,
        message: 'Sign soon',
        agreement: {
          id: 'ag-1',
          organizationId: 'org-1',
          creatorId: 'user-1',
          title: 'Master Services Agreement',
          referenceNumber: 'ACM-2026-999',
          status: 'AWAITING_SIGNATURES',
          signingOrder: 'PARALLEL',
          currentSignerSequence: 1,
          deletedAt: null,
          organization: { id: 'org-1', defaultTimezone: 'America/New_York' },
        },
      } as any);
      vi.spyOn(prisma.signatureRequest, 'findFirst').mockResolvedValue({
        id: 'sigreq-1',
        agreementId: 'ag-1',
        agreementPartyId: 'party-1',
        status: 'SENT',
        lastResentAt: null,
        party: { id: 'party-1', name: 'Signer', email: 'signer@example.com' },
      } as any);
      vi.spyOn(prisma.reminder, 'count').mockResolvedValue(0);
      vi.spyOn(prisma.notificationDelivery, 'upsert').mockResolvedValue({
        id: 'del-1',
        status: 'PENDING',
      } as any);

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        const tx = {
          $queryRaw: vi.fn().mockResolvedValue([{ id: 'rem-1' }]),
          reminder: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            update: vi.fn().mockResolvedValue({}),
          },
          signatureRequest: { update: vi.fn().mockResolvedValue({}) },
          user: { findUnique: vi.fn().mockResolvedValue({ id: 'user-1', email: 'alex@agree2met.com' }) },
          notificationPreference: { findUnique: vi.fn().mockResolvedValue(null) },
          userNotificationSetting: {
            findUnique: vi.fn().mockResolvedValue({
              timezone: 'UTC',
              digestMode: 'DAILY_DIGEST',
              digestHour: 8,
              quietHoursEnabled: true,
              quietHoursStart: '22:00',
              quietHoursEnd: '07:00',
            }),
          },
          notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
          notificationDelivery: { createMany: vi.fn().mockResolvedValue({ count: 1 }), update: vi.fn().mockResolvedValue({}) },
        };
        return cb(tx);
      });

      const stats = await service.processDueReminders(50, { agreementId: '00000000-0000-4000-8000-000000000001' });
      expect(stats).toEqual({ claimed: 1, sent: 1, deferred: 0, cancelled: 0, failed: 0 });
      expect(sendEmailSpy).toHaveBeenCalledTimes(1);
      expect(sendEmailSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'signer@example.com',
          subject: 'Reminder: Your signature is requested on Master Services Agreement',
        }),
      );
    },
  );

  it.each(SIMULATED_UTC_CASES)(
    'records EXTERNAL_EMAIL immediately at simulated UTC time %s without quiet-hours or digest deferral',
    async (isoTimestamp) => {
      const fixedNow = new Date(isoTimestamp);
      const notifSvc = new NotificationService({ now: () => new Date(fixedNow.getTime()) });
      const createMany = vi.fn().mockResolvedValue({ count: 1 });
      const tx = {
        notificationDelivery: { createMany },
      } as any;

      const outbox = await notifSvc.recordInTx(
        {
          kind: 'EXTERNAL_EMAIL',
          organizationId: 'org-1',
          agreementId: 'ag-1',
          eventType: 'REMINDER_SENT',
          recipientEmail: 'signer@example.com',
          recipientName: 'Signer',
          subject: 'Reminder',
          html: '<p>Hi</p>',
          text: 'Hi',
          deliveryKey: `ext-${isoTimestamp}`,
        },
        tx,
      );

      expect(outbox).toHaveLength(1);
      expect(outbox[0]?.deferredToDigest).toBe(false);
      expect(outbox[0]?.sendAfter.toISOString()).toBe(fixedNow.toISOString());
      expect(createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({
              status: 'PENDING',
              sendAfter: fixedNow,
            }),
          ],
        }),
      );
    },
  );

  it('registers all repeatable cron schedules including minute reminder & notification sweeps idempotently', async () => {
    const upsertSpy = vi.spyOn(cronSchedulerQueue, 'upsertJobScheduler').mockResolvedValue({} as any);

    await registerCronSchedules();

    const registered = upsertSpy.mock.calls.map(([schedulerId, repeatOpts, jobTemplate]) => ({
      name: (jobTemplate as any)?.name,
      pattern: (repeatOpts as any)?.pattern,
      schedulerId,
    }));

    expect(registered).toEqual(
      expect.arrayContaining([
        { name: JOB_DUE_REMINDERS, pattern: '* * * * *', schedulerId: 'minute-due-reminders' },
        { name: JOB_SWEEP_NOTIFICATIONS, pattern: '* * * * *', schedulerId: 'minute-notification-sweep' },
      ]),
    );
    expect(registered).toHaveLength(7);
  });

  it('runs global processDueReminders() without agreementId filtering using default batchSize 25', async () => {
    const fixedNow = new Date('2026-12-24T12:00:00.000Z');
    const service = new ReminderService({ now: () => new Date(fixedNow.getTime()) });
    const updateManySpy = vi.spyOn(prisma.reminder, 'updateMany').mockResolvedValue({ count: 0 } as any);
    const queryRawSpy = vi.fn().mockResolvedValue([]);

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) =>
      cb({
        $queryRaw: queryRawSpy,
        reminder: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      }),
    );

    const stats = await service.processDueReminders();
    expect(stats).toEqual({ claimed: 0, sent: 0, deferred: 0, cancelled: 0, failed: 0 });

    // Stale-lock recovery must NOT filter by agreementId in global mode
    expect(updateManySpy).toHaveBeenCalledTimes(1);
    const recoveryWhere = updateManySpy.mock.calls[0]?.[0]?.where;
    expect(recoveryWhere).toEqual({
      status: 'PROCESSING',
      lockedAt: { lt: new Date(fixedNow.getTime() - 5 * 60 * 1000) },
    });
    expect(recoveryWhere).not.toHaveProperty('agreementId');

    // Claim SQL must omit agreement_id filter and pass default batchSize 25
    expect(queryRawSpy).toHaveBeenCalledTimes(1);
    const callArgs = queryRawSpy.mock.calls[0] ?? [];
    const sqlStrings = Array.isArray(callArgs[0]) ? callArgs[0].join(' ') : '';
    expect(sqlStrings).not.toContain('agreement_id =');
    const sqlValues = callArgs.slice(1);
    expect(sqlValues).toContain(25);
  });
});
