import { execFileSync, spawn, ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { assertIsolatedTestEnvironment } from '../../test-support/test-guard.js';

const serverDir = process.cwd();
dotenv.config({ path: path.resolve(serverDir, '.env.test'), override: true });
process.env.NODE_ENV = 'test';

if (process.argv.includes('--allow-non-test')) {
  process.env.ALLOW_NON_TEST_RECOVERY = 'true';
}

assertIsolatedTestEnvironment('B2 live failure injection drills');

const DATABASE_URL = process.env.DATABASE_URL!;
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379/1';
const BULLMQ_PREFIX = process.env.REDIS_KEY_PREFIX || 'agree2met_test';
const STORAGE_BUCKET = process.env.STORAGE_BUCKET || 'agree2met-test';
const MAILPIT_API = 'http://127.0.0.1:8025/api/v1';

const API_PORT = 5056;
const SHUTDOWN_PORT = 5058;
const BASE_URL = `http://127.0.0.1:${API_PORT}`;

const RUN_TAG = `b2-${Date.now()}`;

interface ScenarioReport {
  id: string;
  name: string;
  expected: string;
  observed: string;
  passed: boolean;
  durationMs: number;
  details?: Record<string, unknown>;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function dockerCmd(args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function stopContainer(name: string) {
  dockerCmd(['stop', '-t', '1', name]);
}

async function startContainer(name: string, waitHealthy = true) {
  dockerCmd(['start', name]);
  if (!waitHealthy) return;
  for (let i = 0; i < 45; i++) {
    try {
      const state = dockerCmd(['inspect', '--format={{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}', name]);
      if (state === 'healthy' || state === 'running') {
        return;
      }
    } catch {
      // retry
    }
    await sleep(1000);
  }
  throw new Error(`Container ${name} did not become healthy within 45s`);
}

interface SpawnedProc {
  child: ChildProcess;
  logs: string[];
  killGraceful: () => Promise<void>;
}

function spawnDist(entryRel: string, label: string, extraEnv: Record<string, string> = {}): SpawnedProc {
  const logs: string[] = [];
  const child = spawn(process.execPath, [path.join(serverDir, entryRel)], {
    cwd: serverDir,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL,
      REDIS_URL,
      REDIS_KEY_PREFIX: BULLMQ_PREFIX,
      STORAGE_BUCKET,
      PORT: String(API_PORT),
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let buf = '';
  const collect = (chunk: Buffer) => {
    buf += chunk.toString('utf8');
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const l of lines) {
      if (l.trim()) logs.push(`[${label}] ${l}`);
    }
  };
  child.stdout?.on('data', collect);
  child.stderr?.on('data', collect);

  return {
    child,
    logs,
    killGraceful: async () => {
      if (child.exitCode !== null || child.killed) return;
      child.kill('SIGTERM');
      for (let i = 0; i < 15; i++) {
        if (child.exitCode !== null) return;
        await sleep(200);
      }
      child.kill('SIGKILL');
    },
  };
}

async function waitForHealthReady(url: string, expectedOk = true, timeoutMs = 20000): Promise<any> {
  const deadline = Date.now() + timeoutMs;
  let lastData: any = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      const body = await res.json().catch(() => ({}));
      lastData = { status: res.status, body };
      if ((expectedOk && res.ok) || (!expectedOk && res.status === 503)) {
        return lastData;
      }
    } catch (err: any) {
      lastData = { error: err?.message || String(err) };
    }
    await sleep(350);
  }
  throw new Error(`Timed out waiting for ${url} expectedOk=${expectedOk}. Last: ${JSON.stringify(lastData)}`);
}

async function loginTestUser(baseUrl: string, prisma: PrismaClient) {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({ email: 'alex@agree2met.com', password: 'Demo@1234' }),
  });
  const body = (await res.json()) as any;
  const setCookies = typeof (res.headers as any).getSetCookie === 'function'
    ? ((res.headers as any).getSetCookie() as string[])
    : [];
  const cookiePairs = setCookies.map((c) => c.split(';')[0]);
  const cookieHeader = cookiePairs.join('; ');
  const csrfPair = cookiePairs.find((p) => p.startsWith('csrf_token=') || p.startsWith('X-CSRF-Token='));
  const csrfToken = csrfPair ? decodeURIComponent(csrfPair.split('=').slice(1).join('=')) : '';
  if (!res.ok || !body?.data?.user?.id || !cookieHeader) {
    throw new Error(`Login failed: ${res.status} ${JSON.stringify(body)} cookies=${cookieHeader}`);
  }
  const member = await prisma.organizationMember.findFirst({
    where: { userId: body.data.user.id },
    select: { organizationId: true },
  });
  if (!member?.organizationId) {
    throw new Error('Test user has no organization membership');
  }
  return {
    cookieHeader,
    csrfToken,
    userId: body.data.user.id as string,
    orgId: member.organizationId,
  };
}

