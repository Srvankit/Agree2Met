import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

const APP_URL = (process.env.PROD_APP_URL || 'https://app.agree2met.localhost').replace(/\/+$/, '');
const API_URL = (process.env.PROD_API_URL || 'https://api.agree2met.localhost').replace(/\/+$/, '');
const S3_ORIGIN = (process.env.PROD_S3_ORIGIN || 'https://s3.agree2met.localhost').replace(/\/+$/, '');
const EXPECTED_COOKIE_DOMAIN = process.env.PROD_COOKIE_DOMAIN || '.agree2met.localhost';
const OWNER_EMAIL = process.env.INITIAL_OWNER_EMAIL || 'ci-owner@example.com';
const OWNER_PASSWORD = process.env.INITIAL_OWNER_PASSWORD || '';
const COMPOSE_ENV_FILE = process.env.PROD_COMPOSE_ENV_FILE || '.env.production';

// Valid 1x1 PNG pixel (67 bytes) for attachment upload & S3-origin <img> CSP preview verification
const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const MINIMAL_PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000052 00000 n \n0000000101 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n169\n%%EOF\n',
  'utf8',
);

interface TelemetryBucket {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: Array<{ url: string; method: string; errorText: string }>;
  httpServerErrors: Array<{ url: string; status: number }>;
  cspViolations: Array<{
    violatedDirective: string;
    effectiveDirective: string;
    blockedURI: string;
    sourceFile: string;
    lineNumber: number;
  }>;
}

async function attachTelemetry(page: Page, bucket: TelemetryBucket): Promise<void> {
  await page.addInitScript(() => {
    const win = window as unknown as {
      __cspViolations?: Array<{
        violatedDirective: string;
        effectiveDirective: string;
        blockedURI: string;
        sourceFile: string;
        lineNumber: number;
      }>;
    };
    win.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      win.__cspViolations?.push({
        violatedDirective: event.violatedDirective,
        effectiveDirective: event.effectiveDirective,
        blockedURI: event.blockedURI,
        sourceFile: event.sourceFile,
        lineNumber: event.lineNumber,
      });
    });
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      bucket.consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    bucket.pageErrors.push(err.message);
  });
  page.on('requestfailed', (req) => {
    bucket.failedRequests.push({
      url: req.url(),
      method: req.method(),
      errorText: req.failure()?.errorText || 'unknown',
    });
  });
  page.on('response', (res) => {
    if (res.status() >= 500) {
      bucket.httpServerErrors.push({ url: res.url(), status: res.status() });
    }
  });
}

async function collectCspViolations(page: Page, bucket: TelemetryBucket): Promise<void> {
  const captured = await page.evaluate(() => {
    const win = window as unknown as {
      __cspViolations?: TelemetryBucket['cspViolations'];
    };
    return win.__cspViolations ?? [];
  });
  for (const item of captured) {
    bucket.cspViolations.push(item);
  }
}

function queryMailpitJson<T>(apiPath: string): T {
  const raw = execFileSync(
    'docker',
    [
      'compose',
      '-f',
      'docker-compose.prod.yml',
      '-f',
      'ops/ci/docker-compose.ci-prod.yml',
      '--env-file',
      COMPOSE_ENV_FILE,
      'exec',
      '-T',
      'mailpit',
      'wget',
      '-qO-',
      `http://127.0.0.1:8025/api/v1${apiPath}`,
    ],
    { encoding: 'utf8', timeout: 15_000 },
  );
  return JSON.parse(raw) as T;
}

async function waitForInternalMailpitMessage(
  recipientEmail: string,
  subjectNeedle: string,
): Promise<{ detail: { HTML?: string; Text?: string; Subject?: string } }> {
  let matchedDetail: { HTML?: string; Text?: string; Subject?: string } | null = null;

  await expect(async () => {
    const list = queryMailpitJson<{
      messages?: Array<{
        ID: string;
        Subject?: string;
        To?: Array<{ Address?: string }>;
      }>;
    }>('/messages?limit=50');

    const hit = (list.messages ?? []).find(
      (msg) =>
        (msg.To ?? []).some((to) => String(to.Address || '').toLowerCase() === recipientEmail.toLowerCase()) &&
        String(msg.Subject || '').includes(subjectNeedle),
    );
    expect(hit, `Expected Mailpit email for ${recipientEmail} matching "${subjectNeedle}"`).toBeTruthy();

    matchedDetail = queryMailpitJson<{ HTML?: string; Text?: string; Subject?: string }>(
      `/message/${hit!.ID}`,
    );
  }).toPass({ timeout: 45_000, intervals: [1_000] });

  return { detail: matchedDetail! };
}

