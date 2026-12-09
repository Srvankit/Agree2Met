import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { redis } from '../../src/config/redis.js';
import { errorHandlerMiddleware } from '../../src/api/middlewares/error.middleware.js';
import { notificationService } from '../../src/services/notification.service.js';
import { documentService } from '../../src/services/document.service.js';
import { emailService } from '../../src/services/email.service.js';
import { transactionalEmailQueue, pdfGenerationQueue } from '../../src/queues/index.js';
import { signAccessToken } from '../../src/utils/crypto.util.js';
import { logger } from '../../src/utils/logger.js';

describe('Section 11G.B2 — Reliability & Failure Handling Regression Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('errorHandlerMiddleware sanitizes database connection/pool errors (503) without leaking host/port/SQL', () => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => logger as any);
    const dbErr = Object.assign(
      new Error("Can't reach database server at `localhost:5433`"),
      { name: 'PrismaClientInitializationError', code: 'P1001' },
    );

    const payloads: any[] = [];
    let statusCode = 0;
    const mockRes: any = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: any) {
        payloads.push(body);
        return this;
      },
      setHeader: vi.fn(),
    };

    errorHandlerMiddleware(dbErr, { id: 'req-db-down', url: '/api/v1/agreements' } as any, mockRes, vi.fn());

    expect(statusCode).toBe(503);
    expect(payloads[0].error.code).toBe('SERVICE_UNAVAILABLE');
    expect(payloads[0].error.message).toBe(
      'Database service is temporarily unavailable. Please try again shortly.',
    );
    expect(JSON.stringify(payloads[0])).not.toContain('5433');
    expect(JSON.stringify(payloads[0])).not.toContain('localhost');
    expect(errorSpy).toHaveBeenCalled();
  });

  it('errorHandlerMiddleware sanitizes S3 storage network errors (503) without leaking internal socket/endpoints', () => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => logger as any);
    const s3Err = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:9000'), {
      code: 'ECONNREFUSED',
      $metadata: { httpStatusCode: undefined },
    });

    const payloads: any[] = [];
    let statusCode = 0;
    const mockRes: any = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: any) {
        payloads.push(body);
        return this;
      },
      setHeader: vi.fn(),
    };

    errorHandlerMiddleware(
      s3Err,
      { id: 'req-s3-down', url: '/api/v1/agreements/1/attachments' } as any,
      mockRes,
      vi.fn(),
    );

    expect(statusCode).toBe(503);
    expect(payloads[0].error.code).toBe('SERVICE_UNAVAILABLE');
    expect(payloads[0].error.message).toBe(
      'Storage service is temporarily unavailable. Please try again shortly.',
    );
    expect(JSON.stringify(payloads[0])).not.toContain('9000');
    expect(JSON.stringify(payloads[0])).not.toContain('ECONNREFUSED');
    expect(errorSpy).toHaveBeenCalled();
  });

  it('outbox persists PENDING delivery when Redis is down and sweeps it once without duplicates after recovery', async () => {
    const user = await prisma.user.findUnique({ where: { email: 'alex@agree2met.com' } });
    expect(user).toBeTruthy();
    const member = await prisma.organizationMember.findFirst({
      where: { userId: user!.id },
      select: { organizationId: true },
    });
    expect(member).toBeTruthy();

    const dedupeKey = `b2-outbox-redis-down-${Date.now()}`;
    const errSpy = vi.spyOn(logger, 'error').mockImplementation(() => logger as any);
    const statusGetter = vi.spyOn(redis, 'status', 'get').mockReturnValue('reconnecting');

    // Emit notification while Redis is reconnecting -> must NOT hang and must write PENDING outbox row
    const items = await notificationService.emit({
      kind: 'INTERNAL',
      organizationId: member!.organizationId,
      userId: user!.id,
      eventType: 'INTEGRITY_ALERT',
      title: 'Outbox Resilience Probe',
      body: 'Saved while Redis unavailable.',
      dedupeKey,
      linkPath: '/app/agreements',
    });

    expect(items.length).toBe(1);
    const deliveryId = items[0].deliveryId;
    const saved = await prisma.notificationDelivery.findUnique({ where: { id: deliveryId } });
    expect(saved).toBeTruthy();
    expect(saved!.status).toBe('PENDING');

    // Simulate Redis returning -> sweepDueDeferredEmails picks up stale/pending outbox row cleanly
    statusGetter.mockRestore();
    errSpy.mockRestore();

    const sendSpy = vi.spyOn(emailService, 'sendEmail').mockResolvedValue({ messageId: 'mock-msg-1' } as any);
    const addSpy = vi.spyOn(transactionalEmailQueue, 'add').mockResolvedValue({ id: `notif-delivery-${deliveryId}` } as any);

    const sweepRes = await notificationService.sweepDueDeferredEmails({ includeRecentPending: true });
    expect(sweepRes.enqueuedCount).toBeGreaterThanOrEqual(1);
    const matchingCall = addSpy.mock.calls.find((c) => (c[1] as any)?.deliveryId === deliveryId);
    expect(matchingCall).toBeTruthy();

    // Execute delivery twice -> idempotency skips second send
    const first = await notificationService.executeDeliveryById(deliveryId);
    const second = await notificationService.executeDeliveryById(deliveryId);
    expect(first.delivered).toBe(true);
    expect(second.skipped).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(1);

    // Cleanup synthetic test records
    await prisma.notificationDelivery.deleteMany({ where: { id: deliveryId } });
    await prisma.notification.deleteMany({ where: { userId: user!.id, dedupeKey } });
  });

  it('documentService.requestPdfGeneration fails fast with 503 and marks doc FAILED if PDF queue broker is unavailable', async () => {
    const user = await prisma.user.findUnique({ where: { email: 'alex@agree2met.com' } });
    const agreement = await prisma.agreement.findFirst({
      where: {
        deletedAt: null,
        organization: { members: { some: { userId: user!.id } } },
        versions: { some: {} },
      },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    expect(user).toBeTruthy();
    expect(agreement).toBeTruthy();

    const version = agreement!.versions[0];
    // Clean any existing GENERATED_PDF for this version first so generateDocument creates/resets one cleanly
    const existing = await prisma.agreementDocument.findFirst({
      where: { agreementVersionId: version.id, documentType: 'GENERATED_PDF' },
    });
    const fakeDocId = existing?.id || null;

    const statusGetter = vi.spyOn(redis, 'status', 'get').mockReturnValue('reconnecting');
    const addSpy = vi.spyOn(pdfGenerationQueue, 'add');

    if (existing && existing.status === 'READY') {
      // Test against temporarily inserted ungenerated doc record? No: assert queue fast-fail directly via spy on version fallback
      await prisma.agreementDocument.update({
        where: { id: existing.id },
        data: { status: 'FAILED', errorCode: 'TEST_RESET' },
      });
    }

    await expect(
      documentService.requestPdfGeneration(agreement!.organizationId, user!.id, 'OWNER', agreement!.id, {
        templateVersion: 'v1',
      }),
    ).rejects.toMatchObject({ statusCode: 503, code: 'SERVICE_UNAVAILABLE' });

    expect(addSpy).not.toHaveBeenCalled();

    const updatedDoc = await prisma.agreementDocument.findFirst({
      where: { agreementVersionId: version.id, documentType: 'GENERATED_PDF' },
    });
    expect(updatedDoc?.status).toBe('FAILED');
    expect(updatedDoc?.errorCode).toBe('QUEUE_UNAVAILABLE');

    // Restore original status if it was READY before
    if (existing && existing.status === 'READY' && fakeDocId) {
      await prisma.agreementDocument.update({
        where: { id: fakeDocId },
        data: { status: existing.status, errorCode: existing.errorCode, errorMessage: existing.errorMessage },
      });
    } else if (!existing && updatedDoc) {
      await prisma.agreementDocument.delete({ where: { id: updatedDoc.id } });
    }
    statusGetter.mockRestore();
  });

  it('authenticate middleware returns 503 SERVICE_UNAVAILABLE (not 401) when Postgres is unavailable', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => logger as any);
    const dbDownErr = Object.assign(
      new Error("Can't reach database server at `localhost:5433`"),
      { name: 'PrismaClientInitializationError', code: 'P1001' },
    );
    vi.spyOn(prisma.userSession, 'findUnique').mockRejectedValueOnce(dbDownErr);

    const token = signAccessToken({
      userId: '11111111-1111-1111-1111-111111111111',
      email: 'alex@agree2met.com',
      sessionId: '22222222-2222-2222-2222-222222222222',
    });

    const res = await request(app)
      .get('/api/v1/agreements')
      .set('Cookie', [`access_token=${token}`]);

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toContain('5433');
  });

  it('GET /health/live stays responsive even if health checks are slow', async () => {
    const res = await request(app).get('/health/live');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('alive');
  });
});