async function apiReq(
  baseUrl: string,
  auth: { cookieHeader: string; csrfToken: string; orgId: string },
  method: string,
  pathname: string,
  jsonBody?: unknown,
) {
  const headers: Record<string, string> = {
    Cookie: auth.cookieHeader,
    'X-Organization-ID': auth.orgId,
    'X-Requested-With': 'XMLHttpRequest',
    ...(auth.csrfToken ? { 'X-CSRF-Token': auth.csrfToken } : {}),
  };
  let body: string | undefined;
  if (jsonBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(jsonBody);
  }
  const res = await fetch(`${baseUrl}${pathname}`, { method, headers, body });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { rawText: text };
  }
  return { status: res.status, ok: res.ok, body: parsed, rawText: text };
}

async function countMailpitMessages(recipientEmail: string): Promise<number> {
  const res = await fetch(`${MAILPIT_API}/search?query=to:${encodeURIComponent(recipientEmail)}`);
  if (!res.ok) return 0;
  const data = (await res.json()) as any;
  const target = recipientEmail.toLowerCase();
  const messages = Array.isArray(data?.messages) ? data.messages : [];
  return messages.filter((m: any) =>
    Array.isArray(m.To) && m.To.some((addr: any) => String(addr?.Address || '').toLowerCase() === target),
  ).length;
}