async function drawSignatureOnCanvas(page: Page): Promise<void> {
  const canvas = page.locator('canvas[aria-label="Draw your signature"]');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  const cx = box!.x + box!.width * 0.25;
  const cy = box!.y + box!.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 12, { steps: 10 });
  await page.mouse.move(cx + 140, cy - 10, { steps: 10 });
  await page.mouse.up();
}

test.describe('Production Stack HTTPS Smoke, Cookies, CSP & Full E2E Flow', () => {
  test('verifies landing-first auth flow, invite-only registration, subdomain cookies, CSP=0, attachments (PDF+PNG), signing -> executed PDF, AI off, notifications, and logout', async ({
    browser,
    context,
    page,
  }) => {
    if (!OWNER_PASSWORD) {
      throw new Error('INITIAL_OWNER_PASSWORD must be provided for prod-smoke verification');
    }

    const telemetry: TelemetryBucket = {
      consoleErrors: [],
      pageErrors: [],
      failedRequests: [],
      httpServerErrors: [],
      cspViolations: [],
    };
    await attachTelemetry(page, telemetry);

    // 0a. Public Landing (/) renders cleanly when logged out, loads webfonts, toggles theme with 0 CSP violations
    await page.goto(`${APP_URL}/`);
    await page.waitForLoadState('networkidle');
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(
      page.getByRole('heading', { level: 1, name: /Clear agreements, from first draft to signature/i }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible();
    await expect(page.getByTestId('landing-invite-only-note')).toHaveText(
      /Registration is by invitation during the beta/i,
    );
    await expect(page.getByRole('link', { name: /Have an invitation\? Sign up/i }).first()).toBeVisible();
    await expect(page.getByText(/Demo mode/i)).toHaveCount(0);
    await expect(page.getByText(/No access token provided/i)).toHaveCount(0);

    const landingFonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return document.fonts.size;
    });
    expect(landingFonts).toBeGreaterThan(0);

    await page.getByRole('button', { name: /Switch to dark theme/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: /Switch to light theme/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await collectCspViolations(page, telemetry);

    // 0b. Unauthenticated /app redirects to /login?redirect=%2Fapp without "No access token provided" or demo leakage
    await page.goto(`${APP_URL}/app`);
    await page.waitForURL((url) => url.origin === APP_URL && url.pathname === '/login');
    expect(new URL(page.url()).searchParams.get('redirect')).toBe('/app');
    await expect(page.getByTestId('auth-redirect-reason')).toHaveText(/Please log in to continue/i);
    await expect(page.getByTestId('auth-demo-banner')).toHaveCount(0);
    await expect(page.getByText(/alex@agree2met\.com/i)).toHaveCount(0);
    await expect(page.getByText(/No access token provided/i)).toHaveCount(0);

    // 1. Invite-only registration mode + anti-enumeration parity check
    const modeRes = await page.request.get(`${API_URL}/api/v1/auth/registration-mode`);
    expect(modeRes.status()).toBe(200);
    expect(await modeRes.json()).toMatchObject({ success: true, data: { mode: 'invite-only' } });

    await page.goto(`${APP_URL}/register`);
    await page.waitForLoadState('networkidle');
    await expect(
      page.getByRole('heading', { level: 1, name: /Have an invitation\? Sign up/i }),
    ).toBeVisible();
    await expect(page.getByTestId('registration-invite-only-notice')).toBeVisible();
    await expect(page.getByLabel('Invitation token (optional for approved emails)')).toBeVisible();

    const probeRegRes = await page.request.post(`${API_URL}/api/v1/auth/register`, {
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/json',
      },
      data: {
        firstName: 'Uninvited',
        lastName: 'Probe',
        email: `uninvited-${Date.now()}@example.com`,
        password: 'UninvitedStrongPassword#2026!',
        organizationName: 'Probe Org',
      },
    });
    expect(probeRegRes.status()).toBe(201);
    const probeRegJson = await probeRegRes.json();
    expect(String(probeRegJson?.message || '')).toMatch(
      /If this email is not already registered, a verification link has been sent/i,
    );
    await collectCspViolations(page, telemetry);

    // 2. Login via HTTPS UI -> verify /app landing, cross-subdomain cookies & persistence across reload
    await page.goto(`${APP_URL}/login`);
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill(OWNER_EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(OWNER_PASSWORD);
    const [statsRes, unreadRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/dashboard/stats') && res.status() === 200),
      page.waitForResponse((res) => res.url().includes('/api/v1/notifications/unread-count') && res.status() === 200),
      page.waitForURL((url) => url.origin === APP_URL && url.pathname === '/app'),
      page.getByRole('button', { name: 'Sign in' }).click(),
    ]);
    expect(statsRes.ok()).toBe(true);
    expect(unreadRes.ok()).toBe(true);
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/No access token provided/i)).toHaveCount(0);
    await expect(page.getByText(/Demo mode/i)).toHaveCount(0);

    const appCookies = await context.cookies([APP_URL, API_URL, `${API_URL}/api/v1/auth`]);
    const accessCookie = appCookies.find((c) => c.name === 'access_token');
    const refreshCookie = appCookies.find((c) => c.name === 'refresh_token');
    const csrfCookie = appCookies.find((c) => c.name === 'csrf_token');

    expect(accessCookie, 'access_token cookie must be present').toBeTruthy();
    expect(accessCookie!.httpOnly).toBe(true);
    expect(accessCookie!.secure).toBe(true);
    expect(accessCookie!.sameSite).toBe('Strict');
    expect(accessCookie!.path).toBe('/');
    expect(accessCookie!.domain).toBe(EXPECTED_COOKIE_DOMAIN);

    expect(refreshCookie, 'refresh_token cookie must be present').toBeTruthy();
    expect(refreshCookie!.httpOnly).toBe(true);
    expect(refreshCookie!.secure).toBe(true);
    expect(refreshCookie!.sameSite).toBe('Strict');
    expect(refreshCookie!.path).toBe('/api/v1/auth');
    expect(refreshCookie!.domain).toBe(EXPECTED_COOKIE_DOMAIN);

    expect(csrfCookie, 'csrf_token cookie must be present').toBeTruthy();
    expect(csrfCookie!.httpOnly).toBe(false);
    expect(csrfCookie!.secure).toBe(true);
    expect(csrfCookie!.sameSite).toBe('Strict');
    expect(csrfCookie!.path).toBe('/');
    expect(csrfCookie!.domain).toBe(EXPECTED_COOKIE_DOMAIN);

    // Session persistence across hard reload + authenticated Landing CTA check + webfont load verification
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/dashboard/stats') && res.status() === 200),
      page.waitForResponse((res) => res.url().includes('/api/v1/notifications/unread-count') && res.status() === 200),
      page.reload(),
    ]);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button', { name: 'Open notifications' })).toBeVisible();
    await page.goto(`${APP_URL}/`);
    await page.waitForLoadState('networkidle');
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.getByRole('link', { name: 'Go to dashboard' }).first()).toBeVisible();
    const loadedFonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return document.fonts.size;
    });
    expect(loadedFonts).toBeGreaterThan(0);
    await collectCspViolations(page, telemetry);

    // 3. Theme toggle check under strict Caddy CSP (no style/script violations)
    await page.goto(`${APP_URL}/app/settings`);
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Appearance' }).click();
    const themeSelect = page.locator('main').getByLabel('Theme');
    await themeSelect.selectOption('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await themeSelect.selectOption('light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await collectCspViolations(page, telemetry);

    // 4. AI Assistant off state (AI_PROVIDER=off)
    await page.goto(`${APP_URL}/app/ai`);
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('ai-not-configured-banner')).toBeVisible();
    await collectCspViolations(page, telemetry);

    // 5. Create agreement, upload clean PDF & PNG attachments, verify pdf.js + storage-origin <img> previews
    const signerEmail = `prod-smoke-signer-${Date.now()}@example.com`;
    const agTitle = `Prod Smoke Agreement ${Date.now()}`;

    await page.goto(`${APP_URL}/app/new`);
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Agreement name').fill(agTitle);
    const nextMonth = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    await page.getByLabel('Deadline / Expiration date').fill(nextMonth);
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.getByLabel('Full name / organization').nth(0).fill('Prod Smoke Signer');
    await page.getByLabel('Email address').nth(0).fill(signerEmail);
    await page.getByLabel('Full name / organization').nth(1).fill('Prod Smoke Observer');
    await page.getByLabel('Email address').nth(1).fill(`prod-smoke-obs-${Date.now()}@example.com`);
    await page.getByLabel('Role').nth(1).selectOption('VIEWER');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.getByRole('button', { name: 'Save as draft' }).click();
    await page.waitForURL(`${APP_URL}/app/agreements/**`);
    const agreementUrl = page.url();

    // Upload both PDF and PNG on Files tab cleanly (ClamAV scans both under --profile clamav)
    await page.getByRole('tab', { name: 'Files' }).click();
    const pdfAttName = `smoke-pdf-${Date.now()}.pdf`;
    await page.locator('input[aria-label="Upload attachment file"]').setInputFiles({
      name: pdfAttName,
      mimeType: 'application/pdf',
      buffer: MINIMAL_PDF_BYTES,
    });
    await expect(page.getByText(pdfAttName)).toBeVisible({ timeout: 25_000 });

    const pngAttName = `smoke-img-${Date.now()}.png`;
    await page.locator('input[aria-label="Upload attachment file"]').setInputFiles({
      name: pngAttName,
      mimeType: 'image/png',
      buffer: TINY_PNG_BYTES,
    });
    await expect(page.getByText(pngAttName)).toBeVisible({ timeout: 25_000 });

    // Preview PDF via /pdf.worker.min.mjs
    await page
      .locator('[class*="notification"]', { hasText: pdfAttName })
      .getByRole('button', { name: 'Preview' })
      .click();
    const pdfCanvas = page.locator('dialog[open] canvas, [role="dialog"] canvas').first();
    await expect(pdfCanvas).toBeVisible({ timeout: 20_000 });
    const canvasBox = await pdfCanvas.boundingBox();
    expect(canvasBox?.width ?? 0).toBeGreaterThan(0);
    await page.keyboard.press('Escape');

    // Preview PNG via storage-origin presigned HTTPS URL (CSP img-src & S3 CORS)
    await page
      .locator('[class*="notification"]', { hasText: pngAttName })
      .getByRole('button', { name: 'Preview' })
      .click();
    const imgPreview = page.locator('dialog[open] img, [role="dialog"] img').first();
    await expect(imgPreview).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () =>
        imgPreview.evaluate((el: HTMLImageElement) => ({
          complete: el.complete,
          naturalWidth: el.naturalWidth,
          src: el.currentSrc || el.src,
        })),
      )
      .toMatchObject({ complete: true, naturalWidth: 1 });
    const imgSrc = await imgPreview.getAttribute('src');
    expect(imgSrc || '').toContain(S3_ORIGIN);
    await page.keyboard.press('Escape');
    await collectCspViolations(page, telemetry);

    // 6. Send for signature -> sign via isolated signer context -> Executed PDF + Notifications smoke
    await page.getByRole('tab', { name: 'Overview' }).click();
    await page.getByRole('button', { name: 'Send for signature' }).click();
    await page.getByRole('button', { name: 'Send invitations' }).click();
    await expect(page.getByText(/Awaiting signatures/i).first()).toBeVisible();

    const { detail } = await waitForInternalMailpitMessage(signerEmail, 'Signature requested');
    const linkMatch = `${detail.HTML || ''}\n${detail.Text || ''}`.match(/\/sign#([A-Za-z0-9._-]+)/);
    expect(linkMatch).not.toBeNull();

    const signerContext = await browser.newContext({ ignoreHTTPSErrors: true });
    const signerPage = await signerContext.newPage();
    const signerTelemetry: TelemetryBucket = {
      consoleErrors: [],
      pageErrors: [],
      failedRequests: [],
      httpServerErrors: [],
      cspViolations: [],
    };
    await attachTelemetry(signerPage, signerTelemetry);

    try {
      await signerPage.goto(`${APP_URL}/sign#${linkMatch![1]}`);
      await signerPage.waitForLoadState('networkidle');
      await expect(signerPage.getByText('Electronic consent')).toBeVisible();
      await expect(signerPage.getByRole('heading', { level: 1, name: agTitle })).toBeVisible();
      await signerPage.locator('input[type="checkbox"]').check();
      await signerPage.getByRole('button', { name: /Review document/i }).click();
      await signerPage.getByRole('button', { name: /Continue to signature/i }).click();
      await drawSignatureOnCanvas(signerPage);
      await signerPage.getByRole('button', { name: 'Confirm & sign' }).click();
      await expect(signerPage.getByRole('heading', { name: 'Signature Recorded' })).toBeVisible();
      await collectCspViolations(signerPage, signerTelemetry);
    } finally {
      await signerContext.close();
    }

    expect(signerTelemetry.cspViolations, 'Zero CSP violations in signing flow').toEqual([]);
    expect(signerTelemetry.pageErrors, 'Zero uncaught page errors in signing flow').toEqual([]);
    expect(signerTelemetry.consoleErrors, 'Zero console errors in signing flow').toEqual([]);
    expect(signerTelemetry.failedRequests, 'Zero failed requests in signing flow').toEqual([]);
    expect(signerTelemetry.httpServerErrors, 'Zero >=500 HTTP responses in signing flow').toEqual([]);

    // Reload owner agreement until Completed & Executed PDF is READY
    let docsApiPayload: Array<{
      id: string;
      documentType: string;
      status: string;
      pageCount?: number;
      sha256?: string;
    }> = [];

    page.on('response', async (res) => {
      try {
        const pathname = new URL(res.url()).pathname;
        if (
          /\/api\/v1\/agreements\/[^/]+\/documents$/.test(pathname) &&
          res.request().method() === 'GET' &&
          res.status() === 200
        ) {
          const json = await res.json();
          if (Array.isArray(json?.data)) {
            docsApiPayload = json.data;
          }
        }
      } catch {
        // Ignore body parse errors on redirected/preflight responses
      }
    });

    await expect(async () => {
      await page.goto(agreementUrl);
      await page.waitForLoadState('networkidle');
      await expect(page.getByText('Completed').first()).toBeVisible({ timeout: 5_000 });
      await page.getByRole('tab', { name: 'Documents', exact: true }).click();
      await expect(page.getByText('Executed PDF (with Certificate)')).toBeVisible({ timeout: 3_000 });
      await expect(page.getByText('READY').first()).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000, intervals: [1_500] });

    const [dlResponse] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/documents/') && res.url().includes('/download')),
      page.getByRole('button', { name: 'Download PDF' }).first().click(),
    ]);
    expect(dlResponse.status()).toBe(200);
    const dlJson = await dlResponse.json();
    const downloadUrl = dlJson?.data?.downloadUrl as string | undefined;
    expect(downloadUrl).toBeTruthy();

    const pdfRes = await page.request.get(downloadUrl!);
    expect(pdfRes.status()).toBe(200);
    const pdfBytes = await pdfRes.body();
    expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    const sha256 = crypto.createHash('sha256').update(pdfBytes).digest('hex');
    const executedMeta = docsApiPayload.find((d) => d.documentType === 'EXECUTED_PDF') || docsApiPayload[0];
    if (executedMeta?.sha256) {
      expect(sha256).toBe(executedMeta.sha256);
    }
    const regexPageCount = (pdfBytes.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
    const reportedPageCount = executedMeta?.pageCount ?? regexPageCount;
    expect(reportedPageCount).toBeGreaterThanOrEqual(1);

    if (process.env.EXECUTED_PDF_PROOF_OUT) {
      fs.writeFileSync(
        process.env.EXECUTED_PDF_PROOF_OUT,
        JSON.stringify(
          {
            bytes: pdfBytes.length,
            pageCount: reportedPageCount,
            sha256,
            downloadOrigin: new URL(downloadUrl!).origin,
          },
          null,
          2,
        ),
      );
    }

    // Notifications smoke
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Open notifications' }).click();
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
    const markReadBtns = page.getByRole('button', { name: /^Mark .* as read$/ });
    const countBefore = await markReadBtns.count();
    expect(countBefore).toBeGreaterThanOrEqual(1);
    await markReadBtns.first().click();
    await expect(markReadBtns).toHaveCount(countBefore - 1);

    // Logout -> returns to / Landing and blocks /app again
    await page.locator('aside').getByRole('button', { name: new RegExp(OWNER_EMAIL, 'i') }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.waitForURL((url) => url.origin === APP_URL && url.pathname === '/');
    await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible();
    await page.goto(`${APP_URL}/app`);
    await page.waitForURL((url) => url.origin === APP_URL && url.pathname === '/login');

    await collectCspViolations(page, telemetry);

    expect(telemetry.cspViolations, 'Zero CSP violations in owner smoke flow').toEqual([]);
    expect(telemetry.pageErrors, 'Zero uncaught page errors in owner smoke flow').toEqual([]);
    expect(telemetry.consoleErrors, 'Zero console errors in owner smoke flow').toEqual([]);
    expect(telemetry.failedRequests, 'Zero failed network requests in owner smoke flow').toEqual([]);
    expect(telemetry.httpServerErrors, 'Zero >=500 HTTP responses in owner smoke flow').toEqual([]);
  });
});
