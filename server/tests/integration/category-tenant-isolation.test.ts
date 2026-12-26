import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { agreementService } from '../../src/services/agreement.service.js';
import { versionOpsService } from '../../src/services/version-ops.service.js';
import { NotFoundError } from '../../src/errors/app-error.js';
import {
  addMemberToOrganization,
  createTestAgreement,
  createTestTenantUser,
  uniqueEmail,
} from '../helpers/factories.js';
import { deleteTestAgreementsByIds } from '../helpers/poll.js';

interface Actor {
  cookieHeader: string;
  csrfToken: string;
  userId: string;
  orgId: string;
}

async function login(email: string, password: string, orgId: string): Promise<Actor> {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ email, password });

  expect(res.status, `Login failed for ${email}`).toBe(200);
  const rawCookies: string[] = Array.isArray(res.headers['set-cookie'])
    ? res.headers['set-cookie']
    : res.headers['set-cookie']
      ? [String(res.headers['set-cookie'])]
      : [];

  const cookieParts: string[] = [];
  let csrfToken = '';
  for (const c of rawCookies) {
    const kv = c.split(';')[0];
    const eq = kv.indexOf('=');
    const name = kv.slice(0, eq).trim();
    const val = kv.slice(eq + 1);
    if (name === 'csrf_token') csrfToken = val;
    cookieParts.push(`${name}=${val}`);
  }

  return {
    cookieHeader: cookieParts.join('; '),
    csrfToken,
    userId: res.body.data.user.id,
    orgId,
  };
}

function send(
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  url: string,
  actor: Actor | null,
  opts?: { body?: Record<string, unknown>; orgHeader?: string },
) {
  let req = request(app)[method](url).set('X-Requested-With', 'XMLHttpRequest');
  if (actor) {
    req = req.set('Cookie', actor.cookieHeader);
    req = req.set('X-Organization-ID', opts?.orgHeader ?? actor.orgId);
    if (method !== 'get') {
      req = req.set('X-CSRF-Token', actor.csrfToken);
    }
  }
  if (opts?.body) {
    req = req.send(opts.body);
  }
  return req;
}

