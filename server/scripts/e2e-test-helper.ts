/**
 * Guarded CLI test helper for Section 11F E2E workflows.
 * Strictly guarded by assertIsolatedTestEnvironment() so it ONLY ever touches
 * agree2met_test, Redis test DB /1, and agree2met-test bucket.
 */
import 'dotenv/config';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { assertIsolatedTestEnvironment } from '../test-support/test-guard.js';
import { setServiceClock, resetServiceClock } from '../test-support/test-overrides.js';

const require = createRequire(path.join(process.cwd(), 'package.json'));

// Fail closed before loading DB/Redis services if not targeting isolated test stack
assertIsolatedTestEnvironment('e2e-test-helper', process.env);

const [, , cmd, ...args] = process.argv;

async function main() {
  const { prisma } = await import('../src/config/db.js');
  const { redis } = await import('../src/config/redis.js');
  const { env } = await import('../src/config/env.js');
  const { collaborationService } = await import('../src/services/collaboration.service.js');
  const { reminderService } = await import('../src/services/reminder.service.js');
  const { notificationService } = await import('../src/services/notification.service.js');
  try {
    switch (cmd) {
    case 'get-acme-ids': {
      const acme = await prisma.organization.findFirst({ where: { slug: 'acme-corp' } });
      const globex = await prisma.organization.findFirst({ where: { slug: 'globex-corp' } });
      const alex = await prisma.user.findUnique({ where: { email: 'alex@agree2met.com' } });
      console.log(JSON.stringify({ acmeOrgId: acme?.id, globexOrgId: globex?.id, alexUserId: alex?.id }));
      break;
    }

    case 'expire-agreement': {
      const [agreementId, simulatedIso] = args;
      const simulatedNow = simulatedIso ? new Date(simulatedIso) : new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
      if (Number.isNaN(simulatedNow.getTime())) {
        throw new Error(`Invalid simulated timestamp: ${simulatedIso}`);
      }
      const past = new Date(Math.min(Date.now(), simulatedNow.getTime()) - 2 * 60 * 60 * 1000);
      await prisma.agreement.update({
        where: { id: agreementId },
        data: { expirationDate: past },
      });
      await prisma.signatureRequest.updateMany({
        where: { agreementId, status: { in: ['PENDING', 'SENT', 'VIEWED', 'CONSENTED'] } },
        data: { tokenExpiresAt: past },
      });
      const fixedClock = { now: () => new Date(simulatedNow.getTime()) };
      setServiceClock(collaborationService, fixedClock);
      setServiceClock(notificationService, fixedClock);
      try {
        const sweep = await collaborationService.sweepExpiredInvitations();
        console.log(JSON.stringify({ ok: true, agreementId, simulatedNow: simulatedNow.toISOString(), ...sweep }));
      } finally {
        resetServiceClock(collaborationService);
        resetServiceClock(notificationService);
      }
      break;
    }

    case 'inspect-signing-state': {
      const [agreementId] = args;
      const [agreement, signatureRequests, auditEvents] = await Promise.all([
        prisma.agreement.findUnique({
          where: { id: agreementId },
          select: { id: true, title: true, status: true, expirationDate: true, rowVersion: true },
        }),
        prisma.signatureRequest.findMany({
          where: { agreementId },
          select: {
            id: true,
            role: true,
            signingSequence: true,
            status: true,
            tokenExpiresAt: true,
            accessCodeAttempts: true,
            sentAt: true,
            firstViewedAt: true,
            consentedAt: true,
            signedAt: true,
            declinedAt: true,
            declineReason: true,
            lastResentAt: true,
            updatedAt: true,
            party: {
              select: { id: true, name: true, email: true, role: true, signingSequence: true, status: true },
            },
          },
          orderBy: [{ signingSequence: 'asc' }, { createdAt: 'asc' }],
        }),
        prisma.auditEvent.findMany({
          where: { agreementId },
          select: {
            id: true,
            seq: true,
            eventType: true,
            actorType: true,
            actorEmail: true,
            createdAt: true,
            payload: true,
          },
          orderBy: { seq: 'desc' },
          take: 15,
        }),
      ]);
      console.log(JSON.stringify({ agreement, signatureRequests, auditEvents }));
      break;
    }

    case 'tamper-agreement': {
      const agreementId = args[0];
      const ver = await prisma.agreementVersion.findFirst({
        where: { agreementId },
        orderBy: { versionNumber: 'desc' },
      });
      if (!ver) throw new Error('No agreement version snapshot found to tamper');
      const existingContent = (ver.content as Record<string, any>) || {};
      await prisma.agreementVersion.update({
        where: { id: ver.id },
        data: {
          content: { ...existingContent, title: `${existingContent.title || 'Agreement'} [TAMPERED]` },
        },
      });
      const clause = await prisma.agreementClause.findFirst({
        where: { agreementId },
        orderBy: { displayOrder: 'asc' },
      });
      if (clause) {
        await prisma.agreementClause.update({
          where: { id: clause.id },
          data: { content: `${clause.content} [TAMPERED-TEST-CONTENT]` },
        });
      }
      console.log(JSON.stringify({ ok: true, versionId: ver.id, clauseId: clause?.id || null }));
      break;
    }

    case 'set-storage-quota': {
      const [orgId, bytesStr] = args;
      const quotaBytes = BigInt(bytesStr);
      await prisma.organizationStorageSetting.upsert({
        where: { organizationId: orgId },
        update: { storageQuotaBytes: quotaBytes },
        create: { organizationId: orgId, storageQuotaBytes: quotaBytes },
      });
      console.log(JSON.stringify({ ok: true, orgId, quotaBytes: quotaBytes.toString() }));
      break;
    }

    case 'trigger-due-reminder': {
      const [agreementId, emailOverride, simulatedIso] = args;
      const simulatedNow = simulatedIso ? new Date(simulatedIso) : new Date();
      if (Number.isNaN(simulatedNow.getTime())) {
        throw new Error(`Invalid simulated timestamp: ${simulatedIso}`);
      }
      const past = new Date(simulatedNow.getTime() - 60_000);
      const updated = await prisma.reminder.updateMany({
        where: { agreementId, status: 'PENDING', recipientType: 'SIGNER' },
        data: {
          scheduledFor: past,
          nextRetryAt: null,
          lockedAt: null,
          ...(emailOverride ? { recipientEmail: emailOverride.toLowerCase() } : {}),
        },
      });
      if (simulatedIso) {
        const fixedClock = { now: () => new Date(simulatedNow.getTime()) };
        setServiceClock(reminderService, fixedClock);
        setServiceClock(notificationService, fixedClock);
      }
      try {
        const result = await reminderService.processDueReminders(50, { agreementId });
        const deferred = await notificationService.sweepDueDeferredEmails({ includeRecentPending: true });
        const reminders = await prisma.reminder.findMany({
          where: { agreementId },
          select: {
            id: true,
            recipientType: true,
            recipientEmail: true,
            reminderType: true,
            status: true,
            scheduledFor: true,
            attemptCount: true,
            lastError: true,
            sentAt: true,
          },
          orderBy: { createdAt: 'desc' },
        });
        console.log(JSON.stringify({ ok: true, updated: updated.count, result, deferred, reminders }));
      } finally {
        if (simulatedIso) {
          resetServiceClock(reminderService);
          resetServiceClock(notificationService);
        }
      }
      break;
    }

    case 'inspect-mail-state': {
      const [agreementIdArg, recipientEmailArg] = args;
      const { cronSchedulerQueue, transactionalEmailQueue } = await import('../src/queues/index.js');
      const agreementId = agreementIdArg && agreementIdArg !== '-' ? agreementIdArg : undefined;
      const recipientEmail = recipientEmailArg && recipientEmailArg !== '-' ? recipientEmailArg.toLowerCase() : undefined;

      const [reminders, deliveries, cronRepeatables, cronCounts, emailCounts] = await Promise.all([
        prisma.reminder.findMany({
          where: {
            ...(agreementId ? { agreementId } : {}),
            ...(recipientEmail ? { recipientEmail } : {}),
          },
          select: {
            id: true,
            agreementId: true,
            recipientType: true,
            recipientEmail: true,
            reminderType: true,
            status: true,
            scheduledFor: true,
            attemptCount: true,
            lastError: true,
            sentAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        prisma.notificationDelivery.findMany({
          where: recipientEmail ? { recipientEmail } : {},
          select: {
            id: true,
            channel: true,
            eventType: true,
            recipientEmail: true,
            subject: true,
            status: true,
            sendAfter: true,
            attemptCount: true,
            lastError: true,
            sentAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        cronSchedulerQueue.getRepeatableJobs(),
        cronSchedulerQueue.getJobCounts('waiting', 'active', 'delayed', 'failed'),
        transactionalEmailQueue.getJobCounts('waiting', 'active', 'delayed', 'failed'),
      ]);

      console.log(
        JSON.stringify({
          reminders,
          deliveries,
          cronRepeatables: cronRepeatables.map((r) => ({ name: r.name, pattern: r.pattern, next: r.next })),
          cronCounts,
          emailCounts,
        }),
      );
      break;
    }

    case 'set-ai-quota': {
      const [orgId, countStr] = args;
      const count = Number(countStr);
      const dayKey = new Date().toISOString().slice(0, 10);
      if (count <= 0) {
        await prisma.aiUsageDaily.deleteMany({ where: { organizationId: orgId, day: dayKey } });
      } else {
        const alex = await prisma.user.findUnique({ where: { email: 'alex@agree2met.com' } });
        if (!alex) throw new Error('Seeded user alex@agree2met.com missing');
        await prisma.aiUsageDaily.upsert({
          where: {
            uq_ai_usage_daily_org_user_day: { organizationId: orgId, userId: alex.id, day: dayKey },
          },
          update: { requestCount: count },
          create: {
            organizationId: orgId,
            userId: alex.id,
            day: dayKey,
            requestCount: count,
            inputTokens: 0,
            outputTokens: 0,
          },
        });
      }
      console.log(JSON.stringify({ ok: true, orgId, dayKey, count, orgDailyLimit: env.AI_QUOTA_ORG_PER_DAY }));
      break;
    }

    case 'set-ai-enabled': {
      const [orgId, enabledStr] = args;
      const aiEnabled = enabledStr === 'true';
      await prisma.organizationAiSetting.upsert({
        where: { organizationId: orgId },
        update: { aiEnabled },
        create: { organizationId: orgId, aiEnabled, dataNoticeVersion: 'v1' },
      });
      console.log(JSON.stringify({ ok: true, orgId, aiEnabled }));
      break;
    }

    case 'reset-notification-prefs': {
      const [userId] = args;
      await prisma.notificationPreference.updateMany({
        where: { userId },
        data: { inAppEnabled: true, emailEnabled: true },
      });
      await prisma.userNotificationSetting.updateMany({
        where: { userId },
        data: { quietHoursEnabled: false },
      });
      console.log(JSON.stringify({ ok: true, userId }));
      break;
    }

    case 'get-org-metrics': {
      const [orgId] = args;
      const [row] = await prisma.$queryRaw<
        Array<{
          total: bigint;
          completed: bigint;
          running: bigint;
          pending_signatures: bigint;
          expired: bigint;
          rejected: bigint;
          cancelled: bigint;
          tm_total: bigint;
          tm_completed: bigint;
          tm_rejected: bigint;
          tm_cancelled: bigint;
          tm_expired: bigint;
        }>
      >`
        SELECT
          COUNT(*)::bigint AS total,
          COUNT(*) FILTER (WHERE status = 'COMPLETED')::bigint AS completed,
          COUNT(*) FILTER (WHERE status IN ('PENDING_REVIEW', 'SENT', 'AWAITING_SIGNATURES', 'PARTIALLY_SIGNED'))::bigint AS running,
          COUNT(*) FILTER (WHERE status = 'AWAITING_SIGNATURES')::bigint AS pending_signatures,
          COUNT(*) FILTER (WHERE status = 'EXPIRED')::bigint AS expired,
          COUNT(*) FILTER (WHERE status = 'REJECTED')::bigint AS rejected,
          COUNT(*) FILTER (WHERE status = 'CANCELLED')::bigint AS cancelled,
          COUNT(*) FILTER (WHERE created_at >= NOW() - interval '365 days')::bigint AS tm_total,
          COUNT(*) FILTER (WHERE status = 'COMPLETED' AND created_at >= NOW() - interval '365 days')::bigint AS tm_completed,
          COUNT(*) FILTER (WHERE status = 'REJECTED' AND created_at >= NOW() - interval '365 days')::bigint AS tm_rejected,
          COUNT(*) FILTER (WHERE status = 'CANCELLED' AND created_at >= NOW() - interval '365 days')::bigint AS tm_cancelled,
          COUNT(*) FILTER (WHERE status = 'EXPIRED' AND created_at >= NOW() - interval '365 days')::bigint AS tm_expired
        FROM agreements
        WHERE organization_id = ${orgId}::uuid
          AND deleted_at IS NULL
          AND is_archived = false
      `;
      const completed = Number(row.completed);
      const terminal = completed + Number(row.rejected) + Number(row.cancelled) + Number(row.expired);
      const completionRate = terminal > 0 ? Math.round((completed / terminal) * 1000) / 10 : 0;
      const tmCompleted = Number(row.tm_completed);
      const tmTerminal = tmCompleted + Number(row.tm_rejected) + Number(row.tm_cancelled) + Number(row.tm_expired);
      const tmRate = tmTerminal > 0 ? Math.round((tmCompleted / tmTerminal) * 1000) / 10 : 0;
      console.log(
        JSON.stringify({
          total: Number(row.total),
          completed,
          running: Number(row.running),
          pendingSignatures: Number(row.pending_signatures),
          expired: Number(row.expired),
          completionRate,
          thisMonth: {
            totalCreated: Number(row.tm_total),
            totalCompleted: tmCompleted,
            completionRate: tmRate,
          },
        }),
      );
      break;
    }

    case 'parse-pdf': {
      const [filePath] = args;
      const pdfParseMod = require('pdf-parse');
      const PDFParse = pdfParseMod.PDFParse || pdfParseMod.default?.PDFParse || pdfParseMod;
      const buf = fs.readFileSync(filePath);
      if (typeof PDFParse === 'function' && PDFParse.prototype?.getText) {
        const parser = new PDFParse({ data: buf });
        const parsed = await parser.getText();
        await parser.destroy?.().catch(() => {});
        console.log(JSON.stringify({ text: parsed.text || '', numpages: parsed.total || parsed.numpages || 1 }));
      } else {
        const parsed = await pdfParseMod(buf);
        console.log(JSON.stringify({ text: parsed.text || '', numpages: parsed.numpages || 1 }));
      }
      break;
    }

    case 'clear-lockout': {
      const [email] = args;
      await prisma.user.updateMany({
        where: { email: email.toLowerCase() },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
      if (redis.status === 'wait') await redis.connect().catch(() => {});
      const keys = await redis.keys(`*login*`);
      if (keys.length > 0) await redis.del(...keys);
      console.log(JSON.stringify({ ok: true }));
      break;
    }

    default:
      throw new Error(`Unknown helper command: ${cmd}`);
    }
  } finally {
    await prisma.$disconnect().catch(() => {});
    await redis.quit().catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