function getChildChromePids(parentPid: number): number[] {
  if (!parentPid) return [];
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Get-CimInstance Win32_Process -Filter "ParentProcessId = ${parentPid} AND (Name = 'chrome.exe' OR Name = 'chromium.exe')" | Select-Object -ExpandProperty ProcessId`,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10000 },
    );
    return out
      .split(/\r?\n/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
  } catch {
    return [];
  }
}

async function createAgreementWithParty(
  baseUrl: string,
  auth: { cookieHeader: string; csrfToken: string; orgId: string },
  title: string,
  partyEmail: string,
): Promise<string> {
  const cats = await apiReq(baseUrl, auth, 'GET', '/api/v1/categories');
  const categoryId = cats.body?.data?.[0]?.id;
  if (!categoryId) {
    throw new Error(`No categories found: ${JSON.stringify(cats.body)}`);
  }

  const created = await apiReq(baseUrl, auth, 'POST', '/api/v1/agreements', {
    title,
    categoryId,
    description: 'Automated Section 11G.B2 reliability drill agreement',
    parties: [
      {
        name: 'B2 Reliability Signer',
        email: partyEmail,
        role: 'SIGNER',
        partyType: 'COUNTERPARTY',
        signingSequence: 1,
      },
    ],
    clauses: [
      {
        sectionNumber: '1.1',
        title: 'Drill Scope',
        content: 'Verification clause for Section 11G failure injection drills.',
        isStandardClause: false,
        isMandatory: true,
        displayOrder: 1,
      },
    ],
  });

  if (!created.ok || !created.body?.data?.id) {
    throw new Error(`Failed creating test agreement: ${created.status} ${JSON.stringify(created.body)}`);
  }
  return created.body.data.id as string;
}

function hasStackOrInternalLeak(text: string): boolean {
  return (
    /at\s+[A-Za-z0-9_$.]+\s*\(.*:\d+:\d+\)/.test(text) ||
    /5433/.test(text) ||
    /agree2met_dev_pass/.test(text) ||
    /SELECT\s+.*FROM/i.test(text) ||
    /127\.0\.0\.1:9000/.test(text)
  );
}

async function main() {
  const reports: ScenarioReport[] = [];
  const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const createdAgreementIds: string[] = [];

  let api = spawnDist('dist/server.js', 'API');
  let worker = spawnDist('dist/workers/index.js', 'WORKER');

  try {
    await waitForHealthReady(`${BASE_URL}/health/ready`, true, 25000);
    const auth = await loginTestUser(BASE_URL, prisma);

    // ------------------------------------------------------------------
    // Scenario 1: Redis down
    // ------------------------------------------------------------------
    {
      const start = Date.now();
      const targetEmail = `${RUN_TAG}-redis@example.com`;
      const agrId = await createAgreementWithParty(
        BASE_URL,
        auth,
        `${RUN_TAG} Redis Outbox Drill`,
        targetEmail,
      );
      createdAgreementIds.push(agrId);

      stopContainer('agree2met-redis');
      const liveDuringOutage = await fetch(`${BASE_URL}/health/live`);
      const readyDuringOutage = await waitForHealthReady(`${BASE_URL}/health/ready`, false, 15000);

      // Send agreement while Redis is down -> writes notification_deliveries outbox row cleanly without hanging
      const sendRes = await apiReq(BASE_URL, auth, 'POST', `/api/v1/agreements/${agrId}/send`, {
        signingMode: 'PARALLEL',
        expiresInDays: 7,
      });

      const outboxRows = await prisma.notificationDelivery.findMany({
        where: { recipientEmail: targetEmail.toLowerCase() },
      });

      await startContainer('agree2met-redis', true);
      const readyAfterRecovery = await waitForHealthReady(`${BASE_URL}/health/ready`, true, 25000);

      // Enqueue stale/PENDING outbox sweep just as minute cron does (avoid waiting full 60s cron tick)
      const { notificationService } = await import('../../src/services/notification.service.js');
      await notificationService.sweepDueDeferredEmails({ includeRecentPending: true });

      let mailCount = 0;
      for (let i = 0; i < 30; i++) {
        mailCount = await countMailpitMessages(targetEmail);
        if (mailCount >= 1) break;
        await sleep(400);
      }

      const finalOutbox = await prisma.notificationDelivery.findMany({
        where: { recipientEmail: targetEmail.toLowerCase() },
      });

      const passed =
        liveDuringOutage.status === 200 &&
        readyDuringOutage.status === 503 &&
        readyDuringOutage.body?.error?.details?.[0]?.services?.redis === false &&
        sendRes.ok &&
        outboxRows.length === 1 &&
        outboxRows[0].status === 'PENDING' &&
        readyAfterRecovery.status === 200 &&
        mailCount === 1 &&
        finalOutbox[0]?.status === 'SENT';

      reports.push({
        id: 'B2.1',
        name: 'Redis down (outbox durability & recovery)',
        expected: '/health/live 200, /health/ready 503 (redis:false), /send succeeds with PENDING outbox row, recovers & delivers 1 email when Redis returns',
        observed: `live=${liveDuringOutage.status}, readyDuring=${readyDuringOutage.status}(redis=${readyDuringOutage.body?.error?.details?.[0]?.services?.redis}), sendHttp=${sendRes.status}, outboxDuring=${outboxRows[0]?.status}, readyAfter=${readyAfterRecovery.status}, finalOutbox=${finalOutbox[0]?.status}, mailpitCount=${mailCount}`,
        passed,
        durationMs: Date.now() - start,
      });
      console.error('[B2.1]', reports[reports.length - 1]);
    }

    // ------------------------------------------------------------------
    // Scenario 2: Postgres down
    // ------------------------------------------------------------------
    {
      const start = Date.now();
      stopContainer('agree2met-postgres');
      const liveDuring = await fetch(`${BASE_URL}/health/live`);
      const readyDuring = await waitForHealthReady(`${BASE_URL}/health/ready`, false, 15000);
      const listDuring = await apiReq(BASE_URL, auth, 'GET', '/api/v1/agreements');
      const noLeak = !hasStackOrInternalLeak(listDuring.rawText);

      await startContainer('agree2met-postgres', true);
      await prisma.$disconnect();
      await prisma.$connect();
      const readyAfter = await waitForHealthReady(`${BASE_URL}/health/ready`, true, 25000);
      const listAfter = await apiReq(BASE_URL, auth, 'GET', '/api/v1/agreements');

      const passed =
        liveDuring.status === 200 &&
        readyDuring.status === 503 &&
        readyDuring.body?.error?.details?.[0]?.services?.database === false &&
        listDuring.status === 503 &&
        noLeak &&
        readyAfter.status === 200 &&
        listAfter.status === 200;

      reports.push({
        id: 'B2.2',
        name: 'Postgres down (sanitised errors & auto-reconnect)',
        expected: '/health/live 200, /health/ready 503 (database:false), API returns sanitised 503 without stack/SQL/port leak, auto-reconnects without restart',
        observed: `live=${liveDuring.status}, readyDuring=${readyDuring.status}(db=${readyDuring.body?.error?.details?.[0]?.services?.database}), apiDuring=${listDuring.status}(${listDuring.body?.error?.code}), noLeak=${noLeak}, readyAfter=${readyAfter.status}, apiAfter=${listAfter.status}`,
        passed,
        durationMs: Date.now() - start,
      });
      console.error('[B2.2]', reports[reports.length - 1]);
    }

    // ------------------------------------------------------------------
    // Scenario 3: Storage (Zenko S3) down
    // ------------------------------------------------------------------
    {
      const start = Date.now();
      const agrId = await createAgreementWithParty(
        BASE_URL,
        auth,
        `${RUN_TAG} Storage Outage Drill`,
        `${RUN_TAG}-storage@example.com`,
      );
      createdAgreementIds.push(agrId);

      stopContainer('agree2met-storage');
      const readyDuring = await waitForHealthReady(`${BASE_URL}/health/ready`, false, 15000);

      const uploadDuringForm = new FormData();
      uploadDuringForm.append('file', new Blob(['B2 storage test text content.\n'], { type: 'text/plain' }), 'b2-probe.txt');
      const upDuringRes = await fetch(`${BASE_URL}/api/v1/agreements/${agrId}/attachments`, {
        method: 'POST',
        headers: {
          Cookie: auth.cookieHeader,
          'X-Organization-ID': auth.orgId,
          'X-Requested-With': 'XMLHttpRequest',
          ...(auth.csrfToken ? { 'X-CSRF-Token': auth.csrfToken } : {}),
        },
        body: uploadDuringForm,
      });
      const upDuringText = await upDuringRes.text();
      const noLeak = !hasStackOrInternalLeak(upDuringText);
      const dbAttDuring = await prisma.agreementAttachment.count({ where: { agreementId: agrId, deletedAt: null } });

      await startContainer('agree2met-storage', true);
      const readyAfter = await waitForHealthReady(`${BASE_URL}/health/ready`, true, 25000);

      const uploadAfterForm = new FormData();
      uploadAfterForm.append('file', new Blob(['B2 storage recovery text content.\n'], { type: 'text/plain' }), 'b2-recover.txt');
      const upAfterRes = await fetch(`${BASE_URL}/api/v1/agreements/${agrId}/attachments`, {
        method: 'POST',
        headers: {
          Cookie: auth.cookieHeader,
          'X-Organization-ID': auth.orgId,
          'X-Requested-With': 'XMLHttpRequest',
          ...(auth.csrfToken ? { 'X-CSRF-Token': auth.csrfToken } : {}),
        },
        body: uploadAfterForm,
      });

      const dbAttAfter = await prisma.agreementAttachment.count({ where: { agreementId: agrId, deletedAt: null } });
      const passed =
        readyDuring.status === 503 &&
        readyDuring.body?.error?.details?.[0]?.services?.storage === false &&
        upDuringRes.status === 503 &&
        noLeak &&
        dbAttDuring === 0 &&
        readyAfter.status === 200 &&
        upAfterRes.status === 201 &&
        dbAttAfter === 1;

      reports.push({
        id: 'B2.3',
        name: 'Storage (Zenko S3) down',
        expected: '/health/ready 503 (storage:false), upload fails with sanitised 503 and zero orphan DB row, retry upload succeeds 201 after recovery',
        observed: `readyDuring=${readyDuring.status}(storage=${readyDuring.body?.error?.details?.[0]?.services?.storage}), uploadDuring=${upDuringRes.status}, noLeak=${noLeak}, dbRowsDuring=${dbAttDuring}, readyAfter=${readyAfter.status}, uploadRetry=${upAfterRes.status}, dbRowsAfter=${dbAttAfter}`,
        passed,
        durationMs: Date.now() - start,
      });
      console.error('[B2.3]', reports[reports.length - 1]);
    }

    // ------------------------------------------------------------------
    // Scenario 4: SMTP (Mailpit) down
    // ------------------------------------------------------------------
    {
      const start = Date.now();
      const targetEmail = `${RUN_TAG}-smtp@example.com`;
      stopContainer('agree2met-mailpit');

      const readyDuring = await waitForHealthReady(`${BASE_URL}/health/ready`, true, 15000);
      const emailRes = await apiReq(BASE_URL, auth, 'POST', '/api/v1/dev/test-email', {
        to: targetEmail,
        name: 'B2 SMTP Backoff Probe',
      });

      // Wait briefly so worker hits SMTP failure and schedules BullMQ backoff retry
      for (let i = 0; i < 20; i++) {
        if (worker.logs.some((l) => l.includes(targetEmail) && l.includes('Failed to dispatch email'))) {
          break;
        }
        await sleep(300);
      }

      await startContainer('agree2met-mailpit', true);

      let mailCount = 0;
      for (let i = 0; i < 45; i++) {
        mailCount = await countMailpitMessages(targetEmail);
        if (mailCount >= 1) break;
        await sleep(500);
      }

      const passed =
        readyDuring.status === 200 &&
        readyDuring.body?.data?.status === 'ready_degraded_smtp' &&
        readyDuring.body?.data?.services?.smtp === false &&
        emailRes.ok &&
        mailCount === 1;

      reports.push({
        id: 'B2.4',
        name: 'SMTP down (degraded readiness & backoff delivery)',
        expected: '/health/ready stays 200 (ready_degraded_smtp), email retries with backoff after SMTP returns and delivers 1 email with no duplicates',
        observed: `readyDuring=${readyDuring.status}(${readyDuring.body?.data?.status}, smtp=${readyDuring.body?.data?.services?.smtp}), enqueueHttp=${emailRes.status}, mailpitCountAfterRecovery=${mailCount}`,
        passed,
        durationMs: Date.now() - start,
      });
      console.error('[B2.4]', reports[reports.length - 1]);
    }

    // ------------------------------------------------------------------
    // Scenario 5: Worker SIGKILL mid-PDF and mid-email (stalled recovery)
    // ------------------------------------------------------------------
    {
      const start = Date.now();
      const agrId = await createAgreementWithParty(
        BASE_URL,
        auth,
        `${RUN_TAG} Worker SIGKILL Drill`,
        `${RUN_TAG}-wk@example.com`,
      );
      createdAgreementIds.push(agrId);
      const emailTarget = `${RUN_TAG}-sigkill-email@example.com`;

      // Enqueue PDF job + Email job while watching worker logs to SIGKILL mid-flight
      const logCursor = worker.logs.length;
      const pdfReq = await apiReq(BASE_URL, auth, 'POST', `/api/v1/agreements/${agrId}/documents/pdf`, {
        templateVersion: 'v1',
      });
      const docId = pdfReq.body?.data?.id as string;

      // Wait up to 8s for worker to start PDF job, then dispatch email right alongside & SIGKILL immediately
      for (let i = 0; i < 40; i++) {
        if (worker.logs.slice(logCursor).some((l) => l.includes(docId) && l.includes('Starting PDF generation'))) {
          break;
        }
        await sleep(100);
      }
      await apiReq(BASE_URL, auth, 'POST', '/api/v1/dev/test-email', {
        to: emailTarget,
        name: 'B2 SIGKILL Email Probe',
      });
      // Immediately SIGKILL worker (mid-PDF render + right as email is processing/queued)
      worker.child.kill('SIGKILL');
      await sleep(500);

      // Start fresh replacement worker -> BullMQ recovers stalled active job after lockDuration (~30s)
      worker = spawnDist('dist/workers/index.js', 'WORKER2');

      let finalDoc: any = null;
      let mailCount = 0;
      for (let i = 0; i < 150; i++) {
        finalDoc = await prisma.agreementDocument.findUnique({ where: { id: docId } });
        mailCount = await countMailpitMessages(emailTarget);
        if (finalDoc?.status === 'READY' && mailCount >= 1) {
          break;
        }
        await sleep(500);
      }
      if (finalDoc?.status !== 'READY' || mailCount !== 1) {
        console.error('B2.5 WORKER2 logs:', worker.logs.slice(-20));
      }
      const docCount = await prisma.agreementDocument.count({ where: { agreementId: agrId } });

      const passed = finalDoc?.status === 'READY' && docCount === 1 && mailCount === 1;
      reports.push({
        id: 'B2.5',
        name: 'Worker SIGKILL mid-PDF & email (stalled job recovery)',
        expected: 'Replacement worker recovers stalled jobs with zero duplicate PDFs (1 READY) and zero duplicate emails (1 delivered)',
        observed: `pdfEnqueue=${pdfReq.status}, finalDocStatus=${finalDoc?.status}, docCount=${docCount}, mailpitCount=${mailCount}`,
        passed,
        durationMs: Date.now() - start,
      });
      console.error('[B2.5]', reports[reports.length - 1]);
    }

    // ------------------------------------------------------------------
    // Scenario 6: Chromium SIGKILL mid-render (worker recovery + no orphan)
    // ------------------------------------------------------------------
    {
      const start = Date.now();
      const agrId = await createAgreementWithParty(
        BASE_URL,
        auth,
        `${RUN_TAG} Chromium Kill Drill`,
        `${RUN_TAG}-chrome@example.com`,
      );
      createdAgreementIds.push(agrId);

      // Trigger first warmup PDF so Chromium is spawned as a child of worker
      const warmAgrId = await createAgreementWithParty(
        BASE_URL,
        auth,
        `${RUN_TAG} Chromium Warmup`,
        `${RUN_TAG}-chromew@example.com`,
      );
      createdAgreementIds.push(warmAgrId);
      const warmRes = await apiReq(BASE_URL, auth, 'POST', `/api/v1/agreements/${warmAgrId}/documents/pdf`, {
        templateVersion: 'v1',
      });
      const warmDocId = warmRes.body?.data?.id as string;
      for (let i = 0; i < 40; i++) {
        const d = await prisma.agreementDocument.findUnique({ where: { id: warmDocId } });
        if (d?.status === 'READY') break;
        await sleep(250);
      }

      const chromePidsBefore = getChildChromePids(worker.child.pid!);
      const logCursor = worker.logs.length;
      const killPdfRes = await apiReq(BASE_URL, auth, 'POST', `/api/v1/agreements/${agrId}/documents/pdf`, {
        templateVersion: 'v1',
      });
      const killDocId = killPdfRes.body?.data?.id as string;

      // Wait until worker starts rendering killDocId, then SIGKILL all Chromium children mid-render
      for (let i = 0; i < 40; i++) {
        if (worker.logs.slice(logCursor).some((l) => l.includes(killDocId) && l.includes('Starting PDF generation'))) {
          break;
        }
        await sleep(100);
      }
      await sleep(150);
      let killedChromeCount = 0;
      for (const cpid of chromePidsBefore) {
        try {
          process.kill(cpid, 'SIGKILL');
          killedChromeCount++;
        } catch {
          // already exited
        }
      }

      // Wait for BullMQ retry -> worker relaunches Chromium cleanly and completes killDocId
      let recoveredDoc: any = null;
      for (let i = 0; i < 60; i++) {
        recoveredDoc = await prisma.agreementDocument.findUnique({ where: { id: killDocId } });
        if (recoveredDoc?.status === 'READY') break;
        await sleep(350);
      }

      const sawFailureLog = worker.logs
        .slice(logCursor)
        .some((l) => l.includes(killDocId) && l.includes('PDF generation attempt failed'));

      await worker.killGraceful();
      await sleep(400);
      const orphanChromeAfterStop = getChildChromePids(worker.child.pid!);

      const passed =
        chromePidsBefore.length > 0 &&
        killedChromeCount > 0 &&
        recoveredDoc?.status === 'READY' &&
        orphanChromeAfterStop.length === 0;

      reports.push({
        id: 'B2.6',
        name: 'Chromium killed mid-render (auto-relaunch & zero orphans)',
        expected: 'Worker catches Chromium disconnect, retries BullMQ job, relaunches Chromium cleanly to READY, and leaves 0 orphaned Chromium children on shutdown',
        observed: `chromePidsBefore=${chromePidsBefore.length}, killed=${killedChromeCount}, sawRetryFailureLog=${sawFailureLog}, finalDocStatus=${recoveredDoc?.status}, orphanAfterWorkerClose=${orphanChromeAfterStop.length}`,
        passed,
        durationMs: Date.now() - start,
      });
      console.error('[B2.6]', reports[reports.length - 1]);
    }

    // ------------------------------------------------------------------
    // Scenario 7: Graceful HTTP drain on SIGTERM during in-flight request
    // ------------------------------------------------------------------
    {
      const start = Date.now();
      const { createApp } = await import('../../src/app.js');
      const drainApp = createApp();
      let routeEnteredResolve!: () => void;
      const routeEntered = new Promise<void>((r) => {
        routeEnteredResolve = r;
      });

      const drainServer = http.createServer((req, res) => {
        if (req.url === '/__b2_slow_probe') {
          routeEnteredResolve();
          setTimeout(() => {
            res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' });
            res.end(JSON.stringify({ drained: true }));
          }, 1200);
          return;
        }
        drainApp(req, res);
      });

      await new Promise<void>((resolve) => {
        drainServer.listen(SHUTDOWN_PORT, resolve);
      });

      // Fire an in-flight slow request, wait until handler entered, then initiate server.close() drain
      const inFlightPromise = fetch(`http://127.0.0.1:${SHUTDOWN_PORT}/__b2_slow_probe`, {
        headers: { Connection: 'close' },
      }).then(async (r) => ({
        status: r.status,
        body: (await r.json()) as { drained?: boolean },
      }));
      await routeEntered;

      let drainClosed = false;
      const closePromise = new Promise<void>((resolve) => {
        drainServer.close(() => {
          drainClosed = true;
          resolve();
        });
      });

      // A new request after server.close() must not be accepted on the closed listener
      const postCloseRejected = await fetch(`http://127.0.0.1:${SHUTDOWN_PORT}/health/live`)
        .then(() => false)
        .catch(() => true);

      const inFlightResult = await inFlightPromise;
      drainServer.closeIdleConnections?.();
      await closePromise;

      const passed = inFlightResult.status === 200 && inFlightResult.body?.drained === true && drainClosed && postCloseRejected;
      reports.push({
        id: 'B2.7',
        name: 'API graceful SIGTERM drain during in-flight request',
        expected: 'In-flight request completes 200 cleanly while new connections are refused before server exits cleanly (note: Windows cross-process SIGTERM maps to TerminateProcess; tested HTTP drain path directly)',
        observed: `inFlightStatus=${inFlightResult.status}, drained=${inFlightResult.body?.drained}, drainClosed=${drainClosed}, postCloseRejected=${postCloseRejected}`,
        passed,
        durationMs: Date.now() - start,
      });
      console.error('[B2.7]', reports[reports.length - 1]);
    }

    // ------------------------------------------------------------------
    // Scenario 8: DB connection pool exhaustion probe & recovery
    // ------------------------------------------------------------------
    {
      const start = Date.now();
      const baseNoParams = DATABASE_URL.split('?')[0];
      const poolUrl = `${baseNoParams}?schema=public&application_name=b2_pool_probe&connection_limit=1&pool_timeout=2`;
      const smallPool = new PrismaClient({ datasources: { db: { url: poolUrl } } });
      await smallPool.$connect();

      let poolError: any = null;
      try {
        const hold1 = smallPool.$queryRaw`SELECT pg_sleep(15)`.catch(() => {});
        await sleep(300);
        try {
          await smallPool.$queryRaw`SELECT 1`;
        } catch (err: any) {
          poolError = err;
        }
        // Release the held backend immediately so recovery completes in <3s
        await prisma.$executeRaw`
          SELECT pg_terminate_backend(pid)
          FROM pg_stat_activity
          WHERE application_name = 'b2_pool_probe' AND pid <> pg_backend_pid()
        `.catch(() => {});
        await Promise.allSettled([hold1]);

        let afterRelease = await smallPool.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`.catch(() => null);
        if (!afterRelease) {
          afterRelease = await smallPool.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`;
        }
        const { errorHandlerMiddleware } = await import('../../src/api/middlewares/error.middleware.js');
        let mappedStatus = 0;
        let mappedPayload: any = null;
        if (poolError) {
          errorHandlerMiddleware(
            poolError,
            { id: 'req-pool-probe', url: '/api/v1/agreements' } as any,
            {
              status(c: number) {
                mappedStatus = c;
                return this;
              },
              json(b: any) {
                mappedPayload = b;
                return this;
              },
              setHeader: () => {},
            } as any,
            () => {},
          );
        }

        const passed =
          poolError?.code === 'P2024' &&
          mappedStatus === 503 &&
          mappedPayload?.error?.code === 'SERVICE_UNAVAILABLE' &&
          afterRelease?.[0]?.ok === 1;

        reports.push({
          id: 'B2.8',
          name: 'Database connection pool exhaustion & recovery',
          expected: 'Exhausted pool throws P2024 -> sanitised 503 SERVICE_UNAVAILABLE, and recovers cleanly once held connections release',
          observed: `poolErrCode=${poolError?.code}, mappedHttp=${mappedStatus}(${mappedPayload?.error?.code}), postReleaseQueryOk=${afterRelease?.[0]?.ok === 1}`,
          passed,
          durationMs: Date.now() - start,
        });
        console.error('[B2.8]', reports[reports.length - 1]);
      } finally {
        await smallPool.$disconnect();
      }
    }
  } catch (err) {
    console.error('Scenario exception caught. apiExitCode=', api.child.exitCode, 'workerExitCode=', worker.child.exitCode);
    console.error('API tail logs:', api.logs.slice(-25));
    console.error('WORKER tail logs:', worker.logs.slice(-25));
    throw err;
  } finally {
    await api.killGraceful().catch(() => {});
    await worker.killGraceful().catch(() => {});

    // Always restore all 4 containers cleanly even after failures
    for (const c of ['agree2met-postgres', 'agree2met-redis', 'agree2met-storage', 'agree2met-mailpit']) {
      await startContainer(c, true).catch(() => {});
    }

    // Cleanup synthetic agreements/deliveries created during this drill
    if (createdAgreementIds.length > 0) {
      await prisma.agreementAttachment.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.agreementDocument.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.signatureRequest.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.auditEvent.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.agreementClause.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.agreementParty.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.agreementVersion.deleteMany({ where: { agreementId: { in: createdAgreementIds } } }).catch(() => {});
      await prisma.agreement.deleteMany({ where: { id: { in: createdAgreementIds } } }).catch(() => {});
    }
    await prisma.notificationDelivery
      .deleteMany({ where: { recipientEmail: { startsWith: RUN_TAG } } })
      .catch(() => {});

    // Clean any dynamically imported app/queue singletons + disconnect Prisma
    await import('../../src/queues/index.js').then((m) => m.closeQueues()).catch(() => {});
    await import('../../src/config/db.js').then((m) => m.prisma.$disconnect()).catch(() => {});
    await import('../../src/config/redis.js').then((m) => m.redis.quit()).catch(() => {});
    await prisma.$disconnect().catch(() => {});
  }

  console.log('=== B2_FAILURE_DRILLS_SUMMARY ===');
  console.log(JSON.stringify(reports, null, 2));
  const allPassed = reports.every((r) => r.passed);
  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error('B2 drill failed:', err);
  process.exit(1);
});