describe('RC-1 — Category & Starter Clause Tenant Isolation and Authorization', () => {
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const categoryIds: string[] = [];
  const agreementIds: string[] = [];

  let orgAId: string;
  let orgBId: string;
  let ownerA: Actor;
  let memberA: Actor;
  let viewerA: Actor;
  let ownerB: Actor;

  let catAId: string;
  let catBId: string;
  let systemCatId: string;
  let createdSystemCat = false;
  let draftAId: string;

  const secretClauseA = `CONFIDENTIAL_ORG_A_CLAUSE_${crypto.randomUUID()}`;
  const secretClauseB = `CONFIDENTIAL_ORG_B_CLAUSE_${crypto.randomUUID()}`;
  const nonExistentUuid = '00000000-0000-4000-8000-000000000099';

  beforeAll(async () => {
    const tenantA = await createTestTenantUser({ firstName: 'Owner', lastName: 'Alpha' });
    const tenantB = await createTestTenantUser({ firstName: 'Owner', lastName: 'Beta' });
    orgAId = tenantA.organization.id;
    orgBId = tenantB.organization.id;
    orgIds.push(orgAId, orgBId);
    userIds.push(tenantA.user.id, tenantB.user.id);

    ownerA = await login(tenantA.user.email, tenantA.password, orgAId);
    ownerB = await login(tenantB.user.email, tenantB.password, orgBId);

    const memberAUser = await addMemberToOrganization(orgAId, 'MEMBER', {
      email: uniqueEmail('cat-member-a'),
    });
    const viewerAUser = await addMemberToOrganization(orgAId, 'VIEWER', {
      email: uniqueEmail('cat-viewer-a'),
    });
    userIds.push(memberAUser.user.id, viewerAUser.user.id);
    memberA = await login(memberAUser.user.email, memberAUser.password, orgAId);
    viewerA = await login(viewerAUser.user.email, viewerAUser.password, orgAId);

    // Ensure a global system category exists in isolated test DB
    let sysCat = await prisma.agreementCategory.findFirst({
      where: { organizationId: null, isSystemDefault: true },
    });
    if (!sysCat) {
      sysCat = await prisma.agreementCategory.create({
        data: {
          organizationId: null,
          name: 'System Test NDA',
          slug: `sys-test-nda-${Date.now()}`,
          isSystemDefault: true,
        },
      });
      createdSystemCat = true;
      categoryIds.push(sysCat.id);
    }
    systemCatId = sysCat.id;

    // Create Org A private category + confidential starter clause
    const catA = await prisma.agreementCategory.create({
      data: {
        organizationId: orgAId,
        name: 'Org A Private Category',
        slug: `org-a-priv-${Date.now()}`,
        isSystemDefault: false,
      },
    });
    catAId = catA.id;
    categoryIds.push(catAId);

    await prisma.agreementCategoryClause.create({
      data: {
        categoryId: catAId,
        sectionNumber: '1.0',
        title: 'Org A Proprietary Clause',
        content: `<p>${secretClauseA}</p>`,
        isMandatory: true,
        displayOrder: 1,
      },
    });

    // Create Org B private category + confidential starter clause
    const catB = await prisma.agreementCategory.create({
      data: {
        organizationId: orgBId,
        name: 'Org B Private Category',
        slug: `org-b-priv-${Date.now()}`,
        isSystemDefault: false,
      },
    });
    catBId = catB.id;
    categoryIds.push(catBId);

    await prisma.agreementCategoryClause.create({
      data: {
        categoryId: catBId,
        sectionNumber: '1.0',
        title: 'Org B Proprietary Clause',
        content: `<p>${secretClauseB}</p>`,
        isMandatory: true,
        displayOrder: 1,
      },
    });

    // Create an editable Org A draft for PUT / PATCH category-assignment checks
    const draftA = await createTestAgreement({
      organizationId: orgAId,
      creatorId: ownerA.userId,
      categoryId: catAId,
      title: 'Org A Isolation Draft',
      status: 'DRAFT',
    });
    draftAId = draftA.id;
    agreementIds.push(draftAId);
  });

  afterAll(async () => {
    await deleteTestAgreementsByIds(agreementIds);
    await prisma.agreementCategoryClause.deleteMany({
      where: { categoryId: { in: categoryIds } },
    });
    await prisma.agreementCategory.deleteMany({
      where: {
        id: { in: categoryIds },
        ...(createdSystemCat ? {} : { isSystemDefault: false }),
      },
    });
    await prisma.organizationMember.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.userSession.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.userProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  });

  it('allows Org A and Org B to read their own private category starter clauses', async () => {
    const resA = await send('get', `/api/v1/categories/${catAId}/template-clauses`, ownerA);
    expect(resA.status).toBe(200);
    expect(JSON.stringify(resA.body)).toContain(secretClauseA);
    expect(JSON.stringify(resA.body)).not.toContain(secretClauseB);

    const resAliasA = await send('get', `/api/v1/agreement-categories/${catAId}/template-clauses`, viewerA);
    expect(resAliasA.status).toBe(200);
    expect(JSON.stringify(resAliasA.body)).toContain(secretClauseA);

    const resB = await send('get', `/api/v1/categories/${catBId}/template-clauses`, ownerB);
    expect(resB.status).toBe(200);
    expect(JSON.stringify(resB.body)).toContain(secretClauseB);
    expect(JSON.stringify(resB.body)).not.toContain(secretClauseA);
  });

  it('blocks cross-tenant reads of private starter clauses on both router mounts without leaking data', async () => {
    for (const base of ['/api/v1/categories', '/api/v1/agreement-categories']) {
      const aReadsB = await send('get', `${base}/${catBId}/template-clauses`, ownerA);
      expect(aReadsB.status).toBe(404);
      expect(JSON.stringify(aReadsB.body)).not.toContain(secretClauseB);
      expect(aReadsB.body.error?.message).toBe('Category not found.');

      const bReadsA = await send('get', `${base}/${catAId}/template-clauses`, ownerB);
      expect(bReadsA.status).toBe(404);
      expect(JSON.stringify(bReadsA.body)).not.toContain(secretClauseA);
      expect(bReadsA.body.error?.message).toBe('Category not found.');
    }
  });

  it('rejects client-spoofed X-Organization-ID header with 403 ORGANIZATION_ACCESS_DENIED', async () => {
    const spoofed = await send('get', `/api/v1/categories/${catBId}/template-clauses`, ownerA, {
      orgHeader: orgBId,
    });
    expect(spoofed.status).toBe(403);
    expect(spoofed.body.error?.code).toBe('ORGANIZATION_ACCESS_DENIED');
    expect(JSON.stringify(spoofed.body)).not.toContain(secretClauseB);
  });

  it('returns identical 404 for nonexistent and cross-tenant categories and 422 VALIDATION_ERROR for invalid UUIDs', async () => {
    const missing = await send('get', `/api/v1/categories/${nonExistentUuid}/template-clauses`, ownerA);
    const crossTenant = await send('get', `/api/v1/categories/${catBId}/template-clauses`, ownerA);
    expect(missing.status).toBe(404);
    expect(crossTenant.status).toBe(404);
    expect(missing.body.error?.code).toBe(crossTenant.body.error?.code);
    expect(missing.body.error?.message).toBe(crossTenant.body.error?.message);

    for (const [method, url] of [
      ['get', '/api/v1/categories/not-a-uuid/template-clauses'],
      ['post', '/api/v1/categories/not-a-uuid/template-clauses'],
      ['put', '/api/v1/categories/not-a-uuid'],
      ['delete', '/api/v1/categories/not-a-uuid'],
    ] as const) {
      const malformed = await send(method, url, ownerA, { body: method === 'post' ? { title: 'x', content: 'y' } : {} });
      expect(malformed.status).toBe(422);
      expect(malformed.body.error?.code).toBe('VALIDATION_ERROR');
    }
  });

  it('rejects unauthenticated requests with 401 and enforces role checks on mutations', async () => {
    expect((await send('get', `/api/v1/categories/${catAId}/template-clauses`, null)).status).toBe(401);
    expect((await send('post', `/api/v1/categories/${catAId}/template-clauses`, null)).status).toBe(401);

    for (const actor of [viewerA, memberA]) {
      const addClause = await send('post', `/api/v1/categories/${catAId}/template-clauses`, actor, {
        body: { title: 'Forbidden', content: 'No permission' },
      });
      expect(addClause.status).toBe(403);

      const updateCat = await send('put', `/api/v1/categories/${catAId}`, actor, {
        body: { name: 'Unauthorized Rename' },
      });
      expect(updateCat.status).toBe(403);

      const deleteCat = await send('delete', `/api/v1/categories/${catAId}`, actor);
      expect(deleteCat.status).toBe(403);
    }
  });

  it('returns 404 (not 403 existence oracle) on cross-tenant category write/delete/clause-create', async () => {
    const addClause = await send('post', `/api/v1/categories/${catBId}/template-clauses`, ownerA, {
      body: { title: 'Injected', content: 'Should fail' },
    });
    expect(addClause.status).toBe(404);
    expect(addClause.body.error?.message).toBe('Category not found.');

    const updateCat = await send('put', `/api/v1/categories/${catBId}`, ownerA, {
      body: { name: 'Hijacked' },
    });
    expect(updateCat.status).toBe(404);

    const deleteCat = await send('delete', `/api/v1/categories/${catBId}`, ownerA);
    expect(deleteCat.status).toBe(404);
  });

  it('keeps global system default categories readable across tenants while forbidding mutations', async () => {
    expect((await send('get', `/api/v1/categories/${systemCatId}/template-clauses`, ownerA)).status).toBe(200);
    expect((await send('get', `/api/v1/categories/${systemCatId}/template-clauses`, ownerB)).status).toBe(200);

    expect(
      (
        await send('post', `/api/v1/categories/${systemCatId}/template-clauses`, ownerA, {
          body: { title: 'Mutate Sys', content: 'Denied' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await send('put', `/api/v1/categories/${systemCatId}`, ownerA, { body: { name: 'Mutate' } })).status,
    ).toBe(403);
    expect((await send('delete', `/api/v1/categories/${systemCatId}`, ownerA)).status).toBe(403);
  });

  it('rejects assigning another organization private categoryId during agreement create, update, and autosave', async () => {
    const createRes = await send('post', '/api/v1/agreements', ownerA, {
      body: { title: 'Cross-Tenant Cat Draft', categoryId: catBId },
    });
    expect(createRes.status).toBe(404);

    const updateRes = await send('put', `/api/v1/agreements/${draftAId}`, ownerA, {
      body: {
        expectedRowVersion: 1,
        title: 'Cross-Tenant Cat Update',
        categoryId: catBId,
      },
    });
    expect(updateRes.status).toBe(404);

    const autosaveRes = await send('patch', `/api/v1/agreements/${draftAId}/autosave`, ownerA, {
      body: {
        expectedRowVersion: 1,
        categoryId: catBId,
      },
    });
    expect(autosaveRes.status).toBe(404);

    // Valid system category assignment continues to work
    const validCreate = await send('post', '/api/v1/agreements', ownerA, {
      body: { title: 'System Cat Valid Draft', categoryId: systemCatId },
    });
    expect(validCreate.status).toBe(201);
    agreementIds.push(validCreate.body.data.id);
  });

  it('enforces tenant isolation on direct agreementService.getCategoryTemplateClauses calls', async () => {
    const own = await agreementService.getCategoryTemplateClauses(orgAId, catAId);
    expect(own.length).toBe(1);
    expect(own[0].content).toContain(secretClauseA);

    const sys = await agreementService.getCategoryTemplateClauses(orgAId, systemCatId);
    expect(Array.isArray(sys)).toBe(true);

    await expect(agreementService.getCategoryTemplateClauses(orgAId, catBId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(agreementService.getCategoryTemplateClauses('', catAId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('prevents restoreVersionAsDraft from attaching another organization private categoryId from snapshot', async () => {
    await prisma.agreementVersion.upsert({
      where: { uq_agreement_version: { agreementId: draftAId, versionNumber: 1 } },
      update: {
        content: {
          title: 'Snapshot With Foreign Category',
          categoryId: catBId,
          signingOrder: 'PARALLEL',
          parties: [],
          clauses: [],
        },
      },
      create: {
        agreementId: draftAId,
        versionNumber: 1,
        contentHash: crypto.randomBytes(32).toString('hex'),
        createdBy: ownerA.userId,
        content: {
          title: 'Snapshot With Foreign Category',
          categoryId: catBId,
          signingOrder: 'PARALLEL',
          parties: [],
          clauses: [],
        },
      },
    });

    const restored = await versionOpsService.restoreVersionAsNewDraft(
      orgAId,
      ownerA.userId,
      'OWNER',
      'Owner Alpha',
      'owner@a.test',
      draftAId,
      1,
    );
    const restoredId = (restored.agreement as { id: string; categoryId: string }).id;
    agreementIds.push(restoredId);
    expect((restored.agreement as { id: string; categoryId: string }).categoryId).toBe(catAId);
    expect((restored.agreement as { id: string; categoryId: string }).categoryId).not.toBe(catBId);
  });
});
