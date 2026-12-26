/**
 * Section 11D.2 — Concurrency, Queue, Upload, Reminder, Fan-Out & Scale Benchmarks
 * Runs ONLY against the isolated test stack (guarded by assertIsolatedTestEnvironment).
 */
import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { execSync, spawn } from 'node:child_process';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.test') });
assertIsolatedTestEnvironment('bench-scenarios', {
  NODE_ENV: process.env.NODE_ENV || 'test',
  DATABASE_URL: process.env.DATABASE_URL,
  REDIS_URL: process.env.REDIS_URL,
  REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX,
  STORAGE_BUCKET: process.env.STORAGE_BUCKET,
});

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function countChromiumProcesses(): number {
  try {
    if (process.platform === 'win32') {
      const out = execSync('tasklist /FI "IMAGENAME eq chrome.exe" /FO CSV /NH', { encoding: 'utf8' });
      return out
        .split(/\r?\n/)
        .filter((l) => l.toLowerCase().includes('chrome.exe')).length;
    }
    const out = execSync('pgrep -f chromium || true', { encoding: 'utf8' });
    return out.split(/\r?\n/).filter(Boolean).length;
  } catch {
    return -1;
  }
}

async function main() {
  const { app } = await import('../../src/app.js');
  const { prisma } = await import('../../src/config/db.js');
  const { authService } = await import('../../src/services/auth.service.js');
  const { reminderService } = await import('../../src/services/reminder.service.js');
  const { notificationService } = await import('../../src/services/notification.service.js');
  const { storageService } = await import('../../src/services/storage.service.js');
  const { pdfGenerationQueue, transactionalEmailQueue } = await import(
    '../../src/queues/index.js'
  );
  const { createPdfWorker } = await import('../../src/workers/pdf.worker.js');
  const { emailService } = await import('../../src/services/email.service.js');

  // Spawn an isolated API child process directly via node + tsx for accurate server-only RSS measurement
  const uploadPort = 5059;
  const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
  const apiChild = spawn(process.execPath, [tsxCli, 'src/server.ts'], {
    cwd: process.cwd(),
    shell: false,
    stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(uploadPort), RATE_LIMIT_MAX: '5000' },
  });
  let serverPid = apiChild.pid || 0;
  let apiHealthy = false;
  for (let i = 0; i < 40; i++) {
    try {
      const h = await fetch(`http://127.0.0.1:${uploadPort}/api/v1/health`);
      if (h.status === 200) {
        apiHealthy = true;
        break;
      }
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!apiHealthy) {
    throw new Error('Isolated API child for upload RSS measurement failed to become healthy');
  }
  if (process.platform === 'win32' && apiChild.pid) {
    try {
      const childOut = execSync(
        `powershell -NoProfile -Command "(Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${apiChild.pid}').ProcessId"`,
        { encoding: 'utf8' },
      ).trim();
      const parsed = Number(childOut.split(/\s+/)[0]);
      if (parsed > 0) serverPid = parsed;
    } catch {
      // fallback to apiChild.pid
    }
  }

  function getProcessRssMB(pid: number): number {
    try {
      if (process.platform === 'win32') {
        const out = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, { encoding: 'utf8' });
        const m = out.match(/"([\d,]+)\s*K"/i);
        if (m) return Math.round(Number(m[1].replace(/,/g, '')) / 1024);
      }
    } catch {
      // ignore
    }
    return 0;
  }

  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const perfOrg = await prisma.organization.findFirstOrThrow({ where: { slug: 'perf-corp' } });
  const perfUser = await prisma.user.findUniqueOrThrow({ where: { email: 'perf@agree2met.com' } });
  const cat = await prisma.agreementCategory.findFirstOrThrow({ where: { organizationId: null } });

  const loginRes = await authService.login({ email: 'perf@agree2met.com', password: 'Demo@1234' });
  const cookieHeader = `access_token=${loginRes.accessToken}; csrf_token=${loginRes.csrfToken}`;
  const authHeaders = {
    Cookie: cookieHeader,
    'X-CSRF-Token': loginRes.csrfToken,
    'X-Requested-With': 'XMLHttpRequest',
    'X-Organization-ID': perfOrg.id,
    'Content-Type': 'application/json',
  };

  const cleanupAgIds: string[] = [];
  const results: Record<string, any> = {};

  try {
    // 1. Signing Concurrency: 20 simultaneous signers across 10 agreements
    console.log('\n[1/6] Running Signing Concurrency (20 simultaneous signers across 10 agreements)...');
    const concAgIds: string[] = [];
    const signerPairs: Array<{ agId: string; tok1: string; tok2: string }> = [];

    for (let i = 0; i < 10; i++) {
      const agId = crypto.randomUUID();
      const verId = crypto.randomUUID();
      const p1Id = crypto.randomUUID();
      const p2Id = crypto.randomUUID();
      const tok1 = `conc-${i}-1-${crypto.randomBytes(8).toString('hex')}`;
      const tok2 = `conc-${i}-2-${crypto.randomBytes(8).toString('hex')}`;
      const content = { title: `Conc Sign #${i}`, clauses: [], parties: [] };
      const contentHash = crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex');

      await prisma.agreement.create({
        data: {
          id: agId,
          referenceNumber: `CONC-${Date.now()}-${i}`,
          organizationId: perfOrg.id,
          creatorId: perfUser.id,
          categoryId: cat.id,
          title: `Conc Sign #${i}`,
          status: 'AWAITING_SIGNATURES',
          signingOrder: 'PARALLEL',
          totalSignersCount: 2,
          completedSignersCount: 0,
        },
      });
      await prisma.agreementVersion.create({
        data: { id: verId, agreementId: agId, versionNumber: 1, content, contentHash, createdBy: perfUser.id },
      });
      await prisma.agreementParty.createMany({
        data: [
          { id: p1Id, agreementId: agId, name: `C1-${i}`, email: `c1-${i}@example.test`, role: 'SIGNER', status: 'CONSENTED' },
          { id: p2Id, agreementId: agId, name: `C2-${i}`, email: `c2-${i}@example.test`, role: 'SIGNER', status: 'CONSENTED' },
        ],
      });
      await prisma.signatureRequest.createMany({
        data: [
          {
            organizationId: perfOrg.id,
            agreementId: agId,
            agreementPartyId: p1Id,
            agreementVersionId: verId,
            role: 'SIGNER',
            status: 'CONSENTED',
            consentedAt: new Date(),
            invitationTokenHash: crypto.createHash('sha256').update(tok1).digest('hex'),
            tokenExpiresAt: new Date(Date.now() + 86_400_000),
          },
          {
            organizationId: perfOrg.id,
            agreementId: agId,
            agreementPartyId: p2Id,
            agreementVersionId: verId,
            role: 'SIGNER',
            status: 'CONSENTED',
            consentedAt: new Date(),
            invitationTokenHash: crypto.createHash('sha256').update(tok2).digest('hex'),
            tokenExpiresAt: new Date(Date.now() + 86_400_000),
          },
        ],
      });
      concAgIds.push(agId);
      cleanupAgIds.push(agId);
      signerPairs.push({ agId, tok1, tok2 });
    }

    const tSign0 = performance.now();
    const allSignCalls = signerPairs.flatMap((pair, idx) => [
      fetch(`${baseUrl}/signing/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ token: pair.tok1, signatureType: 'TYPED', typedName: `Signer One ${idx}` }),
      }),
      fetch(`${baseUrl}/signing/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ token: pair.tok2, signatureType: 'TYPED', typedName: `Signer Two ${idx}` }),
      }),
    ]);
    const signResponses = await Promise.all(allSignCalls);
    const signElapsedMs = Math.round(performance.now() - tSign0);
    const signStatuses = signResponses.map((r) => r.status);
    const completedAgs = await prisma.agreement.count({
      where: { id: { in: concAgIds }, status: 'COMPLETED' },
    });
    const sigCount = await prisma.signature.count({ where: { agreementId: { in: concAgIds } } });
    const completionAudits = await prisma.auditEvent.count({
      where: { agreementId: { in: concAgIds }, eventType: 'AGREEMENT_COMPLETED' },
    });

    results.signingConcurrency = {
      requests: 20,
      allHttp200: signStatuses.every((s) => s === 200),
      completedAgreements: completedAgs,
      totalSignaturesPersisted: sigCount,
      completionAuditEvents: completionAudits,
      doubleCompletions: completionAudits - 10,
      elapsedMs: signElapsedMs,
    };
    console.log('Signing Concurrency:', results.signingConcurrency);

    // 2. 10 MB Concurrent Uploads (10 at once): bounded memory
    console.log('\n[2/6] Running 10x 10 MB Concurrent Uploads...');
    const uploadAgId = crypto.randomUUID();
    await prisma.agreement.create({
      data: {
        id: uploadAgId,
        referenceNumber: `UPL-${Date.now()}`,
        organizationId: perfOrg.id,
        creatorId: perfUser.id,
        categoryId: cat.id,
        title: '10MB Concurrent Upload Target',
        status: 'DRAFT',
      },
    });
    cleanupAgIds.push(uploadAgId);

    const basePdfHead = Buffer.from('%PDF-1.4\n1 0 obj<< /Type /Catalog >>endobj\n% ');
    const basePdfTail = Buffer.from('\ntrailer<<>>\n%%EOF\n');
    const padSize = 9 * 1024 * 1024 + 512 * 1024;
    const sharedPad = Buffer.alloc(padSize, 0x41);

    const rssBeforeUploadMB = serverPid ? getProcessRssMB(serverPid) : Math.round(process.memoryUsage().rss / 1024 / 1024);
    let peakRssUploadMB = rssBeforeUploadMB;
    const rssSampler = setInterval(() => {
      const m = serverPid ? getProcessRssMB(serverPid) : Math.round(process.memoryUsage().rss / 1024 / 1024);
      if (m > peakRssUploadMB) peakRssUploadMB = m;
    }, 200);

    const tUp0 = performance.now();
    const uploadPromises = Array.from({ length: 10 }, (_, i) => {
      const uniq = Buffer.from(`FILE_${i}_${Date.now()}_`);
      const fileBuf = Buffer.concat([basePdfHead, uniq, sharedPad, basePdfTail]);
      const form = new FormData();
      form.append('file', new Blob([fileBuf], { type: 'application/pdf' }), `concurrent-10mb-${i}.pdf`);
      return fetch(`http://127.0.0.1:${uploadPort}/api/v1/agreements/${uploadAgId}/attachments`, {
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'X-CSRF-Token': loginRes.csrfToken,
          'X-Requested-With': 'XMLHttpRequest',
          'X-Organization-ID': perfOrg.id,
        },
        body: form,
      });
    });
    const upResponses = await Promise.all(uploadPromises);
    clearInterval(rssSampler);
    const upElapsedMs = Math.round(performance.now() - tUp0);
    const rssAfterUploadMB = serverPid ? getProcessRssMB(serverPid) : Math.round(process.memoryUsage().rss / 1024 / 1024);
    const uploadedRecords = await prisma.agreementAttachment.findMany({
      where: { agreementId: uploadAgId },
      select: { id: true, storageKey: true },
    });
    for (const rec of uploadedRecords) {
      await storageService.deleteObject(rec.storageKey).catch(() => {});
    }

    results.concurrent10MbUploads = {
      files: 10,
      fileSizeMB: 9.5,
      succeededCount: upResponses.filter((r) => r.status === 201).length,
      statuses: upResponses.map((r) => r.status),
      elapsedMs: upElapsedMs,
      rssBeforeMB: rssBeforeUploadMB,
      peakRssMB: peakRssUploadMB,
      rssAfterMB: rssAfterUploadMB,
      rssDeltaMB: peakRssUploadMB - rssBeforeUploadMB,
    };
    console.log('10MB Concurrent Uploads:', results.concurrent10MbUploads);

    // 3. PDF Queue: 50 concurrent requests
    console.log('\n[3/6] Running 50 Concurrent PDF Queue Requests...');
    const chromeBefore = countChromiumProcesses();
    const pdfWorker = createPdfWorker();

    const pdfAgIds: string[] = [];
    for (let i = 0; i < 50; i++) {
      const agId = crypto.randomUUID();
      const verId = crypto.randomUUID();
      const content = {
        title: `PDF Bench #${i + 1}`,
        clauses: [{ sectionNumber: '1.0', title: 'Scope', content: '<p>Standard benchmark clause text.</p>' }],
        parties: [{ name: 'Signer', email: 's@example.test', role: 'SIGNER' }],
      };
      await prisma.agreement.create({
        data: {
          id: agId,
          referenceNumber: `PDFQ-${Date.now()}-${i}`,
          organizationId: perfOrg.id,
          creatorId: perfUser.id,
          categoryId: cat.id,
          title: `PDF Bench #${i + 1}`,
          status: 'DRAFT',
        },
      });
      await prisma.agreementVersion.create({
        data: {
          id: verId,
          agreementId: agId,
          versionNumber: 1,
          content,
          contentHash: crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex'),
          createdBy: perfUser.id,
        },
      });
      pdfAgIds.push(agId);
      cleanupAgIds.push(agId);
    }

    const rssBeforePdfMB = Math.round(process.memoryUsage().rss / 1024 / 1024);
    let peakRssPdfMB = rssBeforePdfMB;
    const pdfSampler = setInterval(() => {
      const m = Math.round(process.memoryUsage().rss / 1024 / 1024);
      if (m > peakRssPdfMB) peakRssPdfMB = m;
    }, 250);

    const reqTimes: Record<string, number> = {};
    const tPdf0 = performance.now();
    const enqueueRes = await Promise.all(
      pdfAgIds.map(async (agId) => {
        const started = performance.now();
        const r = await fetch(`${baseUrl}/agreements/${agId}/documents/pdf`, {
          method: 'POST',
          headers: { ...authHeaders, 'x-skip-rate-limit': 'true' },
          body: JSON.stringify({}),
        });
        const j: any = await r.json();
        if (j?.data?.id) reqTimes[j.data.id] = started;
        return r.status;
      }),
    );

    const queueDepthPeak = await pdfGenerationQueue.count();

    const readyDurationsMs: number[] = [];
    const deadline = Date.now() + 120_000;
    const finishedDocs = new Set<string>();
    while (finishedDocs.size < 50 && Date.now() < deadline) {
      const docs = await prisma.agreementDocument.findMany({
        where: { agreementId: { in: pdfAgIds } },
        select: { id: true, status: true, storageKey: true },
      });
      for (const d of docs) {
        if ((d.status === 'READY' || d.status === 'FAILED') && !finishedDocs.has(d.id)) {
          finishedDocs.add(d.id);
          const started = reqTimes[d.id] || tPdf0;
          readyDurationsMs.push(Math.round(performance.now() - started));
          if (d.storageKey) await storageService.deleteObject(d.storageKey).catch(() => {});
        }
      }
      if (finishedDocs.size < 50) {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    clearInterval(pdfSampler);
    await pdfWorker.close();
    const chromeAfter = countChromiumProcesses();
    readyDurationsMs.sort((a, b) => a - b);

    const readyCount = await prisma.agreementDocument.count({
      where: { agreementId: { in: pdfAgIds }, status: 'READY' },
    });

    results.pdfQueue50 = {
      requests: 50,
      acceptedCount: enqueueRes.filter((s) => s === 202 || s === 200).length,
      readyCount,
      queueDepthObserved: queueDepthPeak,
      timeToReadyP50Ms: percentile(readyDurationsMs, 50),
      timeToReadyP95Ms: percentile(readyDurationsMs, 95),
      timeToReadyMaxMs: readyDurationsMs[readyDurationsMs.length - 1] || 0,
      rssBeforeMB: rssBeforePdfMB,
      peakRssMB: peakRssPdfMB,
      chromiumBefore: chromeBefore,
      chromiumAfter: chromeAfter,
    };
    console.log('PDF Queue 50:', results.pdfQueue50);

    // 4. Reminder Scheduler with 10,000 due reminders
    console.log('\n[4/6] Running Reminder Scheduler with 10,000 due reminders...');
    const origSendEmail = emailService.sendEmail.bind(emailService);
    let sentCounter = 0;
    (emailService as any).sendEmail = async () => {
      sentCounter += 1;
      return { messageId: `bench-${sentCounter}` };
    };

    const remAgId = crypto.randomUUID();
    await prisma.agreement.create({
      data: {
        id: remAgId,
        referenceNumber: `REM10K-${Date.now()}`,
        organizationId: perfOrg.id,
        creatorId: perfUser.id,
        categoryId: cat.id,
        title: '10k Reminder Benchmark Agreement',
        status: 'AWAITING_SIGNATURES',
      },
    });
    cleanupAgIds.push(remAgId);

    const remBatch = Array.from({ length: 10_000 }, (_, i) => ({
      organizationId: perfOrg.id,
      agreementId: remAgId,
      createdByUserId: perfUser.id,
      recipientType: 'CREATOR',
      recipientEmail: `rem-bench-${i}@example.test`,
      recipientName: `Reminder Target ${i}`,
      reminderType: 'MANUAL',
      isAuto: false,
      scheduledFor: new Date(Date.now() - 60_000),
      status: 'PENDING',
    }));
    for (let i = 0; i < remBatch.length; i += 2500) {
      await prisma.reminder.createMany({ data: remBatch.slice(i, i + 2500) });
    }

    const tRem0 = performance.now();
    let totalClaimed = 0;
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (true) {
          const res = await reminderService.processDueReminders(100);
          totalClaimed += res.claimed;
          if (res.claimed === 0) break;
        }
      }),
    );
    const remElapsedMs = Math.round(performance.now() - tRem0);
    const sentRemindersDb = await prisma.reminder.count({
      where: { agreementId: remAgId, status: 'SENT' },
    });
    const notificationsEmitted = await prisma.notification.count({
      where: { agreementId: remAgId },
    });
    (emailService as any).sendEmail = origSendEmail;
    await prisma.notificationDelivery.deleteMany({ where: { organizationId: perfOrg.id, eventType: 'AGREEMENT_EXPIRING_SOON' } });
    await prisma.notification.deleteMany({ where: { agreementId: remAgId } });
    await prisma.reminder.deleteMany({ where: { agreementId: remAgId } });

    results.reminders10k = {
      seededDue: 10_000,
      claimedByWorkers: totalClaimed,
      sentInDb: sentRemindersDb,
      notificationsEmitted,
      doubleSends: totalClaimed - 10_000,
      elapsedMs: remElapsedMs,
      throughputPerSec: Number((10_000 / (remElapsedMs / 1000)).toFixed(1)),
    };
    console.log('Reminders 10k:', results.reminders10k);

    // 5. Notification Fan-Out (250 recipients)
    console.log('\n[5/6] Running Notification Fan-Out (250 deliveries)...');
    const fanUserIds: string[] = [];
    const fanUsersData = Array.from({ length: 250 }, (_, i) => ({
      id: crypto.randomUUID(),
      email: `fanout-${Date.now()}-${i}@example.test`,
      isEmailVerified: true,
    }));
    await prisma.user.createMany({ data: fanUsersData });
    fanUserIds.push(...fanUsersData.map((u) => u.id));

    const tFan0 = performance.now();
    const outbox = await prisma.$transaction(async (tx) => {
      const items: any[] = [];
      for (const u of fanUsersData) {
        const res = await notificationService.recordInTx(
          {
            kind: 'INTERNAL',
            organizationId: perfOrg.id,
            userId: u.id,
            eventType: 'AGREEMENT_COMPLETED',
            title: 'Fan-out benchmark alert',
            body: 'Agreement completed fan-out.',
            dedupeKey: `fan-${Date.now()}-${u.id}`,
          },
          tx,
        );
        items.push(...res);
      }
      return items;
    });
    await notificationService.dispatchOutboxItems(outbox);
    const fanElapsedMs = Math.round(performance.now() - tFan0);
    const createdNotifs = await prisma.notification.count({ where: { userId: { in: fanUserIds } } });
    await prisma.notificationDelivery.deleteMany({ where: { userId: { in: fanUserIds } } });
    await prisma.notification.deleteMany({ where: { userId: { in: fanUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: fanUserIds } } });

    results.notificationFanOut = {
      recipients: 250,
      createdNotifications: createdNotifs,
      outboxItemsEnqueued: outbox.length,
      elapsedMs: fanElapsedMs,
      throughputPerSec: Number((250 / (fanElapsedMs / 1000)).toFixed(1)),
    };
    console.log('Notification Fan-Out:', results.notificationFanOut);

    // 6. Search at Scale (25,000 agreements over HTTP)
    console.log('\n[6/6] Running Search at Scale (25,000 agreements)...');
    const searchCases = [
      ['rare_term', '/agreements?search=QuantumArbitration&page=1&limit=20'],
      ['party_name', '/agreements?search=Zephyr%20Vance&page=1&limit=20'],
      ['two_letter', '/agreements?search=QA&page=1&limit=20'],
      ['filtered_sorted', '/agreements?status=COMPLETED&sortBy=createdAt&sortOrder=desc&page=1&limit=20'],
    ];
    const searchSummary: Record<string, any> = {};
    for (const [label, qPath] of searchCases) {
      const samples: number[] = [];
      for (let i = 0; i < 10; i++) {
        const t0 = performance.now();
        const r = await fetch(`${baseUrl}${qPath}`, { headers: authHeaders });
        samples.push(Math.round((performance.now() - t0) * 10) / 10);
        if (r.status !== 200) throw new Error(`Search ${label} returned ${r.status}`);
      }
      samples.sort((a, b) => a - b);
      searchSummary[label] = {
        p50Ms: percentile(samples, 50),
        p95Ms: percentile(samples, 95),
        maxMs: samples[samples.length - 1],
      };
    }
    results.searchAtScale = searchSummary;
    console.log('Search at Scale:', results.searchAtScale);

    console.log('\n=== SUMMARY JSON ===');
    console.log(JSON.stringify(results, null, 2));
  } finally {
    if (apiChild.pid) {
      if (process.platform === 'win32') {
        execSync(`taskkill /pid ${apiChild.pid} /f /t`, { stdio: 'ignore' });
      } else {
        apiChild.kill('SIGTERM');
      }
    }
    await prisma.$executeRaw`
      DELETE FROM audit_events WHERE agreement_id = ANY(${cleanupAgIds}::uuid[])
    `.catch(() => {});
    await prisma.agreement.deleteMany({ where: { id: { in: cleanupAgIds } } }).catch(() => {});
    await transactionalEmailQueue.obliterate({ force: true }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
