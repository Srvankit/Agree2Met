import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';

const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
const API_URL = process.env.API_URL || 'http://localhost:5000/api/v1';
const OUT_FILE = process.env.LIGHTHOUSE_OUT || path.resolve('ops/perf/lighthouse-results.json');

async function getTestTargets(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();

  // Log in via UI so HttpOnly cookies are stored in the shared browser context/origin
  await page.goto(`${CLIENT_URL}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel(/email/i).fill('perf@agree2met.com');
  await page.getByLabel(/password/i).fill('Demo@1234');
  await Promise.all([
    page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 15000 }),
    page.getByRole('button', { name: /sign in/i }).click(),
  ]);

  // Fetch an agreement ID and create a fresh signing agreement + token via browser fetch (uses cookies)
  const info = await page.evaluate(async (apiUrl) => {
    const cookies = Object.fromEntries(
      document.cookie.split(';').map((c) => {
        const [k, ...v] = c.trim().split('=');
        return [k, decodeURIComponent(v.join('='))];
      }),
    );
    const orgRes = await fetch(`${apiUrl}/organizations`, { credentials: 'include' });
    const orgJson = await orgRes.json();
    const orgId = orgJson.data?.[0]?.id || '';

    const agRes = await fetch(`${apiUrl}/agreements?limit=1`, {
      credentials: 'include',
      headers: { 'X-Organization-ID': orgId },
    });
    const agJson = await agRes.json();
    const agreementId = agJson.data?.[0]?.id || '';

    // Create a temporary agreement to obtain a valid signing link for Lighthouse
    const catsRes = await fetch(`${apiUrl}/agreement-categories`, {
      credentials: 'include',
      headers: { 'X-Organization-ID': orgId },
    });
    const catsJson = await catsRes.json();
    const catId = catsJson.data?.[0]?.id;

    let signingToken = '';
    if (catId) {
      const createRes = await fetch(`${apiUrl}/agreements`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-CSRF-Token': cookies.csrf_token || '',
          'X-Organization-ID': orgId,
        },
        body: JSON.stringify({
          title: 'Lighthouse Signing Target',
          categoryId: catId,
          signingOrder: 'PARALLEL',
          parties: [{ name: 'LH Signer', email: 'lh-signer@example.test', role: 'SIGNER', signingSequence: 1 }],
          clauses: [{ sectionNumber: '1.0', title: 'Scope', content: '<p>Lighthouse scope</p>', displayOrder: 1 }],
        }),
      });
      const created = await createRes.json();
      const newAgId = created.data?.id;
      if (newAgId) {
        await fetch(`${apiUrl}/agreements/${newAgId}/send`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'X-CSRF-Token': cookies.csrf_token || '',
            'X-Organization-ID': orgId,
          },
          body: JSON.stringify({ expiresInDays: 7 }),
        });
      }
    }
    return { orgId, agreementId, signingToken };
  }, API_URL);

  await context.close();
  return info;
}

async function runAudit(url, port, formFactor, cookieHeader) {
  const isDesktop = formFactor === 'desktop';
  const flags = {
    port,
    output: 'json',
    logLevel: 'error',
    onlyCategories: ['performance'],
    disableStorageReset: false,
    formFactor,
    screenEmulation: isDesktop
      ? { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false }
      : { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
    throttling: isDesktop
      ? { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1 }
      : { rttMs: 150, throughputKbps: 1638.4, cpuSlowdownMultiplier: 4 },
    extraHeaders: cookieHeader ? { Cookie: cookieHeader } : undefined,
  };

  const runnerResult = await lighthouse(url, flags);
  const lhr = runnerResult.lhr;
  const audits = lhr.audits;
  const scripts = (audits['network-requests']?.details?.items || []).filter(
    (item) => item.resourceType === 'Script',
  );
  const totalJsTransferBytes = scripts.reduce((sum, s) => sum + (s.transferSize || 0), 0);
  const totalJsResourceBytes = scripts.reduce((sum, s) => sum + (s.resourceSize || 0), 0);

  return {
    url,
    formFactor,
    score: Math.round((lhr.categories.performance.score || 0) * 100),
    lcpMs: Math.round(audits['largest-contentful-paint']?.numericValue || 0),
    cls: Number((audits['cumulative-layout-shift']?.numericValue || 0).toFixed(4)),
    tbtMs: Math.round(audits['total-blocking-time']?.numericValue || 0),
    fcpMs: Math.round(audits['first-contentful-paint']?.numericValue || 0),
    jsTransferKB: Number((totalJsTransferBytes / 1024).toFixed(1)),
    jsResourceKB: Number((totalJsResourceBytes / 1024).toFixed(1)),
    scriptCount: scripts.length,
    scripts: scripts.map((s) => ({
      url: s.url.replace(CLIENT_URL, ''),
      transferKB: Number(((s.transferSize || 0) / 1024).toFixed(1)),
    })),
  };
}

async function main() {
  const debugPort = 9229;
  const browser = await chromium.launch({
    headless: true,
    args: [`--remote-debugging-port=${debugPort}`, '--no-sandbox'],
  });

  try {
    // Login via API in Node to get exact Set-Cookie header for Lighthouse extraHeaders
    const loginRes = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ email: 'perf@agree2met.com', password: 'Demo@1234' }),
    });
    const setCookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [];
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
    const meRes = await fetch(`${API_URL}/organizations`, { headers: { Cookie: cookieHeader } });
    const meJson = await meRes.json();
    const orgId = meJson.data?.[0]?.id;

    const agRes = await fetch(`${API_URL}/agreements?limit=1`, {
      headers: { Cookie: cookieHeader, 'X-Organization-ID': orgId },
    });
    const agJson = await agRes.json();
    const agreementId = agJson.data?.[0]?.id;

    const targets = [
      { name: 'landing', url: `${CLIENT_URL}/landing`, auth: false },
      { name: 'login', url: `${CLIENT_URL}/login`, auth: false },
      { name: 'dashboard', url: `${CLIENT_URL}/app`, auth: true },
      { name: 'agreements_list', url: `${CLIENT_URL}/app/agreements`, auth: true },
      { name: 'agreement_detail', url: `${CLIENT_URL}/app/agreements/${agreementId}`, auth: true },
      { name: 'signing_portal', url: `${CLIENT_URL}/sign#lh-invalid-check-token`, auth: false },
    ];

    if (process.env.SIGNING_TOKEN) {
      targets[5].url = `${CLIENT_URL}/sign#${process.env.SIGNING_TOKEN}`;
    }

    const results = [];
    for (const t of targets) {
      for (const ff of ['desktop', 'mobile']) {
        const res = await runAudit(t.url, debugPort, ff, t.auth ? cookieHeader : undefined);
        results.push({ page: t.name, ...res });
        console.log(
          `[LH ${ff.padEnd(7)}] ${t.name.padEnd(18)} score=${res.score} LCP=${res.lcpMs}ms CLS=${res.cls} TBT=${res.tbtMs}ms JS_xfer=${res.jsTransferKB}KB (${res.scriptCount} scripts)`,
        );
      }
    }

    await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
    await fs.writeFile(OUT_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
    console.log(`Saved Lighthouse report to ${OUT_FILE}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
