#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire('/app/server/package.json');
const { PrismaClient } = require('@prisma/client');
const IORedis = require('ioredis');
const { Queue } = require('bullmq');
const { S3Client, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { PDFDocument } = require('pdf-lib');

const TRAP_URL = process.env.TRAP_URL || 'http://net-trap:8765';
const OWNER_EMAIL = process.env.INITIAL_OWNER_EMAIL || 'ci-owner@example.com';

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readStreamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function main() {
  const prisma = new PrismaClient();
  const redis = new IORedis(process.env.REDIS_URL, {
    maxRetriesPerRequest: null,
  });
  const prefix = (process.env.REDIS_KEY_PREFIX || '').replace(/:+$/, '').trim();
  const queue = new Queue('pdf-generation-queue', {
    connection: redis,
    ...(prefix ? { prefix } : {}),
  });

  const s3Endpoint = `http://${process.env.STORAGE_ENDPOINT}:${process.env.STORAGE_PORT}`;
  const bucket = process.env.STORAGE_BUCKET;
  const s3 = new S3Client({
    endpoint: s3Endpoint,
    region: process.env.STORAGE_REGION || 'us-east-1',
    credentials: {
      accessKeyId: process.env.STORAGE_ACCESS_KEY,
      secretAccessKey: process.env.STORAGE_SECRET_KEY,
    },
    forcePathStyle: process.env.STORAGE_FORCE_PATH_STYLE !== 'false',
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  let agreementId = null;
  let documentStorageKey = null;

  try {
    const resetRes = await fetch(`${TRAP_URL}/reset`, { method: 'POST' });
    if (!resetRes.ok) {
      throw new Error(`Failed to reset net-trap at ${TRAP_URL}: HTTP ${resetRes.status}`);
    }

    const user = await prisma.user.findUnique({
      where: { email: OWNER_EMAIL.toLowerCase() },
      include: { memberships: { orderBy: { createdAt: 'asc' }, take: 1 } },
    });
    if (!user || !user.memberships[0]) {
      throw new Error(`Seeded owner user not found for ${OWNER_EMAIL}`);
    }

    const orgId = user.memberships[0].organizationId;
    let category = await prisma.agreementCategory.findFirst({
      where: { OR: [{ organizationId: orgId }, { isSystemDefault: true }] },
    });
    if (!category) {
      category = await prisma.agreementCategory.create({
        data: {
          organizationId: orgId,
          name: 'CI Verification',
          slug: `ci-verification-${Date.now()}`,
        },
      });
    }

    const versionId = crypto.randomUUID();
    const docId = crypto.randomUUID();
    const refNumber = `AG-CI-PDF-${Date.now()}`;
    const maliciousClause = [
      `Injection check: <script>fetch("${TRAP_URL}/xss-script")</script>`,
      `<img src="${TRAP_URL}/xss-img" alt="trap" />`,
      `<iframe src="${TRAP_URL}/xss-iframe"></iframe>`,
      `<link rel="stylesheet" href="${TRAP_URL}/xss-css" />`,
    ].join(' ');

    const snapshot = {
      title: 'CI Hardened Worker PDF Proof',
      description: 'Validates Chromium sandbox + seccomp + JS disabled + network trap zero hits',
      clauses: [
        {
          sectionNumber: '1.1',
          title: 'Malicious Clause Security Probe',
          content: maliciousClause,
          displayOrder: 1,
          isMandatory: true,
        },
      ],
      parties: [
        {
          id: crypto.randomUUID(),
          name: 'CI Probe Signer',
          email: 'probe-signer@example.com',
          role: 'SIGNER',
          signingSequence: 1,
        },
      ],
      paymentTerms: null,
    };
    const contentHash = crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');

    const agreement = await prisma.agreement.create({
      data: {
        organizationId: orgId,
        creatorId: user.id,
        categoryId: category.id,
        referenceNumber: refNumber,
        title: snapshot.title,
        description: snapshot.description,
        status: 'DRAFT',
        signingOrder: 'PARALLEL',
      },
    });
    agreementId = agreement.id;

    await prisma.agreementVersion.create({
      data: {
        id: versionId,
        agreementId: agreement.id,
        versionNumber: 1,
        content: snapshot,
        contentHash,
        createdBy: user.id,
      },
    });

    await prisma.agreementDocument.create({
      data: {
        id: docId,
        organizationId: orgId,
        agreementId: agreement.id,
        agreementVersionId: versionId,
        documentType: 'GENERATED_PDF',
        status: 'PENDING',
        requestedBy: user.id,
        templateVersion: 'v1',
      },
    });

    await queue.add('generate-agreement-pdf', {
      documentId: docId,
      organizationId: orgId,
      agreementId: agreement.id,
      agreementVersionId: versionId,
      requestedBy: user.id,
      templateVersion: 'v1',
    });

    let completedDoc = null;
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const row = await prisma.agreementDocument.findUnique({ where: { id: docId } });
      if (row?.status === 'READY') {
        completedDoc = row;
        break;
      }
      if (row?.status === 'FAILED') {
        throw new Error(`PDF worker marked document FAILED: ${JSON.stringify(row)}`);
      }
      await sleep(500);
    }

    if (!completedDoc) {
      const latest = await prisma.agreementDocument.findUnique({ where: { id: docId } });
      throw new Error(
        `Timed out after 60s waiting for pdf-worker READY state. Row: ${JSON.stringify(latest)}`,
      );
    }

    documentStorageKey = completedDoc.storageKey;
    const getRes = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: documentStorageKey }));
    const pdfBuffer = await readStreamToBuffer(getRes.Body);
    if (pdfBuffer.subarray(0, 5).toString('utf8') !== '%PDF-') {
      throw new Error('Downloaded worker artifact does not start with %PDF- magic bytes');
    }

    const computedSha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
    if (completedDoc.sha256 && completedDoc.sha256 !== computedSha256) {
      throw new Error(`SHA-256 mismatch: DB=${completedDoc.sha256}, S3=${computedSha256}`);
    }

    const pdfDoc = await PDFDocument.load(pdfBuffer);
    const pageCount = pdfDoc.getPageCount();

    const trapRes = await fetch(`${TRAP_URL}/count`);
    const trapData = await trapRes.json();
    if (trapData.count !== 0) {
      throw new Error(
        `Network isolation failure! net-trap recorded ${trapData.count} request(s) from Chromium: ${JSON.stringify(trapData.hits)}`,
      );
    }

    const result = {
      status: 'PASSED',
      referenceNumber: refNumber,
      bytes: pdfBuffer.length,
      pageCount,
      sha256: computedSha256,
      netTrapCount: trapData.count,
    };

    if (process.env.PDF_PROOF_OUT) {
      fs.writeFileSync(process.env.PDF_PROOF_OUT, JSON.stringify(result, null, 2));
    }
    console.log('[verify-pdf-queue]', JSON.stringify(result));
  } finally {
    if (documentStorageKey) {
      await s3
        .send(new DeleteObjectCommand({ Bucket: bucket, Key: documentStorageKey }))
        .catch(() => {});
    }
    if (agreementId) {
      await prisma.auditEvent.deleteMany({ where: { agreementId } }).catch(() => {});
      await prisma.agreementDocument.deleteMany({ where: { agreementId } }).catch(() => {});
      await prisma.agreementVersion.deleteMany({ where: { agreementId } }).catch(() => {});
      await prisma.agreement.delete({ where: { id: agreementId } }).catch(() => {});
    }
    await queue.close().catch(() => {});
    await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
  }
}

main().catch((err) => {
  console.error('[verify-pdf-queue] FAILED:', err);
  process.exit(1);
});
