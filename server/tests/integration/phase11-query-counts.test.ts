import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { agreementService } from '../../src/services/agreement.service.js';
import { createTestTenantUser, uniqueEmail } from '../helpers/factories.js';
import { deleteTestAgreementsByIds } from '../helpers/poll.js';

describe('Section 11D.3 — Database Query-Count & Zero N+1 Assertions', () => {
  let orgId = '';
  let userId = '';
  let cookieHeader = '';
  let csrfToken = '';
  let smallAgId = '';
  let largeAgId = '';
  const createdAgIds: string[] = [];

  let activeCounter: { count: number } | null = null;

  beforeAll(async () => {
    (prisma as any).$on('query', () => {
      if (activeCounter) {
        activeCounter.count += 1;
      }
    });

    const tenant = await createTestTenantUser({ firstName: 'Query', lastName: 'Counter' });
    orgId = tenant.organization.id;
    userId = tenant.user.id;

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: tenant.user.email, password: tenant.password });
    expect(loginRes.status).toBe(200);
    const rawCookies: string[] = Array.isArray(loginRes.headers['set-cookie'])
      ? loginRes.headers['set-cookie']
      : [String(loginRes.headers['set-cookie'])];
    cookieHeader = rawCookies.map((c) => c.split(';')[0]).join('; ');
    const csrfLine = rawCookies.find((c) => c.startsWith('csrf_token='));
    csrfToken = csrfLine ? csrfLine.split(';')[0].split('=')[1] : '';

    const cat = await prisma.agreementCategory.findFirstOrThrow({
      where: { organizationId: null, isSystemDefault: true },
    });

    // Small agreement (1 party, 1 clause)
    const smallRes = await agreementService.createAgreement(orgId, userId, 'OWNER', tenant.user.fullName, tenant.user.email, {
      title: 'N+1 Small Agreement',
      categoryId: cat.id,
      signingOrder: 'PARALLEL',
      clauses: [{
        sectionNumber: '1.0',
        title: 'C1',
        content: '<p>C1</p>',
        isStandardClause: false,
        isMandatory: false,
        displayOrder: 1,
      }],
      parties: [{
        name: 'P1',
        email: uniqueEmail('p1'),
        role: 'SIGNER',
        partyType: 'COUNTERPARTY',
        signingSequence: 1,
      }],
    });
    smallAgId = (smallRes.agreement as any).id;
    createdAgIds.push(smallAgId);

    // Rich agreement (10 parties, 10 clauses) + 8 extra agreements for list scaling
    const largeRes = await agreementService.createAgreement(orgId, userId, 'OWNER', tenant.user.fullName, tenant.user.email, {
      title: 'N+1 Rich Agreement',
      categoryId: cat.id,
      signingOrder: 'PARALLEL',
      clauses: Array.from({ length: 10 }, (_, i) => ({
        sectionNumber: `${i + 1}.0`,
        title: `Clause ${i + 1}`,
        content: `<p>Body ${i + 1}</p>`,
        isStandardClause: false,
        isMandatory: false,
        displayOrder: i + 1,
      })),
      parties: Array.from({ length: 10 }, (_, i) => ({
        name: `Party ${i + 1}`,
        email: uniqueEmail(`rich-p${i + 1}`),
        role: 'SIGNER',
        partyType: 'COUNTERPARTY',
        signingSequence: 1,
      })),
    });
    largeAgId = (largeRes.agreement as any).id;
    createdAgIds.push(largeAgId);

    for (let i = 0; i < 8; i++) {
      const extra = await agreementService.createAgreement(orgId, userId, 'OWNER', tenant.user.fullName, tenant.user.email, {
        title: `N+1 Extra Agreement ${i + 1}`,
        categoryId: cat.id,
        signingOrder: 'PARALLEL',
        clauses: [{
          sectionNumber: '1.0',
          title: 'Scope',
          content: '<p>Body</p>',
          isStandardClause: false,
          isMandatory: false,
          displayOrder: 1,
        }],
        parties: [{
          name: `Extra ${i}`,
          email: uniqueEmail(`ex${i}`),
          role: 'SIGNER',
          partyType: 'COUNTERPARTY',
          signingSequence: 1,
        }],
      });
      createdAgIds.push((extra.agreement as any).id);
    }
  });

  afterAll(async () => {
    await deleteTestAgreementsByIds(createdAgIds);
    if (orgId) {
      await prisma.notification.deleteMany({ where: { organizationId: orgId } });
      await prisma.organizationMember.deleteMany({ where: { organizationId: orgId } });
      await prisma.organization.deleteMany({ where: { id: orgId } });
    }
    if (userId) {
      await prisma.userSession.deleteMany({ where: { userId } });
      await prisma.userProfile.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  });

  async function measureQueries(fn: () => Promise<request.Response>) {
    const counter = { count: 0 };
    activeCounter = counter;
    try {
      const res = await fn();
      return { res, queryCount: counter.count };
    } finally {
      activeCounter = null;
    }
  }

  it('agreements list endpoint executes constant bounded queries regardless of row count (no N+1)', async () => {
    const page1 = await measureQueries(() =>
      request(app).get('/api/v1/agreements?page=1&limit=1').set('Cookie', cookieHeader).set('X-Organization-ID', orgId),
    );
    expect(page1.res.status).toBe(200);
    expect(page1.res.body.data).toHaveLength(1);

    const page10 = await measureQueries(() =>
      request(app).get('/api/v1/agreements?page=1&limit=10').set('Cookie', cookieHeader).set('X-Organization-ID', orgId),
    );
    expect(page10.res.status).toBe(200);
    expect(page10.res.body.data).toHaveLength(10);

    // 10 rows MUST execute the exact same number of SQL queries as 1 row (zero N+1)
    expect(page10.queryCount).toBe(page1.queryCount);
    expect(page10.queryCount).toBeLessThanOrEqual(12);
  });

  it('agreement detail endpoint executes constant bounded queries regardless of nested parties/clauses (no N+1)', async () => {
    const small = await measureQueries(() =>
      request(app).get(`/api/v1/agreements/${smallAgId}`).set('Cookie', cookieHeader).set('X-Organization-ID', orgId),
    );
    expect(small.res.status).toBe(200);

    const large = await measureQueries(() =>
      request(app).get(`/api/v1/agreements/${largeAgId}`).set('Cookie', cookieHeader).set('X-Organization-ID', orgId),
    );
    expect(large.res.status).toBe(200);
    expect(large.res.body.data.parties).toHaveLength(10);
    expect(large.res.body.data.clauses).toHaveLength(10);

    // 10 parties + 10 clauses MUST execute the exact same query count as 1 party + 1 clause
    expect(large.queryCount).toBe(small.queryCount);
    expect(large.queryCount).toBeLessThanOrEqual(20);
  });

  it('dashboard stats, analytics overview, and notification endpoints stay strictly bounded in query count', async () => {
    const dash = await measureQueries(() =>
      request(app).get('/api/v1/dashboard/stats').set('Cookie', cookieHeader).set('X-Organization-ID', orgId),
    );
    expect(dash.res.status).toBe(200);
    expect(dash.queryCount).toBeLessThanOrEqual(6);

    const analytics = await measureQueries(() =>
      request(app).get('/api/v1/analytics/overview').set('Cookie', cookieHeader).set('X-Organization-ID', orgId),
    );
    expect(analytics.res.status).toBe(200);
    expect(analytics.queryCount).toBeLessThanOrEqual(11);

    const notifs = await measureQueries(() =>
      request(app).get('/api/v1/notifications?page=1&limit=20').set('Cookie', cookieHeader).set('X-Organization-ID', orgId),
    );
    expect(notifs.res.status).toBe(200);
    expect(notifs.queryCount).toBeLessThanOrEqual(8);

    const unread = await measureQueries(() =>
      request(app).get('/api/v1/notifications/unread-count').set('Cookie', cookieHeader).set('X-Organization-ID', orgId),
    );
    expect(unread.res.status).toBe(200);
    expect(unread.queryCount).toBeLessThanOrEqual(7);
  });

  it('serializes concurrent attachment uploads on the same agreement without PostgreSQL 40P01 deadlocks (regression)', async () => {
    const uploads = Array.from({ length: 5 }, (_, i) =>
      request(app)
        .post(`/api/v1/agreements/${smallAgId}/attachments`)
        .set('Cookie', cookieHeader)
        .set('X-CSRF-Token', csrfToken)
        .set('X-Organization-ID', orgId)
        .set('X-Requested-With', 'XMLHttpRequest')
        .attach('file', Buffer.from(`%PDF-1.4\n% concurrent-${i}-${Date.now()}\n%%EOF\n`), {
          filename: `concurrent-${i}.pdf`,
          contentType: 'application/pdf',
        }),
    );
    const responses = await Promise.all(uploads);
    expect(responses.every((r) => r.status === 201)).toBe(true);
  });

  it('allocates unique sequential reference numbers under concurrent agreement creates without row-lock stalls (regression)', async () => {
    const creates = Array.from({ length: 8 }, (_, i) =>
      request(app)
        .post('/api/v1/agreements')
        .set('Cookie', cookieHeader)
        .set('X-CSRF-Token', csrfToken)
        .set('X-Organization-ID', orgId)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: `Concurrent Create ${i}`,
          signingOrder: 'PARALLEL',
          parties: [{ name: 'Signer', email: `csig-${i}@example.test`, role: 'SIGNER' }],
          clauses: [{ sectionNumber: '1.0', title: 'Scope', content: '<p>Text</p>' }],
        }),
    );

    const resList = await Promise.all(creates);
    expect(resList.every((r) => r.status === 201)).toBe(true);

    const refs = resList.map((r) => r.body.data.referenceNumber as string);
    expect(new Set(refs).size).toBe(8);
    resList.forEach((r) => createdAgIds.push(r.body.data.id));
  });
});
