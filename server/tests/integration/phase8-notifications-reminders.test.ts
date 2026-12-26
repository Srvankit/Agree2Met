import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { notificationService, systemClock } from '../../src/services/notification.service.js';
import { reminderService } from '../../src/services/reminder.service.js';
import { collaborationService } from '../../src/services/collaboration.service.js';
import { signingService } from '../../src/services/signing.service.js';
import { emailService, EmailOptions } from '../../src/services/email.service.js';
import { registerCronSchedules } from '../../src/workers/cron.worker.js';
import { cronSchedulerQueue, getBullmqPrefixOption, TRANSACTIONAL_EMAIL_QUEUE } from '../../src/queues/index.js';
import { pollUntil } from '../helpers/poll.js';
import { setServiceClock, resetServiceClock } from '../../test-support/test-overrides.js';

describe('Sub-Phase 8B/8C/8D — Notifications, Reminders, Workers & REST APIs Integration Suite', () => {
  let acmeCookies: { header: string; csrfToken: string };
  let globexCookies: { header: string; csrfToken: string };
  let secondMemberCookies: { header: string; csrfToken: string };
  let viewerCookies: { header: string; csrfToken: string };

  let acmeOrgId: string;
  let acmeOwnerId: string;
  let secondMemberId: string;
  let viewerUserId: string;
  let defaultCategoryId: string;
  const createdAgreementIds: string[] = [];

  function extractCookies(res: request.Response) {
    const rawHeader = res.headers['set-cookie'];
    const rawCookies: string[] = Array.isArray(rawHeader) ? rawHeader : rawHeader ? [rawHeader] : [];
    const cookieMap: Record<string, string> = {};
    const cookieHeaderParts: string[] = [];
    rawCookies.forEach((cookieStr) => {
      const parts = cookieStr.split(';')[0].split('=');
      const name = parts[0].trim();
      const value = parts.slice(1).join('=');
      cookieMap[name] = value;
      cookieHeaderParts.push(`${name}=${value}`);
    });
    return { header: cookieHeaderParts.join('; '), csrfToken: cookieMap['csrf_token'] };
  }

  async function loginAs(email: string, password = 'Demo@1234') {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email, password });
    expect(res.status).toBe(200);
    return extractCookies(res);
  }

  async function createAgreement(
    cookies: { header: string; csrfToken: string },
    opts: {
      title: string;
      expirationDate?: string;
      signingOrder?: 'PARALLEL' | 'SEQUENTIAL';
      parties: Array<{ name: string; email: string; role: 'SIGNER' | 'REVIEWER'; signingSequence?: number }>;
    }
  ) {
    const res = await request(app)
      .post('/api/v1/agreements')
      .set('Cookie', cookies.header)
      .set('X-CSRF-Token', cookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: opts.title,
        description: 'Phase 8 integration agreement',
        categoryId: defaultCategoryId,
        signingOrder: opts.signingOrder || 'PARALLEL',
        expirationDate: opts.expirationDate,
        parties: opts.parties.map((p, idx) => ({
          companyName: 'Test Counterparty',
          signingSequence: p.signingSequence ?? idx + 1,
          ...p,
        })),
        clauses: [
          {
            sectionNumber: '1.0',
            title: 'Confidential Secret Clause Title',
            content: '<p>TOP_SECRET_CLAUSE_BODY_SHOULD_NEVER_LEAK_IN_NOTIF</p>',
            isMandatory: true,
          },
        ],
      });
    expect(res.status).toBe(201);
    const id = res.body.data.id as string;
    createdAgreementIds.push(id);
    return res.body.data;
  }

  async function assignToken(partyId: string): Promise<string> {
    const raw = `p8tok-${crypto.randomBytes(16).toString('hex')}`;
    await prisma.signatureRequest.updateMany({
      where: { agreementPartyId: partyId },
      data: { invitationTokenHash: signingService.hashToken(raw) },
    });
    return raw;
  }

  beforeAll(async () => {
    acmeCookies = await loginAs('alex@agree2met.com');
    globexCookies = await loginAs('hank@globex.com');

    const acmeOrg = await prisma.organization.findUnique({ where: { slug: 'acme-corp' } });
    acmeOrgId = acmeOrg!.id;
    const alex = await prisma.user.findUnique({ where: { email: 'alex@agree2met.com' } });
    acmeOwnerId = alex!.id;

    const cat = await prisma.agreementCategory.findFirst({
      where: { organizationId: null, isSystemDefault: true },
    });
    defaultCategoryId = cat!.id;

    // Create temp second MEMBER and VIEWER in acme-corp
    const mEmail = `p8-member-${Date.now()}@acme.com`;
    const vEmail = `p8-viewer-${Date.now()}@acme.com`;
    const mUser = await prisma.user.create({
      data: {
        email: mEmail,
        passwordHash: alex!.passwordHash,
        isEmailVerified: true,
        profile: { create: { firstName: 'Maya', lastName: 'Member', displayName: 'Maya Member' } },
      },
    });
    secondMemberId = mUser.id;
    await prisma.organizationMember.create({
      data: { organizationId: acmeOrgId, userId: secondMemberId, role: 'MEMBER', isActive: true },
    });

    const vUser = await prisma.user.create({
      data: {
        email: vEmail,
        passwordHash: alex!.passwordHash,
        isEmailVerified: true,
        profile: { create: { firstName: 'Vic', lastName: 'Viewer', displayName: 'Vic Viewer' } },
      },
    });
    viewerUserId = vUser.id;
    await prisma.organizationMember.create({
      data: { organizationId: acmeOrgId, userId: viewerUserId, role: 'VIEWER', isActive: true },
    });

    secondMemberCookies = await loginAs(mEmail);
    viewerCookies = await loginAs(vEmail);
  });

  afterEach(async () => {
    resetServiceClock(notificationService);
    resetServiceClock(reminderService);
    // Reset Alex's notification settings & preferences to defaults after clock/pref tests
    await prisma.notificationPreference.deleteMany({ where: { organizationId: acmeOrgId, userId: acmeOwnerId } });
    await prisma.userNotificationSetting.upsert({
      where: { uq_user_notif_settings_org_user: { organizationId: acmeOrgId, userId: acmeOwnerId } },
      update: {
        timezone: 'America/New_York',
        digestMode: 'IMMEDIATE',
        digestHour: 8,
        quietHoursEnabled: false,
        lastDigestSentAt: null,
      },
      create: {
        organizationId: acmeOrgId,
        userId: acmeOwnerId,
        timezone: 'America/New_York',
        digestMode: 'IMMEDIATE',
        digestHour: 8,
        quietHoursEnabled: false,
      },
    });
    await prisma.organizationReminderDefault.updateMany({
      where: { organizationId: acmeOrgId },
      data: {
        enabled: true,
        signingReminderDays: [2, 5],
        expirationReminderDays: [7, 3, 1],
        maxDailyPerSigner: 2,
        defaultSendHour: 9,
      },
    });
  });

  afterAll(async () => {
    setServiceClock(notificationService, systemClock);
    setServiceClock(reminderService, systemClock);

    for (const agId of createdAgreementIds) {
      await prisma.notificationDelivery.deleteMany({ where: { organizationId: acmeOrgId, reminder: { agreementId: agId } } });
      await prisma.notification.deleteMany({ where: { agreementId: agId } });
      await prisma.reminder.deleteMany({ where: { agreementId: agId } });
      await prisma.reviewResponse.deleteMany({ where: { agreementId: agId } });
      await prisma.signature.deleteMany({ where: { agreementId: agId } });
      await prisma.signatureRequest.deleteMany({ where: { agreementId: agId } });
      await prisma.agreementDocument.deleteMany({ where: { agreementId: agId } });
      await prisma.auditEvent.deleteMany({ where: { agreementId: agId } });
      await prisma.agreementVersion.deleteMany({ where: { agreementId: agId } });
      await prisma.agreementParty.deleteMany({ where: { agreementId: agId } });
      await prisma.agreement.deleteMany({ where: { id: agId } });
    }

    for (const uid of [secondMemberId, viewerUserId]) {
      if (uid) {
        await prisma.notificationDelivery.deleteMany({ where: { userId: uid } });
        await prisma.notification.deleteMany({ where: { userId: uid } });
        await prisma.notificationPreference.deleteMany({ where: { userId: uid } });
        await prisma.userNotificationSetting.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.organizationMember.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    }
  });

  it('8B.1: enforces preference opt-outs, dedupe_key / deliveryKey idempotency, external email-only rule, XSS escaping, and zero secret/clause leaks', async () => {
    const ag = await createAgreement(acmeCookies, {
      title: 'Alert <script>alert("xss")</script> Contract',
      parties: [{ name: 'Ext <img src=x> Signer', email: 'ext8b1@example.com', role: 'SIGNER' }],
    });

    // Creator opts OUT of EMAIL for AGREEMENT_SIGNED, keeps IN-APP enabled
    const prefRes = await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        events: [{ eventType: 'AGREEMENT_SIGNED', inAppEnabled: true, emailEnabled: false }],
      });
    expect(prefRes.status).toBe(200);

    // Emit duplicate notifications with identical dedupeKey -> must create only 1 row
    await notificationService.emit({
      kind: 'INTERNAL',
      organizationId: acmeOrgId,
      userId: acmeOwnerId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_SIGNED',
      title: `Signed: ${ag.title}`,
      body: 'Ext Signer recorded signature.',
      linkPath: `/app/agreements/${ag.id}`,
      dedupeKey: `dup-check:${ag.id}`,
    });
    await notificationService.emit({
      kind: 'INTERNAL',
      organizationId: acmeOrgId,
      userId: acmeOwnerId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_SIGNED',
      title: `Signed: ${ag.title}`,
      body: 'Duplicate emission should be ignored.',
      linkPath: `/app/agreements/${ag.id}`,
      dedupeKey: `dup-check:${ag.id}`,
    });

    const notifs = await prisma.notification.findMany({
      where: { userId: acmeOwnerId, dedupeKey: `dup-check:${ag.id}` },
    });
    expect(notifs).toHaveLength(1);
    expect(notifs[0].body).not.toContain('TOP_SECRET_CLAUSE_BODY_SHOULD_NEVER_LEAK_IN_NOTIF');

    // No email delivery should exist because emailEnabled was false
    const skippedDel = await prisma.notificationDelivery.findMany({
      where: { userId: acmeOwnerId, deliveryKey: `email:${acmeOwnerId}:dup-check:${ag.id}` },
    });
    expect(skippedDel).toHaveLength(0);

    // External email-only event: must NOT write to notifications table, MUST write NotificationDelivery with escaped HTML
    await notificationService.emit({
      kind: 'EXTERNAL_EMAIL',
      organizationId: acmeOrgId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_SENT',
      recipientEmail: 'ext8b1@example.com',
      recipientName: 'Ext <img src=x> Signer',
      subject: `Invite: ${ag.title}`,
      html: `<p>Title: &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;</p>`,
      text: 'Invite',
      deliveryKey: `ext-only:${ag.id}`,
    });
    await notificationService.emit({
      kind: 'EXTERNAL_EMAIL',
      organizationId: acmeOrgId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_SENT',
      recipientEmail: 'ext8b1@example.com',
      recipientName: 'Ext <img src=x> Signer',
      subject: `Invite: ${ag.title}`,
      html: `<p>Title: &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;</p>`,
      text: 'Invite',
      deliveryKey: `ext-only:${ag.id}`,
    });

    const extDeliveries = await prisma.notificationDelivery.findMany({
      where: { deliveryKey: `ext-only:${ag.id}` },
    });
    expect(extDeliveries).toHaveLength(1);
    expect(extDeliveries[0].userId).toBeNull();
    expect(extDeliveries[0].notificationId).toBeNull();
  });

  it('8B.2: defers emails during quiet hours, batches daily digest after digestHour, and bypasses both for security emails', async () => {
    const ag = await createAgreement(acmeCookies, {
      title: 'QuietHours Digest Test',
      parties: [{ name: 'Q Signer', email: 'q8b2@example.com', role: 'SIGNER' }],
    });

    // Enable Quiet Hours 22:00 - 07:00 America/New_York
    await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        settings: {
          timezone: 'America/New_York',
          digestMode: 'IMMEDIATE',
          quietHoursEnabled: true,
          quietHoursStart: '22:00',
          quietHoursEnd: '07:00',
        },
        events: [{ eventType: 'AGREEMENT_SIGNED', inAppEnabled: true, emailEnabled: true }],
      });

    // Mock time: 2026-12-03 04:00Z = 2026-12-02 23:00 EST (inside quiet hours!)
    const quietNow = new Date('2026-12-03T04:00:00.000Z');
    setServiceClock(notificationService, { now: () => quietNow });

    const outbox = await notificationService.emit({
      kind: 'INTERNAL',
      organizationId: acmeOrgId,
      userId: acmeOwnerId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_SIGNED',
      title: 'Signed during night',
      body: 'Counterparty signed at 23:00 local.',
      linkPath: `/app/agreements/${ag.id}`,
      dedupeKey: `qh-night:${ag.id}`,
    });
    expect(outbox).toHaveLength(1);
    expect(outbox[0].sendAfter.toISOString()).toBe('2026-12-03T12:00:00.000Z'); // 07:00 EST

    const delRow = await prisma.notificationDelivery.findUnique({ where: { id: outbox[0].deliveryId } });
    expect(delRow?.status).toBe('DEFERRED');

    // Trying to execute BEFORE 07:00 EST must skip
    const earlyExec = await notificationService.executeDeliveryById(delRow!.id);
    expect(earlyExec.skipped).toBe(true);

    // Security email emitted at the exact same quiet hour MUST remain immediate (PENDING, sendAfter = quietNow)
    const secKey = `sec-qh-${ag.id}`;
    await notificationService.sendSecurityEmail({
      organizationId: acmeOrgId,
      userId: acmeOwnerId,
      agreementId: ag.id,
      toEmail: 'alex@agree2met.com',
      subject: 'Security Alert Bypass',
      html: '<p>Immediate security alert</p>',
      text: 'Immediate security alert',
      deliveryKey: secKey,
    });
    const secDel = await prisma.notificationDelivery.findFirst({ where: { deliveryKey: `security:${secKey}` } });
    expect(secDel?.status).toBe('PENDING');
    expect(secDel?.sendAfter.toISOString()).toBe(quietNow.toISOString());

    // Clear Mailpit and leftover digest rows and test Daily Digest batching
    await fetch('http://127.0.0.1:8025/api/v1/messages', { method: 'DELETE' }).catch(() => {});
    await prisma.notificationDelivery.deleteMany({
      where: { organizationId: acmeOrgId, userId: acmeOwnerId, channel: 'DIGEST_EMAIL', status: 'DEFERRED' },
    });
    await prisma.userNotificationSetting.updateMany({
      where: { organizationId: acmeOrgId, userId: acmeOwnerId },
      data: { lastDigestSentAt: null },
    });

    await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        settings: { timezone: 'America/New_York', digestMode: 'DAILY_DIGEST', digestHour: 8, quietHoursEnabled: false },
        events: [{ eventType: 'AGREEMENT_COMPLETED', inAppEnabled: true, emailEnabled: true }],
      });

    // At 06:00 EST (11:00Z), emit 2 digest items -> buffered as DIGEST_EMAIL DEFERRED
    setServiceClock(notificationService, { now: () => new Date('2026-12-03T11:00:00.000Z') });
    await notificationService.emit({
      kind: 'INTERNAL',
      organizationId: acmeOrgId,
      userId: acmeOwnerId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_SIGNED',
      title: 'Digest Update 1 <script>1</script>',
      body: 'Signer 1 completed.',
      linkPath: `/app/agreements/${ag.id}`,
      dedupeKey: `digest-1:${ag.id}`,
    });
    await notificationService.emit({
      kind: 'INTERNAL',
      organizationId: acmeOrgId,
      userId: acmeOwnerId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_COMPLETED',
      title: 'Digest Update 2',
      body: 'Agreement completed.',
      linkPath: `/app/agreements/${ag.id}`,
      dedupeKey: `digest-2:${ag.id}`,
    });

    // At 06:00 EST (before digestHour=8), digest runner sends 0
    const beforeHour = await notificationService.processDailyDigests(new Date('2026-12-03T11:00:00.000Z'));
    expect(beforeHour.digestsSent).toBe(0);

    // At 08:15 EST (13:15Z), digest runner sends 1 batched email combining both items
    const atDigestHour = await notificationService.processDailyDigests(new Date('2026-12-03T13:15:00.000Z'));
    expect(atDigestHour.digestsSent).toBe(1);
    expect(atDigestHour.itemsBatched).toBe(2);

    // Same day re-run sends 0 (idempotent once-per-day guard)
    const secondRun = await notificationService.processDailyDigests(new Date('2026-12-03T14:00:00.000Z'));
    expect(secondRun.digestsSent).toBe(0);

    const mailRes = await fetch('http://127.0.0.1:8025/api/v1/messages');
    const mailJson: any = await mailRes.json();
    const digestEmail = (mailJson.messages || []).find((m: any) => String(m.Subject).includes('Daily Digest'));
    expect(digestEmail).toBeDefined();
    const fullMail: any = await (await fetch(`http://127.0.0.1:8025/api/v1/message/${digestEmail.ID}`)).json();
    expect(fullMail.HTML).toContain('Digest Update 1 &lt;script&gt;1&lt;/script&gt;');
    expect(fullMail.HTML).not.toContain('<script>1</script>');
  });

  it('8C: schedules auto-reminders, prevents concurrent double-sends via SKIP LOCKED, enforces daily caps/cooldown/token rotation, retries, and purges >90d records', async () => {
    await fetch('http://127.0.0.1:8025/api/v1/messages', { method: 'DELETE' }).catch(() => {});

    const futureExp = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const ag = await createAgreement(acmeCookies, {
      title: 'Reminder Scheduler Agreement',
      expirationDate: futureExp,
      signingOrder: 'PARALLEL',
      parties: [
        { name: 'Rem Signer', email: 'rem8c@example.com', role: 'SIGNER', signingSequence: 1 },
        { name: 'Rem Two', email: 'rem8c2@example.com', role: 'SIGNER', signingSequence: 1 },
      ],
    });

    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      ag.id,
      { expiresInDays: 10 }
    );

    const reqs = await prisma.signatureRequest.findMany({ where: { agreementId: ag.id }, include: { party: true } });
    const req1 = reqs.find((r) => r.party.email === 'rem8c@example.com')!;
    const oldToken = await assignToken(req1.agreementPartyId);

    // Auto reminders should be scheduled ([2, 5] days for each signer + expiration reminders for creator)
    const initialRems = await prisma.reminder.findMany({ where: { agreementId: ag.id, isAuto: true } });
    expect(initialRems.length).toBeGreaterThanOrEqual(4);

    // Cancel all auto reminders first so we control exact single due reminder test
    await prisma.reminder.updateMany({ where: { agreementId: ag.id }, data: { status: 'CANCELLED' } });

    // Create manual reminder due right now via API
    const pastDue = new Date(Date.now() - 60_000).toISOString();
    const createRemRes = await request(app)
      .post(`/api/v1/agreements/${ag.id}/reminders`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        agreementPartyId: req1.agreementPartyId,
        recipientType: 'SIGNER',
        scheduledFor: pastDue,
        message: 'Please sign <script>rem</script>',
      });
    expect(createRemRes.status).toBe(201);
    const remId = createRemRes.body.data.id;

    // Simulate two concurrent workers claiming same due reminder simultaneously via FOR UPDATE SKIP LOCKED
    const [w1, w2] = await Promise.all([
      reminderService.processDueReminders(25, { agreementId: ag.id }),
      reminderService.processDueReminders(25, { agreementId: ag.id }),
    ]);
    expect(w1.sent + w2.sent).toBe(1);
    expect(w1.claimed + w2.claimed).toBe(1);

    // Verify Mailpit received escaped reminder with rotated #token AND older token is invalid!
    const listJson: any = await (await fetch('http://127.0.0.1:8025/api/v1/messages')).json();
    const remMailMeta = (listJson.messages || []).find((m: any) =>
      (m.To || []).some((t: any) => t.Address === 'rem8c@example.com') && String(m.Subject).includes('Reminder:')
    );
    expect(remMailMeta).toBeDefined();
    const remMailFull: any = await (await fetch(`http://127.0.0.1:8025/api/v1/message/${remMailMeta.ID}`)).json();
    expect(remMailFull.HTML).toContain('&lt;script&gt;rem&lt;/script&gt;');
    const rotatedMatch = remMailFull.HTML.match(/\/sign#([a-f0-9A-Za-z_-]+)/);
    expect(rotatedMatch).not.toBeNull();
    expect(rotatedMatch![1]).not.toBe(oldToken);

    // Old token must fail with 404; rotated token succeeds!
    const oldRes = await request(app)
      .post('/api/v1/signing/open')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token: oldToken });
    expect(oldRes.status).toBe(404);

    // Cooldown test: scheduling another manual reminder immediately (<10m) should DEFER rather than spam
    const rem2Res = await request(app)
      .post(`/api/v1/agreements/${ag.id}/reminders`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ agreementPartyId: req1.agreementPartyId, recipientType: 'SIGNER', scheduledFor: pastDue });
    expect(rem2Res.status).toBe(201);
    const coolRun = await reminderService.processDueReminders(25, { agreementId: ag.id });
    expect(coolRun.deferred).toBeGreaterThanOrEqual(1);

    // Daily cap test: set maxDailyPerSigner=1 and clear lastResentAt -> cap blocks 2nd same-day reminder & defers to next day
    await prisma.organizationReminderDefault.update({
      where: { organizationId: acmeOrgId },
      data: { maxDailyPerSigner: 1 },
    });
    await prisma.signatureRequest.update({
      where: { id: req1.id },
      data: { lastResentAt: new Date(Date.now() - 20 * 60_000) },
    });
    await prisma.reminder.update({
      where: { id: rem2Res.body.data.id },
      data: { scheduledFor: new Date(Date.now() - 5000) },
    });
    const capRun = await reminderService.processDueReminders(25, { agreementId: ag.id });
    expect(capRun.deferred).toBeGreaterThanOrEqual(1);
    const cappedRem = await prisma.reminder.findUnique({ where: { id: rem2Res.body.data.id } });
    expect(cappedRem?.scheduledFor.getTime()).toBeGreaterThan(Date.now());

    // Stale PROCESSING lock crash recovery (>5 mins old) + CANCEL when party signs
    await prisma.reminder.update({
      where: { id: rem2Res.body.data.id },
      data: {
        status: 'PROCESSING',
        lockedAt: new Date(Date.now() - 10 * 60_000),
        scheduledFor: new Date(Date.now() + 60 * 60_000),
      },
    });
    await reminderService.processDueReminders(25, { agreementId: ag.id });
    const recoveredRem = await prisma.reminder.findUnique({ where: { id: rem2Res.body.data.id } });
    expect(recoveredRem?.status).toBe('PENDING');

    // Party 1 signs -> pending reminders for party 1 cancel automatically!
    await signingService.recordConsent({ token: rotatedMatch![1] });
    await signingService.executeSigning({
      token: rotatedMatch![1],
      signatureType: 'TYPED',
      typedName: 'Rem Signer',
    });
    const cancelledAfterSign = await prisma.reminder.findUnique({ where: { id: rem2Res.body.data.id } });
    expect(cancelledAfterSign?.status).toBe('CANCELLED');

    // Audit trail contains REMINDER_SCHEDULED and REMINDER_SENT
    const remAudits = await prisma.auditEvent.findMany({
      where: { agreementId: ag.id, eventType: { in: ['REMINDER_SCHEDULED', 'REMINDER_SENT'] } },
    });
    expect(remAudits.map((a) => a.eventType)).toEqual(expect.arrayContaining(['REMINDER_SCHEDULED', 'REMINDER_SENT']));
    expect(remId).toBeTruthy();

    // Cron repeatable schedules check
    await registerCronSchedules();
    const schedulers = await cronSchedulerQueue.getJobSchedulers();
    expect(schedulers.map((r) => r.name)).toEqual(
      expect.arrayContaining(['process-due-reminders', 'sweep-deferred-notifications', 'purge-old-notifications'])
    );

    // 90-day retention purge test
    const oldNotif = await prisma.notification.create({
      data: {
        organizationId: acmeOrgId,
        userId: acmeOwnerId,
        agreementId: ag.id,
        eventType: 'AGREEMENT_SENT',
        title: 'Ancient notification',
        body: 'Old record',
        dedupeKey: `ancient-${Date.now()}`,
        createdAt: new Date(Date.now() - 95 * 24 * 60 * 60 * 1000),
      },
    });
    const purgeRes = await notificationService.purgeOldRecords(90);
    expect(purgeRes.deletedNotifications).toBeGreaterThanOrEqual(1);
    const shouldBeGone = await prisma.notification.findUnique({ where: { id: oldNotif.id } });
    expect(shouldBeGone).toBeNull();
  }, 25000);

  it('8D: serves paginated notifications, ETag 304 unread polling, read/unread/delete/preferences, reminders, org defaults, RBAC, and tenant isolation', async () => {
    // Seed 3 unread notifications for Alex
    const nIds: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const n = await prisma.notification.create({
        data: {
          organizationId: acmeOrgId,
          userId: acmeOwnerId,
          eventType: 'AGREEMENT_SENT',
          title: `API Test Notif #${i}`,
          body: `Body #${i}`,
          linkPath: '/app/notifications',
          dedupeKey: `api-test-${Date.now()}-${i}`,
          createdAt: new Date(Date.now() - i * 1000),
        },
      });
      nIds.push(n.id);
    }

    // 1. ETag 200 -> 304 -> state change -> fresh 200
    const count1 = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Cookie', acmeCookies.header);
    expect(count1.status).toBe(200);
    expect(count1.headers['etag']).toBeDefined();
    expect(count1.body.data.unreadCount).toBeGreaterThanOrEqual(3);

    const count304 = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Cookie', acmeCookies.header)
      .set('If-None-Match', count1.headers['etag']);
    expect(count304.status).toBe(304);

    // Cursor pagination page 1 & page 2
    const page1 = await request(app)
      .get('/api/v1/notifications?limit=2')
      .set('Cookie', acmeCookies.header);
    expect(page1.status).toBe(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.nextCursor).toBeTruthy();

    const page2 = await request(app)
      .get(`/api/v1/notifications?limit=2&cursor=${page1.body.data.nextCursor}`)
      .set('Cookie', acmeCookies.header);
    expect(page2.status).toBe(200);
    expect(page2.body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(page2.body.data.items[0].id).not.toBe(page1.body.data.items[0].id);

    // Mark single read -> ETag updates -> 200 on old If-None-Match -> mark unread -> delete
    const readRes = await request(app)
      .post(`/api/v1/notifications/${nIds[0]}/read`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.isRead).toBe(true);

    const countChanged = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Cookie', acmeCookies.header)
      .set('If-None-Match', count1.headers['etag']);
    expect(countChanged.status).toBe(200);
    expect(countChanged.headers['etag']).not.toBe(count1.headers['etag']);

    const unreadRes = await request(app)
      .post(`/api/v1/notifications/${nIds[0]}/unread`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(unreadRes.status).toBe(200);
    expect(unreadRes.body.data.isRead).toBe(false);

    const delRes = await request(app)
      .delete(`/api/v1/notifications/${nIds[2]}`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(delRes.status).toBe(200);

    // Cross-org & cross-user isolation on notifications
    const otherUserRead = await request(app)
      .post(`/api/v1/notifications/${nIds[0]}/read`)
      .set('Cookie', secondMemberCookies.header)
      .set('X-CSRF-Token', secondMemberCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(otherUserRead.status).toBe(404);

    const globexDel = await request(app)
      .delete(`/api/v1/notifications/${nIds[0]}`)
      .set('Cookie', globexCookies.header)
      .set('X-CSRF-Token', globexCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(globexDel.status).toBe(404);

    // Mark all read
    const readAllRes = await request(app)
      .post('/api/v1/notifications/read-all')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(readAllRes.status).toBe(200);

    // Org reminder defaults: OWNER/ADMIN can GET & PUT; MEMBER/VIEWER blocked from PUT; Globex blocked from GET/PUT
    const getDefaults = await request(app)
      .get(`/api/v1/organizations/${acmeOrgId}/reminder-defaults`)
      .set('Cookie', acmeCookies.header);
    expect(getDefaults.status).toBe(200);

    const memberPutDefaults = await request(app)
      .put(`/api/v1/organizations/${acmeOrgId}/reminder-defaults`)
      .set('Cookie', secondMemberCookies.header)
      .set('X-CSRF-Token', secondMemberCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ maxDailyPerSigner: 3 });
    expect(memberPutDefaults.status).toBe(403);

    const globexGetDefaults = await request(app)
      .get(`/api/v1/organizations/${acmeOrgId}/reminder-defaults`)
      .set('Cookie', globexCookies.header);
    // Cross-org access tightened in Phase 11B from 403 to 404 to prevent org UUID enumeration
    expect(globexGetDefaults.status).toBe(404);

    const ownerPutDefaults = await request(app)
      .put(`/api/v1/organizations/${acmeOrgId}/reminder-defaults`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ signingReminderDays: [1, 4], maxDailyPerSigner: 2, defaultSendHour: 10 });
    expect(ownerPutDefaults.status).toBe(200);
    expect(ownerPutDefaults.body.data.signingReminderDays).toEqual([1, 4]);
    expect(ownerPutDefaults.body.data.defaultSendHour).toBe(10);

    // List org reminders & cancel reminder RBAC check
    const ag = await createAgreement(acmeCookies, {
      title: 'API Reminder RBAC Check',
      parties: [{ name: 'P', email: 'prbac@example.com', role: 'SIGNER' }],
    });
    const remRes = await request(app)
      .post(`/api/v1/agreements/${ag.id}/reminders`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ recipientType: 'CREATOR', scheduledFor: new Date(Date.now() + 86400_000).toISOString() });
    expect(remRes.status).toBe(201);

    const viewerRem = await request(app)
      .post(`/api/v1/agreements/${ag.id}/reminders`)
      .set('Cookie', viewerCookies.header)
      .set('X-CSRF-Token', viewerCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ recipientType: 'CREATOR', scheduledFor: new Date(Date.now() + 86400_000).toISOString() });
    expect(viewerRem.status).toBe(403);

    const orgList = await request(app)
      .get(`/api/v1/reminders?from=${new Date(Date.now() - 3600_000).toISOString()}`)
      .set('Cookie', acmeCookies.header);
    expect(orgList.status).toBe(200);
    expect(orgList.body.data.items.some((r: any) => r.id === remRes.body.data.id)).toBe(true);

    const cancelRem = await request(app)
      .delete(`/api/v1/reminders/${remRes.body.data.id}`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(cancelRem.status).toBe(200);
    expect(cancelRem.body.data.status).toBe('CANCELLED');
  });

  it('8C-worker: executes email outbox delivery end-to-end via BullMQ worker cleanly without duplicating delivered rows', async () => {
    await fetch('http://127.0.0.1:8025/api/v1/messages', { method: 'DELETE' }).catch(() => {});
    const workerRedis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
    const worker = new Worker<EmailOptions>(
      TRANSACTIONAL_EMAIL_QUEUE,
      async (job) => {
        if (job.data.deliveryId) {
          return notificationService.executeDeliveryById(job.data.deliveryId);
        }
        return emailService.sendEmail(job.data);
      },
      { connection: workerRedis, ...getBullmqPrefixOption(), concurrency: 5 }
    );

    try {
      const ag = await createAgreement(acmeCookies, {
        title: 'Worker Outbox E2E',
        parties: [{ name: 'W Signer', email: 'w8e2e@example.com', role: 'SIGNER' }],
      });

      const outbox = await notificationService.emit({
        kind: 'INTERNAL',
        organizationId: acmeOrgId,
        userId: acmeOwnerId,
        agreementId: ag.id,
        eventType: 'AGREEMENT_COMPLETED',
        title: 'Outbox Worker Completed Test',
        body: 'Delivered via BullMQ deliveryId worker.',
        linkPath: `/app/agreements/${ag.id}`,
        dedupeKey: `worker-e2e:${ag.id}`,
      });
      expect(outbox).toHaveLength(1);

      const sentDelivery = await pollUntil(
        async () => {
          const d = await prisma.notificationDelivery.findUnique({ where: { id: outbox[0].deliveryId } });
          return d?.status === 'SENT' ? d : null;
        },
        { timeoutMs: 6000, intervalMs: 150, description: 'Outbox delivery status SENT' },
      );
      expect(sentDelivery.status).toBe('SENT');

      // Re-running executeDeliveryById on already SENT delivery must skip without re-sending!
      const secondTry = await notificationService.executeDeliveryById(outbox[0].deliveryId);
      expect(secondTry.skipped).toBe(true);
    } finally {
      await worker.close();
      await workerRedis.quit();
    }
  }, 15000);

  it('8C-retry/sequential & 8D-ratelimit: retries reminder up to 3 attempts then marks FAILED with sanitized error, gates sequential tiers, and rate-limits reminder creation', async () => {
    const seqAg = await createAgreement(acmeCookies, {
      title: 'Sequential & Retry Reminder Check',
      signingOrder: 'SEQUENTIAL',
      parties: [
        { name: 'Seq1', email: 'seq1-r@example.com', role: 'SIGNER', signingSequence: 1 },
        { name: 'Seq2', email: 'seq2-r@example.com', role: 'SIGNER', signingSequence: 2 },
      ],
    });
    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      seqAg.id,
      { expiresInDays: 7 }
    );
    const seqParties = await prisma.agreementParty.findMany({ where: { agreementId: seqAg.id } });
    const p2 = seqParties.find((p) => p.signingSequence === 2)!;

    // Auto-reminders must NOT be created for Tier 2 yet (sequential gating!)
    const p2AutoRems = await prisma.reminder.findMany({
      where: { agreementId: seqAg.id, agreementPartyId: p2.id, isAuto: true },
    });
    expect(p2AutoRems).toHaveLength(0);

    // Due manual reminder targeted at Tier 2 prematurely should be cancelled when processed
    const earlyRem = await prisma.reminder.create({
      data: {
        organizationId: acmeOrgId,
        agreementId: seqAg.id,
        agreementPartyId: p2.id,
        createdByUserId: acmeOwnerId,
        recipientType: 'SIGNER',
        recipientEmail: p2.email,
        recipientName: p2.name,
        reminderType: 'MANUAL',
        isAuto: false,
        scheduledFor: new Date(Date.now() - 10_000),
        status: 'PENDING',
      },
    });
    await reminderService.processDueReminders(25, { agreementId: seqAg.id });
    const afterSeqCheck = await prisma.reminder.findUnique({ where: { id: earlyRem.id } });
    expect(afterSeqCheck?.status).toBe('CANCELLED');

    // Simulate 3 email failure retries -> marks FAILED with sanitized message (no DB/token URLs leaked)
    const p1 = seqParties.find((p) => p.signingSequence === 1)!;
    const failRem = await prisma.reminder.create({
      data: {
        organizationId: acmeOrgId,
        agreementId: seqAg.id,
        agreementPartyId: p1.id,
        createdByUserId: acmeOwnerId,
        recipientType: 'SIGNER',
        recipientEmail: p1.email,
        recipientName: p1.name,
        reminderType: 'MANUAL',
        isAuto: false,
        attemptCount: 2,
        scheduledFor: new Date(Date.now() - 10_000),
        status: 'PENDING',
      },
    });
    const origSend = emailService.sendEmail.bind(emailService);
    (emailService as any).sendEmail = async () => {
      throw new Error('SMTP connection failed postgresql://secret:pass@localhost/db');
    };
    try {
      const resFail = await reminderService.processDueReminders(25, { agreementId: seqAg.id });
      expect(resFail.failed).toBeGreaterThanOrEqual(1);
      const deadLetter = await prisma.reminder.findUnique({ where: { id: failRem.id } });
      expect(deadLetter?.status).toBe('FAILED');
      expect(deadLetter?.attemptCount).toBe(3);
      expect(deadLetter?.lastError).toContain('[REDACTED_URL]');
      expect(deadLetter?.lastError).not.toContain('secret:pass');
    } finally {
      (emailService as any).sendEmail = origSend;
    }

    // Rate limit test on POST /agreements/:id/reminders (>20/min/org+user -> 429)
    let got429 = false;
    for (let i = 0; i < 22; i++) {
      const rlRes = await request(app)
        .post(`/api/v1/agreements/${seqAg.id}/reminders`)
        .set('Cookie', acmeCookies.header)
        .set('X-CSRF-Token', acmeCookies.csrfToken)
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('X-Test-Rate-Limit', 'true')
        .send({ recipientType: 'CREATOR', scheduledFor: new Date(Date.now() + 86400_000).toISOString() });
      if (rlRes.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });

  it('CO.1: event -> notification -> delivery written in one transaction (forced rollback leaves nothing)', async () => {
    const rollbackKey = `tx-rollback-${Date.now()}`;
    await expect(
      prisma.$transaction(async (tx) => {
        await notificationService.recordInTx(
          {
            kind: 'INTERNAL',
            organizationId: acmeOrgId,
            userId: acmeOwnerId,
            eventType: 'AGREEMENT_COMPLETED',
            title: 'Should Rollback',
            body: 'Transaction rollback must leave zero notification and zero delivery rows.',
            linkPath: '/app/notifications',
            dedupeKey: rollbackKey,
          },
          tx
        );
        throw new Error('FORCED_TX_ROLLBACK');
      })
    ).rejects.toThrow('FORCED_TX_ROLLBACK');

    const notifAfter = await prisma.notification.findFirst({ where: { dedupeKey: rollbackKey } });
    const deliveryAfter = await prisma.notificationDelivery.findFirst({
      where: { deliveryKey: `email:${acmeOwnerId}:${rollbackKey}` },
    });
    expect(notifAfter).toBeNull();
    expect(deliveryAfter).toBeNull();
  });

  it('CO.2: quiet hours defer email while still creating in-app immediately, and security emails bypass quiet hours, daily digest, and user opt-outs', async () => {
    const ag = await createAgreement(acmeCookies, {
      title: 'CO2 Security Bypass & InApp QuietHours',
      parties: [{ name: 'Sign CO2', email: 'co2@example.com', role: 'SIGNER' }],
    });

    // Enable both quiet hours AND daily digest AND opt-out EMAIL/IN-APP on AGREEMENT_COMPLETED
    await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        settings: {
          timezone: 'America/New_York',
          digestMode: 'DAILY_DIGEST',
          digestHour: 8,
          quietHoursEnabled: true,
          quietHoursStart: '22:00',
          quietHoursEnd: '07:00',
        },
        events: [{ eventType: 'AGREEMENT_COMPLETED', inAppEnabled: false, emailEnabled: false }],
      });

    // Normal AGREEMENT_SIGNING_REQUESTED (default opt-in, during quiet hours 23:30 EST) -> in-app created immediately, email deferred
    setServiceClock(notificationService, { now: () => new Date('2026-12-03T04:30:00.000Z') });
    const qhKey = `co2-qh:${ag.id}`;
    const qhOutbox = await notificationService.emit({
      kind: 'INTERNAL',
      organizationId: acmeOrgId,
      userId: acmeOwnerId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_SIGNED',
      title: 'Immediate In-App During Quiet Hours',
      body: 'In-app row exists now.',
      linkPath: `/app/agreements/${ag.id}`,
      dedupeKey: qhKey,
    });
    const immediateInApp = await prisma.notification.findFirst({ where: { userId: acmeOwnerId, dedupeKey: qhKey } });
    expect(immediateInApp).not.toBeNull();
    const deferredEmail = await prisma.notificationDelivery.findUnique({ where: { id: qhOutbox[0].deliveryId } });
    expect(deferredEmail?.status).toBe('DEFERRED');

    // Security-critical notification with forceSecurityBypass: true -> bypasses opt-out, quiet hours, AND daily digest!
    const secBypassKey = `co2-sec-bypass:${ag.id}`;
    const secOutbox = await notificationService.emit({
      kind: 'INTERNAL',
      organizationId: acmeOrgId,
      userId: acmeOwnerId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_COMPLETED',
      title: 'Forced Security Notification',
      body: 'Bypasses opt-out, digest, and quiet hours.',
      linkPath: `/app/agreements/${ag.id}`,
      dedupeKey: secBypassKey,
      forceSecurityBypass: true,
    });
    const secNotif = await prisma.notification.findFirst({ where: { userId: acmeOwnerId, dedupeKey: secBypassKey } });
    expect(secNotif).not.toBeNull();
    const secDelivery = await prisma.notificationDelivery.findUnique({ where: { id: secOutbox[0].deliveryId } });
    expect(secDelivery?.status).toBe('PENDING');
    expect(secDelivery?.channel).toBe('EMAIL');
  });

  it('CO.3: auto-reminders schedule 7/3/1-day expiration + [2, 5] cadence, recover missed overdue runs, cancel on decline/cancel, and forbid token/access-code/clause leaks', async () => {
    const expDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const ag = await createAgreement(acmeCookies, {
      title: 'CO3 7-3-1 Cadence & Decline Cancel',
      expirationDate: expDate,
      parties: [
        { name: 'Decline Signer', email: 'co3-decline@example.com', role: 'SIGNER' },
      ],
    });

    await collaborationService.sendAgreementForSignature(
      acmeOrgId,
      acmeOwnerId,
      'OWNER',
      'Alex Morgan',
      'alex@agree2met.com',
      ag.id,
      { expiresInDays: 10, accessCodes: ag.parties?.[0]?.id ? { [ag.parties[0].id]: 'TOP_SECRET_ACCESS_999' } : undefined }
    );

    const autoRems = await prisma.reminder.findMany({ where: { agreementId: ag.id, isAuto: true } });
    const autoKeys = autoRems.map((r) => r.autoKey);
    expect(autoKeys).toEqual(
      expect.arrayContaining([
        'EXPIRING_SOON:creator:d7',
        'EXPIRING_SOON:creator:d3',
        'EXPIRING_SOON:creator:d1',
      ])
    );
    expect(autoKeys.some((k) => k?.includes(':d2'))).toBe(true);
    expect(autoKeys.some((k) => k?.includes(':d5'))).toBe(true);

    // Missed-run recovery: simulate a reminder whose scheduledFor fell 2 hours in the past while scheduler was offline
    const missedRem = await prisma.reminder.create({
      data: {
        organizationId: acmeOrgId,
        agreementId: ag.id,
        agreementPartyId: null,
        createdByUserId: acmeOwnerId,
        recipientType: 'CREATOR',
        recipientEmail: 'alex@agree2met.com',
        recipientName: 'Alex Morgan',
        reminderType: 'EXPIRING_SOON',
        isAuto: false,
        scheduledFor: new Date(Date.now() - 2 * 60 * 60 * 1000),
        status: 'PENDING',
      },
    });
    const recoverStats = await reminderService.processDueReminders(25, { agreementId: ag.id });
    expect(recoverStats.sent).toBeGreaterThanOrEqual(1);
    const sentMissed = await prisma.reminder.findUnique({ where: { id: missedRem.id } });
    expect(sentMissed?.status).toBe('SENT');

    // No raw clause body, access code, or raw invitation token in any notification row or email subject/payload
    const recentNotifs = await prisma.notification.findMany({ where: { agreementId: ag.id } });
    for (const n of recentNotifs) {
      expect(n.title).not.toContain('TOP_SECRET_CLAUSE_BODY');
      expect(n.body).not.toContain('TOP_SECRET_CLAUSE_BODY');
      expect(n.body).not.toContain('TOP_SECRET_ACCESS_999');
      expect(n.body).not.toContain('/sign#');
    }

    // Declining agreement cancels all remaining PENDING reminders for that agreement
    const party = await prisma.agreementParty.findFirst({ where: { agreementId: ag.id, role: 'SIGNER' } });
    const declineTok = await assignToken(party!.id);
    await signingService.declineSigning({ token: declineTok, reason: 'Terms rejected in close-out test' });

    const remainingPending = await prisma.reminder.findMany({
      where: { agreementId: ag.id, status: { in: ['PENDING', 'PROCESSING'] } },
    });
    expect(remainingPending).toHaveLength(0);
  });

  it('CO.4: notification delivery status transitions (PENDING->SENT, DEFERRED->SENT after wake-up, and FAILED)', async () => {
    const ag = await createAgreement(acmeCookies, {
      title: 'CO4 Delivery Transitions',
      parties: [{ name: 'T4 Signer', email: 'co4@example.com', role: 'SIGNER' }],
    });

    await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        settings: {
          timezone: 'America/New_York',
          digestMode: 'IMMEDIATE',
          quietHoursEnabled: true,
          quietHoursStart: '22:00',
          quietHoursEnd: '07:00',
        },
        events: [{ eventType: 'AGREEMENT_SIGNED', inAppEnabled: true, emailEnabled: true }],
      });

    // 1. Emit during quiet hours -> DEFERRED
    setServiceClock(notificationService, { now: () => new Date('2026-12-03T04:00:00.000Z') }); // 23:00 EST
    const deferredOut = await notificationService.emit({
      kind: 'INTERNAL',
      organizationId: acmeOrgId,
      userId: acmeOwnerId,
      agreementId: ag.id,
      eventType: 'AGREEMENT_SIGNED',
      title: 'Deferred Delivery Transition',
      body: 'Will transition DEFERRED -> SENT after 07:00 EST.',
      linkPath: `/app/agreements/${ag.id}`,
      dedupeKey: `co4-def:${ag.id}`,
    });
    const d1Before = await prisma.notificationDelivery.findUnique({ where: { id: deferredOut[0].deliveryId } });
    expect(d1Before?.status).toBe('DEFERRED');

    // Advance clock past 07:00 EST and run deferred sweep + worker execution -> DEFERRED -> SENT
    setServiceClock(notificationService, { now: () => new Date('2026-12-03T12:05:00.000Z') });
    const sweepRes = await notificationService.sweepDueDeferredEmails();
    expect(sweepRes.enqueuedCount).toBeGreaterThanOrEqual(1);
    await notificationService.executeDeliveryById(deferredOut[0].deliveryId);
    const d1After = await prisma.notificationDelivery.findUnique({ where: { id: deferredOut[0].deliveryId } });
    expect(d1After?.status).toBe('SENT');

    // 2. Delivery failure marks status FAILED with error recorded
    const origSendEmail = emailService.sendEmail.bind(emailService);
    (emailService as any).sendEmail = async () => {
      throw new Error('Transient mail relay error');
    };
    try {
      const failOut = await notificationService.emit({
        kind: 'INTERNAL',
        organizationId: acmeOrgId,
        userId: acmeOwnerId,
        agreementId: ag.id,
        eventType: 'AGREEMENT_SIGNED',
        title: 'Fail Delivery Transition',
        body: 'Should record FAILED.',
        linkPath: `/app/agreements/${ag.id}`,
        dedupeKey: `co4-fail:${ag.id}`,
      });
      for (let attempt = 0; attempt < 3; attempt++) {
        await expect(notificationService.executeDeliveryById(failOut[0].deliveryId)).rejects.toThrow(
          'Transient mail relay error'
        );
      }
      const dFail = await prisma.notificationDelivery.findUnique({ where: { id: failOut[0].deliveryId } });
      expect(dFail?.status).toBe('FAILED');
      expect(dFail?.attemptCount).toBe(3);
      expect(dFail?.lastError).toContain('Transient mail relay error');
    } finally {
      (emailService as any).sendEmail = origSendEmail;
    }
  });

  it('CO.5: role matrix, read-all org+user scoping, concurrent cursor pagination stability, and cross-org / guessed-ID 404 across all endpoints', async () => {
    // Prepare notifications for Acme Owner + Second Acme Member + Globex Owner
    const baseTime = Date.now();
    const acmeIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      const n = await prisma.notification.create({
        data: {
          organizationId: acmeOrgId,
          userId: acmeOwnerId,
          eventType: 'AGREEMENT_SENT',
          title: `Cursor Notif #${i}`,
          body: 'Cursor test',
          linkPath: '/app/notifications',
          dedupeKey: `co5-cur-${baseTime}-${i}`,
          createdAt: new Date(baseTime - (i + 1) * 2000),
        },
      });
      acmeIds.push(n.id);
    }

    const memberNotif = await prisma.notification.create({
      data: {
        organizationId: acmeOrgId,
        userId: secondMemberId,
        eventType: 'AGREEMENT_SENT',
        title: 'Second Member Unread',
        body: 'Must stay unread when owner calls read-all',
        linkPath: '/app/notifications',
        dedupeKey: `co5-m-${baseTime}`,
      },
    });

    // Cursor pagination with concurrent newer insert -> page 2 must NOT contain duplicate IDs from page 1
    const p1 = await request(app).get('/api/v1/notifications?limit=2').set('Cookie', acmeCookies.header);
    expect(p1.status).toBe(200);
    const p1Ids = p1.body.data.items.map((x: any) => x.id);

    // Concurrent insert strictly newer than page 1
    await prisma.notification.create({
      data: {
        organizationId: acmeOrgId,
        userId: acmeOwnerId,
        eventType: 'AGREEMENT_SENT',
        title: 'Concurrent Newer Insert',
        body: 'Inserted while paginating',
        linkPath: '/app/notifications',
        dedupeKey: `co5-conc-${baseTime}`,
        createdAt: new Date(baseTime + 5000),
      },
    });

    const p2 = await request(app)
      .get(`/api/v1/notifications?limit=5&cursor=${p1.body.data.nextCursor}`)
      .set('Cookie', acmeCookies.header);
    expect(p2.status).toBe(200);
    const p2Ids = p2.body.data.items.map((x: any) => x.id);
    const overlap = p2Ids.filter((id: string) => p1Ids.includes(id));
    expect(overlap).toHaveLength(0);

    // read-all scopes strictly to current org + user (secondMemberId stays unread!)
    const raRes = await request(app)
      .post('/api/v1/notifications/read-all')
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(raRes.status).toBe(200);
    const memberNotifAfter = await prisma.notification.findUnique({ where: { id: memberNotif.id } });
    expect(memberNotifAfter?.isRead).toBe(false);

    // Guessed IDs & Cross-Org isolation across ALL Phase 8 endpoints -> 404/403
    const fakeUuid = '00000000-0000-4000-8000-000000009999';
    expect(
      (
        await request(app)
          .post(`/api/v1/notifications/${fakeUuid}/read`)
          .set('Cookie', acmeCookies.header)
          .set('X-CSRF-Token', acmeCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/notifications/${fakeUuid}/unread`)
          .set('Cookie', acmeCookies.header)
          .set('X-CSRF-Token', acmeCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/v1/notifications/${fakeUuid}`)
          .set('Cookie', acmeCookies.header)
          .set('X-CSRF-Token', acmeCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
      ).status
    ).toBe(404);
    expect(
      (await request(app).get(`/api/v1/agreements/${fakeUuid}/reminders`).set('Cookie', acmeCookies.header)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/v1/reminders/${fakeUuid}`)
          .set('Cookie', acmeCookies.header)
          .set('X-CSRF-Token', acmeCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
      ).status
    ).toBe(404);

    // Cross-org access to Acme member's notification & Acme agreement reminders by Globex -> 404
    expect(
      (
        await request(app)
          .post(`/api/v1/notifications/${memberNotif.id}/read`)
          .set('Cookie', globexCookies.header)
          .set('X-CSRF-Token', globexCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
      ).status
    ).toBe(404);

    // Role matrix: VIEWER blocked from reminder scheduling & org defaults update
    expect(
      (
        await request(app)
          .put(`/api/v1/organizations/${acmeOrgId}/reminder-defaults`)
          .set('Cookie', viewerCookies.header)
          .set('X-CSRF-Token', viewerCookies.csrfToken)
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({ maxDailyPerSigner: 1 })
      ).status
    ).toBe(403);

    const agForRbac = await createAgreement(acmeCookies, {
      title: 'CO5 Viewer Delete Reminder Check',
      parties: [{ name: 'P', email: 'co5-p@example.com', role: 'SIGNER' }],
    });
    const ownRem = await request(app)
      .post(`/api/v1/agreements/${agForRbac.id}/reminders`)
      .set('Cookie', acmeCookies.header)
      .set('X-CSRF-Token', acmeCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ recipientType: 'CREATOR', scheduledFor: new Date(Date.now() + 86400_000).toISOString() });
    expect(ownRem.status).toBe(201);

    const viewerCancel = await request(app)
      .delete(`/api/v1/reminders/${ownRem.body.data.id}`)
      .set('Cookie', viewerCookies.header)
      .set('X-CSRF-Token', viewerCookies.csrfToken)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(viewerCancel.status).toBe(403);
  });
});
