import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const argOutIdx = process.argv.indexOf('--out');
const OUT_DIR = path.resolve(argOutIdx >= 0 && process.argv[argOutIdx + 1] ? process.argv[argOutIdx + 1] : 'ops/perf/rc4-results');
const RUNS_MOBILE = Math.max(1, Number(process.env.LH_RUNS_MOBILE || 5));
const RUNS_DESKTOP = Math.max(1, Number(process.env.LH_RUNS_DESKTOP || 3));
const API_URL = 'http://localhost:5000';
const APP_URL = 'http://localhost:3100';
const CDP_PORT = 9223;

fs.mkdirSync(OUT_DIR, { recursive: true });

function median(vals) {
  const s = [...vals].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stats(vals) {
  if (!vals.length) return { min: 0, median: 0, max: 0 };
  const s = [...vals].sort((a, b) => a - b);
  return { min: s[0], median: median(s), max: s[s.length - 1] };
}

async function waitForHealth(url, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function runLighthouseCli({ url, preset, outBase, useCdpPort, expectAuthenticated = false }) {
  const args = [
    path.resolve('node_modules/lighthouse/cli/index.js'),
    url,
    '--output=json',
    '--output=html',
    `--output-path=${outBase}`,
    '--only-categories=performance',
    '--quiet',
  ];
  if (useCdpPort) {
    args.push(`--port=${CDP_PORT}`, '--disable-storage-reset');
  } else {
    args.push('--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage');
  }
  if (preset === 'desktop') args.push('--preset=desktop');

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      env: { ...process.env, CHROME_PATH: chromium.executablePath() },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('exit', (code) => {
      if (code !== 0) return reject(new Error(`Lighthouse exit ${code}: ${stderr.slice(-400)}`));
      const lhr = JSON.parse(fs.readFileSync(`${outBase}.report.json`, 'utf8'));
      const finalUrl = lhr.finalDisplayedUrl || lhr.finalUrl || '';
      if (expectAuthenticated && finalUrl.includes('/login')) {
        return reject(new Error(`Authenticated benchmark redirected to login: ${url} -> ${finalUrl}`));
      }
      const a = lhr.audits;
      const items = a['network-requests']?.details?.items || [];
      const sum = (pred) => items.filter(pred).reduce((acc, x) => acc + (x.transferSize || 0), 0);
      const lcpNode = (a['lcp-breakdown-insight']?.details?.items || []).find((i) => i.type === 'node');
      resolve({
        finalUrl,
        lcpElement: lcpNode?.nodeLabel ? String(lcpNode.nodeLabel).slice(0, 60) : 'n/a',
        score: Math.round((lhr.categories.performance.score || 0) * 100),
        fcpMs: Math.round(a['first-contentful-paint']?.numericValue || 0),
        lcpMs: Math.round(a['largest-contentful-paint']?.numericValue || 0),
        tbtMs: Math.round(a['total-blocking-time']?.numericValue || 0),
        cls: Number((a['cumulative-layout-shift']?.numericValue || 0).toFixed(4)),
        ttfbMs: Math.round(a['server-response-time']?.numericValue || 0),
        jsTransferKB: Number((sum((r) => r.resourceType === 'Script') / 1024).toFixed(1)),
        cssTransferKB: Number((sum((r) => r.resourceType === 'Stylesheet') / 1024).toFixed(1)),
        fontTransferKB: Number((sum((r) => r.resourceType === 'Font') / 1024).toFixed(1)),
        totalRequests: items.length,
        apiRequests: items.filter((r) => (r.url || '').includes('/api/v1/')).length,
      });
    });
  });
}

async function main() {
  const apiProc = spawn(process.execPath, ['dist/server.js'], {
    cwd: path.resolve('server'),
    env: { ...process.env, PORT: '5000', CLIENT_URL: APP_URL, AI_PROVIDER: 'fake' },
    stdio: 'ignore',
  });
  const clientProc = spawn(process.execPath, ['server-prod.mjs'], {
    cwd: path.resolve('client'),
    env: { ...process.env, PORT: '3100', HOST: 'localhost' },
    stdio: 'ignore',
  });

  let browser;
  const summary = { generatedAt: new Date().toISOString(), runsMobile: RUNS_MOBILE, runsDesktop: RUNS_DESKTOP, routes: [] };
  try {
    await Promise.all([waitForHealth(`${API_URL}/api/v1/health`), waitForHealth(`${APP_URL}/healthz`)]);

    // 1. Public routes (cold browser per run, zero external AI)
    for (const [slug, route] of [['landing', '/'], ['login', '/login'], ['sign', '/sign']]) {
      for (const preset of ['mobile', 'desktop']) {
        const count = preset === 'mobile' ? RUNS_MOBILE : RUNS_DESKTOP;
        const runs = [];
        for (let i = 1; i <= count; i++) {
          const outBase = path.join(OUT_DIR, `${slug}-${preset}-run${i}`);
          const rec = await runLighthouseCli({ url: `${APP_URL}${route}`, preset, outBase, useCdpPort: false });
          runs.push(rec);
          console.log(`[public] ${route} [${preset}] #${i}: score=${rec.score} LCP=${rec.lcpMs}ms TBT=${rec.tbtMs}ms CLS=${rec.cls}`);
        }
        summary.routes.push({
          route,
          preset,
          auth: false,
          score: stats(runs.map((r) => r.score)),
          lcpMs: stats(runs.map((r) => r.lcpMs)),
          tbtMs: stats(runs.map((r) => r.tbtMs)),
          cls: stats(runs.map((r) => r.cls)),
          apiRequests: median(runs.map((r) => r.apiRequests)),
          jsTransferKB: median(runs.map((r) => r.jsTransferKB)),
          runs,
        });
      }
    }

    // 2. Authenticated routes (persistent default context so CDP Lighthouse inherits HttpOnly cookie)
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'a2m-lh-rc4-'));
    browser = await chromium.launchPersistentContext(userDataDir, {
      headless: true,
      viewport: { width: 1280, height: 800 },
      args: [`--remote-debugging-port=${CDP_PORT}`, '--no-sandbox', '--disable-dev-shm-usage'],
    });
    const page = browser.pages()[0] || await browser.newPage();
    const cdp = await browser.newCDPSession(page);
    await page.goto(`${APP_URL}/login`, { waitUntil: 'networkidle' });
    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/app');
    await page.goto(`${APP_URL}/app/agreements`, { waitUntil: 'networkidle' });
    const detailPath = await page.locator('a[href^="/app/agreements/"]').first().getAttribute('href');
    if (!detailPath) throw new Error('Could not resolve synthetic agreement detail route.');

    const authRoutes = [
      ['dashboard', '/app'],
      ['agreements', '/app/agreements'],
      ['wizard', '/app/new'],
      ['detail', detailPath],
      ['documents', '/app/documents'],
    ];

    for (const [slug, route] of authRoutes) {
      for (const preset of ['mobile', 'desktop']) {
        const count = preset === 'mobile' ? RUNS_MOBILE : RUNS_DESKTOP;
        const runs = [];
        for (let i = 1; i <= count; i++) {
          await cdp.send('Network.clearBrowserCache');
          const outBase = path.join(OUT_DIR, `${slug}-${preset}-run${i}`);
          const rec = await runLighthouseCli({
            url: `${APP_URL}${route}`,
            preset,
            outBase,
            useCdpPort: true,
            expectAuthenticated: true,
          });
          runs.push(rec);
          console.log(`[auth] ${route} [${preset}] #${i}: score=${rec.score} LCP=${rec.lcpMs}ms TBT=${rec.tbtMs}ms CLS=${rec.cls} JS=${rec.jsTransferKB}kB API=${rec.apiRequests} el="${rec.lcpElement}"`);
        }
        summary.routes.push({
          route,
          preset,
          auth: true,
          score: stats(runs.map((r) => r.score)),
          lcpMs: stats(runs.map((r) => r.lcpMs)),
          tbtMs: stats(runs.map((r) => r.tbtMs)),
          cls: stats(runs.map((r) => r.cls)),
          apiRequests: median(runs.map((r) => r.apiRequests)),
          jsTransferKB: median(runs.map((r) => r.jsTransferKB)),
          runs,
        });
      }
    }

    fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2));
    const lines = [
      '# RC-4 Linux Lighthouse Benchmark Summary',
      '',
      '| Route | Preset | Score (min / med / max) | LCP ms (min / med / max) | TBT ms (med) | CLS (max) | JS kB | API |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |',
      ...summary.routes.map((r) =>
        `| \`${r.route}\` | ${r.preset} | ${r.score.min} / **${r.score.median}** / ${r.score.max} | ${r.lcpMs.min} / **${r.lcpMs.median}** / ${r.lcpMs.max} | ${r.tbtMs.median} | ${r.cls.max} | ${r.jsTransferKB} | ${r.apiRequests} |`
      ),
    ];
    fs.writeFileSync(path.join(OUT_DIR, 'SUMMARY.md'), `${lines.join('\n')}\n`);
  } finally {
    if (browser) await browser.close();
    apiProc.kill();
    clientProc.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
