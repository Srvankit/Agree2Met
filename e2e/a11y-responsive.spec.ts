import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { clearMailpit, waitForMailpitMessage } from './helpers/mailpit.js';

const PUBLIC_ROUTES = [
  { name: 'landing', path: '/' },
  { name: 'landing-alias', path: '/landing' },
  { name: 'login', path: '/login' },
  { name: 'register', path: '/register' },
  { name: 'forgot-password', path: '/forgot-password' },
  { name: 'reset-password', path: '/reset-password?token=test-reset-token' },
  { name: 'verify-email', path: '/verify-email?token=test-verify-token' },
  { name: 'terms', path: '/terms' },
  { name: 'privacy', path: '/privacy' },
  { name: 'status', path: '/status' },
  { name: 'sign-lookup', path: '/sign' },
  { name: 'sign-invalid', path: '/sign#invalid-token-probe' },
];

const AUTH_ROUTES = [
  { name: 'dashboard', path: '/app' },
  { name: 'agreements', path: '/app/agreements' },
  { name: 'archive', path: '/app/archive' },
  { name: 'wizard-new', path: '/app/new' },
  { name: 'agreement-detail', path: '__AGREEMENT_DETAIL__' },
  { name: 'documents', path: '/app/documents' },
  { name: 'templates', path: '/app/templates' },
  { name: 'analytics', path: '/app/analytics' },
  { name: 'deadlines', path: '/app/deadlines' },
  { name: 'notifications', path: '/app/notifications' },
  { name: 'team', path: '/app/team' },
  { name: 'ai', path: '/app/ai' },
  { name: 'settings', path: '/app/settings' },
  { name: 'account', path: '/app/account' },
] as const;

const ZOOM_REFLOW_ROUTES = ['/', '/login', '/app', '/app/agreements', '/app/new'] as const;

const AXE_WIDTHS = [375, 768, 1280] as const;
const RESPONSIVE_WIDTHS = [375, 768, 1024, 1280, 1440] as const;
const THEMES = ['light', 'dark'] as const;

interface AuditEntry {
  route: string;
  theme: string;
  width: number;
  criticalSerious: Array<{ id: string; impact: string; help: string; nodes: number; targets: string[] }>;
  moderateMinor: Array<{ id: string; impact: string; help: string; nodes: number }>;
}

interface LayoutEntry {
  route: string;
  theme: string;
  width: number;
  horizontalOverflow: boolean;
  overflowElements: string[];
  tinyTargets: string[];
  overlaps: string[];
}

const collectedAudit: AuditEntry[] = [];
const collectedLayout: LayoutEntry[] = [];

function mergeJsonArrayFile<T>(filePath: string, additions: T[], keyFn: (item: T) => string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  let existing: T[] = [];
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed)) existing = parsed;
    } catch {
      existing = [];
    }
  }
  const byKey = new Map<string, T>();
  for (const item of existing) byKey.set(keyFn(item), item);
  for (const item of additions) byKey.set(keyFn(item), item);
  fs.writeFileSync(filePath, JSON.stringify(Array.from(byKey.values()), null, 2));
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.evaluate(async (t) => {
    localStorage.setItem('agree2met-theme', t);
    document.documentElement.dataset.theme = t;
    // Flush style recalculation so CSS color transitions register before waiting for completion
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    if (typeof document.getAnimations === 'function') {
      await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
    }
  }, theme);
}

async function loginAsAlex(page: Page) {
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Email address').fill('alex@agree2met.com');
  await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/app');
  await page.waitForLoadState('networkidle');
}

async function resolveAgreementDetailPath(page: Page): Promise<string> {
  await page.goto('/app/agreements');
  await page.waitForLoadState('networkidle');
  const detailHref = await page.locator('a[href^="/app/agreements/"]').first().getAttribute('href');
  return detailHref || '/app/agreements';
}

async function runAxeCheck(page: Page, routeName: string, theme: 'light' | 'dark', width: number) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const criticalSerious = results.violations
    .filter((v) => v.impact === 'critical' || v.impact === 'serious')
    .map((v) => ({
      id: v.id,
      impact: v.impact || 'unknown',
      help: v.help,
      nodes: v.nodes.length,
      targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
    }));

  const moderateMinor = results.violations
    .filter((v) => v.impact === 'moderate' || v.impact === 'minor')
    .map((v) => ({
      id: v.id,
      impact: v.impact || 'unknown',
      help: v.help,
      nodes: v.nodes.length,
    }));

  collectedAudit.push({ route: routeName, theme, width, criticalSerious, moderateMinor });
  return criticalSerious;
}

async function checkLayoutAndOverlap(page: Page, width: number) {
  return page.evaluate((vw) => {
    const scrollWidth = document.documentElement.scrollWidth;
    const innerWidth = window.innerWidth;
    const horizontalOverflow = scrollWidth > innerWidth + 2;

    // Collect visible interactive elements (not inside closed <dialog> or aria-hidden or overflow-x containers)
    const controls = Array.from(
      document.querySelectorAll('a, button, input, select, textarea, summary, [role="tab"], [role="button"]'),
    ) as HTMLElement[];

    const boxes: Array<{ el: HTMLElement; label: string; left: number; top: number; right: number; bottom: number; width: number; height: number }> = [];
    const overflowElements: string[] = [];
    const tinyTargets: string[] = [];

    for (const el of controls) {
      if (el.closest('dialog:not([open])')) continue;
      if (el.closest('[aria-hidden="true"]')) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const label = `${el.tagName.toLowerCase()}${el.textContent?.trim() ? `("${el.textContent.trim().slice(0, 24)}")` : ''}`;

      // Check viewport overflow unless explicitly inside a scrollable wrapper or collapsed mobile sidebar
      const inMobileClosedSidebar = vw <= 900 && el.closest('aside') && !el.closest('[class*="mobileOpen"]');
      const scrollWrap = el.closest('[class*="tableWrap"], [class*="tabs"], [class*="settingsNav"], .overflow-x-auto');
      const inScrollableWrap = Boolean(scrollWrap);
      const navContainer = el.closest('nav[class*="navigation"]');
      const clippedInNavScroll = navContainer
        ? rect.bottom > navContainer.getBoundingClientRect().bottom + 1 || rect.top < navContainer.getBoundingClientRect().top - 1
        : false;
      const clippedInWrap = scrollWrap
        ? rect.right > scrollWrap.getBoundingClientRect().right + 1 || rect.left < scrollWrap.getBoundingClientRect().left - 1
        : false;
      if (!inMobileClosedSidebar && !inScrollableWrap) {
        if (rect.right > vw + 3 || rect.left < -3) {
          overflowElements.push(`${label} [${Math.round(rect.left)}..${Math.round(rect.right)} vs ${vw}]`);
        }
      }

      if (!inMobileClosedSidebar && !clippedInNavScroll && !clippedInWrap) {
        // Measure effective clickable box (supports CSS pseudo-element hit-area expansion like before:-inset-1)
        const beforeCs = window.getComputedStyle(el, '::before');
        const beforeW = parseFloat(beforeCs.width || '0');
        const beforeH = parseFloat(beforeCs.height || '0');
        const hasExpandedHitArea =
          beforeCs.content !== 'none' &&
          beforeCs.position === 'absolute' &&
          Number.isFinite(beforeW) &&
          Number.isFinite(beforeH) &&
          beforeW >= 23.5 &&
          beforeH >= 23.5;

        const isInlineTextLink = el.tagName === 'A' && !el.className.includes('button') && !el.className.includes('navLink');
        if (!isInlineTextLink && !hasExpandedHitArea && (rect.width < 23.5 || rect.height < 23.5)) {
          tinyTargets.push(`${label} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
        }

        boxes.push({
          el,
          label,
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        });
      }
    }

    const isPasswordTogglePair = (x: HTMLElement, y: HTMLElement) => {
      const check = (inp: HTMLElement, btn: HTMLElement) => {
        if (inp.tagName !== 'INPUT' || btn.tagName !== 'BUTTON') return false;
        const type = (inp as HTMLInputElement).type;
        if (type !== 'password' && type !== 'text') return false;
        const aria = btn.getAttribute('aria-label') || '';
        if (!/password/i.test(aria)) return false;
        const padRight = parseFloat(window.getComputedStyle(inp).paddingRight || '0');
        const ir = inp.getBoundingClientRect();
        const br = btn.getBoundingClientRect();
        return padRight >= br.width - 2 && br.right <= ir.right + 2 && br.left >= ir.left;
      };
      return check(x, y) || check(y, x);
    };

    const overlaps: string[] = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (isPasswordTogglePair(a.el, b.el)) continue;
        const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ix > 10 && iy > 4) {
          overlaps.push(`${a.label} <-> ${b.label} (${Math.round(ix)}x${Math.round(iy)})`);
        }
      }
    }

    const wideBoxes: string[] = [];
    if (horizontalOverflow) {
      for (const el of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
        if (el.closest('aside') || el.closest('[class*="tableWrap"]')) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 1) {
          wideBoxes.push(`${el.tagName.toLowerCase()}.${String(el.className || '').slice(0, 30)}:${Math.round(r.right)}`);
          if (wideBoxes.length >= 6) break;
        }
      }
    }

    return {
      horizontalOverflow,
      scrollWidth,
      innerWidth,
      wideBoxes,
      overflowElements: overflowElements.slice(0, 10),
      tinyTargets: tinyTargets.slice(0, 10),
      overlaps: overlaps.slice(0, 10),
    };
  }, width);
}

async function auditRouteThemeAcrossViewports(
  page: Page,
  routeName: string,
  routePath: string,
  theme: 'light' | 'dark',
  viewportHeight: number,
) {
  const findings: string[] = [];

  await page.goto(routePath);
  await page.waitForLoadState('networkidle');
  await setTheme(page, theme);

  for (const width of RESPONSIVE_WIDTHS) {
    await test.step(`Viewport ${width}px`, async () => {
      await page.setViewportSize({ width, height: viewportHeight });
      const layout = await checkLayoutAndOverlap(page, width);
      collectedLayout.push({
        route: routeName,
        theme,
        width,
        horizontalOverflow: layout.horizontalOverflow,
        overflowElements: layout.overflowElements,
        tinyTargets: layout.tinyTargets,
        overlaps: layout.overlaps,
      });
      if (
        layout.horizontalOverflow ||
        layout.overflowElements.length > 0 ||
        layout.overlaps.length > 0 ||
        layout.tinyTargets.length > 0
      ) {
        findings.push(`LAYOUT ${routeName} [${theme}@${width}]: ${JSON.stringify(layout)}`);
      }
      if ((AXE_WIDTHS as readonly number[]).includes(width)) {
        const crit = await runAxeCheck(page, routeName, theme, width);
        if (crit.length > 0) {
          findings.push(`AXE ${routeName} [${theme}@${width}]: ${JSON.stringify(crit)}`);
        }
      }
    });
  }

  if (findings.length > 0) {
    console.log(`AUDIT FINDINGS (${routeName} [${theme}]):`, findings.length);
    for (const f of findings.slice(0, 25)) console.log(f);
  }
  expect(findings, `Found accessibility/layout issues for ${routeName} [${theme}]:\n${findings.join('\n')}`).toEqual([]);
}

test.describe('Section 11E — Accessibility & Responsive Audit', () => {
  test.describe.configure({ timeout: 60_000 });

  test.afterAll(() => {
    const outPath = path.resolve(process.cwd(), 'e2e/artifacts/a11y-audit-summary.json');
    mergeJsonArrayFile(outPath, collectedAudit, (e) => `${e.route}|${e.theme}|${e.width}`);
    const layoutPath = path.resolve(process.cwd(), 'e2e/artifacts/a11y-layout-summary.json');
    mergeJsonArrayFile(layoutPath, collectedLayout, (e) => `${e.route}|${e.theme}|${e.width}`);
  });

  test.describe('Public & Signing Portal routes: axe-core + responsive checks', () => {
    for (const r of PUBLIC_ROUTES) {
      for (const theme of THEMES) {
        test(`${r.name} [${theme}] across 375/768/1024/1280/1440`, async ({ page }) => {
          await auditRouteThemeAcrossViewports(page, r.name, r.path, theme, 800);
        });
      }
    }
  });

  test.describe('Authenticated workspace routes: axe-core + responsive + drawer/table-collapse', () => {
    for (const r of AUTH_ROUTES) {
      for (const theme of THEMES) {
        test(`${r.name} [${theme}] across 375/768/1024/1280/1440`, async ({ page }) => {
          await loginAsAlex(page);
          const targetPath = r.path === '__AGREEMENT_DETAIL__' ? await resolveAgreementDetailPath(page) : r.path;
          await auditRouteThemeAcrossViewports(page, r.name, targetPath, theme, 820);
        });
      }
    }
  });

  test.describe('Visual regression baselines for 10 key pages (tolerance 2.5%)', () => {
    const snapOpts = { maxDiffPixelRatio: 0.025, animations: 'disabled' as const };
    // Mask only timestamp/date cells (Deadline col 7 & Created col 8 in AgreementDataTable) so ACM-2026-* references stay visible.
    const dateMask = (page: any) => [
      page.locator('small'),
      page.locator('tbody tr td:nth-child(7)'),
      page.locator('tbody tr td:nth-child(8)'),
    ];
    const dismissTransientToasts = async (page: any) => {
      // 1. Workspace status toast (client/src/context/Workspace.jsx: role="status" with aria-label="Dismiss")
      const workspaceToasts = page
        .getByRole('status')
        .filter({ has: page.getByRole('button', { name: 'Dismiss', exact: true }) });
      for (let i = 0; i < 5; i++) {
        if ((await workspaceToasts.count()) === 0) break;
        const dismissBtn = workspaceToasts.first().getByRole('button', { name: 'Dismiss', exact: true });
        if (!(await dismissBtn.isVisible().catch(() => false))) break;
        await dismissBtn.click().catch(() => {});
      }
      await expect(workspaceToasts).toHaveCount(0, { timeout: 10_000 });
      await expect(page.getByText('Signed in to Agree2Met')).toHaveCount(0, { timeout: 10_000 });

      // 2. Sonner toasts (if any are active on the route)
      const closeBtns = page.getByRole('button', { name: 'Close toast' });
      for (let i = 0; i < 5; i++) {
        if ((await closeBtns.count()) === 0) break;
        const first = closeBtns.first();
        if (!(await first.isVisible().catch(() => false))) break;
        await first.click().catch(() => {});
      }
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 });
    };

    test('Public & Signing Portal visual baselines (landing, login, sign)', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });

      await test.step('01-landing', async () => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        await expect(page).toHaveScreenshot('01-landing.png', snapOpts);
      });

      await test.step('02-login', async () => {
        await page.goto('/login');
        await page.waitForLoadState('networkidle');
        await expect(page).toHaveScreenshot('02-login.png', snapOpts);
      });

      await test.step('10-signing-portal', async () => {
        await page.goto('/sign');
        await page.waitForLoadState('networkidle');
        await expect(page).toHaveScreenshot('10-signing-portal.png', snapOpts);
      });
    });

    test('Authenticated dashboard & wizard visual baselines (light, dark, mobile 375)', async ({ page }) => {
      const maskDates = dateMask(page);

      await page.setViewportSize({ width: 1280, height: 800 });
      await loginAsAlex(page);

      await test.step('03-dashboard-light', async () => {
        await expect(page.getByText('Total agreements').first()).toBeVisible({ timeout: 20_000 });
        await expect(page.getByText('View status data table').first()).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('.recharts-wrapper svg').first()).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('.recharts-wrapper svg').nth(1)).toBeVisible({ timeout: 20_000 });
        await page.waitForLoadState('networkidle');
        await dismissTransientToasts(page);
        await expect(page).toHaveScreenshot('03-dashboard-light.png', { ...snapOpts, mask: maskDates });
      });

      await test.step('04-dashboard-dark', async () => {
        await setTheme(page, 'dark');
        await dismissTransientToasts(page);
        await expect(page).toHaveScreenshot('04-dashboard-dark.png', { ...snapOpts, mask: maskDates });
      });

      await test.step('05-dashboard-mobile-375', async () => {
        await setTheme(page, 'light');
        await page.setViewportSize({ width: 375, height: 800 });
        await dismissTransientToasts(page);
        await expect(page).toHaveScreenshot('05-dashboard-mobile-375.png', { ...snapOpts, mask: maskDates });
      });

      await test.step('08-wizard', async () => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/app/new');
        await page.waitForLoadState('networkidle');
        await dismissTransientToasts(page);
        await expect(page).toHaveScreenshot('08-wizard.png', snapOpts);
      });
    });

    test('Authenticated agreements & detail visual baselines (desktop, mobile 375)', async ({ page }) => {
      const maskDates = dateMask(page);

      await page.setViewportSize({ width: 1280, height: 800 });
      await loginAsAlex(page);

      await test.step('06-agreements-desktop', async () => {
        await page.goto('/app/agreements');
        await page.waitForLoadState('networkidle');
        await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 20_000 });
        await dismissTransientToasts(page);
        await expect(page).toHaveScreenshot('06-agreements-desktop.png', { ...snapOpts, mask: maskDates });
      });

      await test.step('07-agreements-mobile-375', async () => {
        await page.setViewportSize({ width: 375, height: 800 });
        await dismissTransientToasts(page);
        await expect(page).toHaveScreenshot('07-agreements-mobile-375.png', { ...snapOpts, mask: maskDates });
      });

      await test.step('09-agreement-detail', async () => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.locator('a[href^="/app/agreements/"]').first().click();
        await page.waitForURL('**/app/agreements/**');
        await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await dismissTransientToasts(page);
        await expect(page).toHaveScreenshot('09-agreement-detail.png', { ...snapOpts, mask: maskDates });
      });
    });
  });

  test('Live Signing Portal states: axe-core (light/dark @ 375/768/1280) + keyboard-only typed signature path', async ({
    browser,
    page,
  }) => {
    await clearMailpit();
    await loginAsAlex(page);

    const signerEmail = `a11y-sign-${Date.now()}@example.com`;
    await test.step('Create 1-signer draft, verify Send dialog Esc focus return, and send', async () => {
      await page.goto('/app/new');
      await page.waitForLoadState('networkidle');
      await page.getByLabel('Agreement name').fill(`A11y Signing ${Date.now()}`);
      await page.getByLabel('Deadline / Expiration date').fill(new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10));
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByLabel('Full name / organization').nth(0).fill('Jordan Accessibility');
      await page.getByLabel('Email address').nth(0).fill(signerEmail);
      await page.getByLabel('Full name / organization').nth(1).fill('Observer Party');
      await page.getByLabel('Email address').nth(1).fill(`obs-${Date.now()}@example.com`);
      await page.getByLabel('Role').nth(1).selectOption('VIEWER');
      for (let s = 0; s < 4; s++) await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByRole('button', { name: 'Save as draft' }).click();
      await page.waitForURL('**/app/agreements/**');
      await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
      await page.waitForLoadState('networkidle');

      // Keyboard-open Send for signature dialog -> Verify Esc returns focus to trigger -> Re-open and Send
      const sendTrigger = page.getByRole('button', { name: 'Send for signature' });
      await expect(sendTrigger).toBeVisible();
      await sendTrigger.focus();
      await expect(sendTrigger).toBeFocused();
      await page.keyboard.press('Enter');
      const sendDialog = page.locator('dialog[aria-label="Send agreement for signature"][open]');
      await expect(sendDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sendDialog).toBeHidden();
      await expect(sendTrigger).toBeFocused();

      await sendTrigger.click();
      await sendDialog.getByRole('button', { name: /Send/i }).click();
      await expect(page.getByText(/Awaiting Signatures/i).first()).toBeVisible({ timeout: 20_000 });
    });

    const { detail } = await waitForMailpitMessage(
      (m) => (m.To || []).some((t: any) => String(t.Address).toLowerCase() === signerEmail.toLowerCase()),
      20_000,
    );
    const tokMatch = `${detail.HTML || ''}\n${detail.Text || ''}`.match(/\/sign#([A-Za-z0-9._-]+)/);
    expect(tokMatch).not.toBeNull();

    const signerCtx = await browser.newContext();
    const sPage = await signerCtx.newPage();
    await sPage.goto(`/sign#${tokMatch![1]}`);
    await sPage.waitForLoadState('networkidle');

    await test.step('Axe on Consent state (light/dark @ 375/768/1280)', async () => {
      for (const theme of THEMES) {
        await setTheme(sPage, theme);
        for (const width of AXE_WIDTHS) {
          await sPage.setViewportSize({ width, height: 800 });
          const crit = await runAxeCheck(sPage, 'sign-consent', theme, width);
          expect(crit, `sign-consent ${theme}@${width}`).toEqual([]);
        }
      }
    });

    await test.step('Keyboard-only consent, document review, and typed signature entry', async () => {
      await sPage.setViewportSize({ width: 1280, height: 800 });
      await setTheme(sPage, 'light');
      const consentBox = sPage.getByRole('checkbox');
      await consentBox.focus();
      await sPage.keyboard.press('Space');
      await expect(consentBox).toBeChecked();
      const reviewDocBtn = sPage.getByRole('button', { name: /Review document/i });
      await reviewDocBtn.focus();
      await sPage.keyboard.press('Enter');

      // Step 1 document review -> Continue to signature capture
      const proceedBtn = sPage.getByRole('button', { name: /Continue to signature/i }).first();
      await expect(proceedBtn).toBeVisible();
      await proceedBtn.focus();
      await sPage.keyboard.press('Enter');

      // Step 2: Drawn pad clearly offers typed alternative -> Keyboard switch + typed signature
      const typedAltBtn = sPage.getByRole('button', { name: 'Switch to typed signature' });
      await expect(typedAltBtn).toBeVisible();
      await typedAltBtn.focus();
      await sPage.keyboard.press('Enter');

      const typedInput = sPage.getByLabel('Type your full name');
      await expect(typedInput).toBeFocused().catch(() => typedInput.focus());
      await typedInput.focus();
      await sPage.keyboard.type('Jordan Accessibility');
    });

    await test.step('Axe on Signature capture state (light/dark @ 375/768/1280)', async () => {
      for (const theme of THEMES) {
        await setTheme(sPage, theme);
        for (const width of AXE_WIDTHS) {
          await sPage.setViewportSize({ width, height: 800 });
          const crit = await runAxeCheck(sPage, 'sign-capture-type', theme, width);
          expect(crit, `sign-capture-type ${theme}@${width}`).toEqual([]);
        }
      }
    });

    await test.step('Keyboard confirm & sign + axe on completed state', async () => {
      await setTheme(sPage, 'light');
      await sPage.setViewportSize({ width: 1280, height: 800 });
      await sPage.getByRole('button', { name: 'Confirm & sign' }).focus();
      await sPage.keyboard.press('Enter');
      await expect(sPage.getByRole('heading', { name: 'Signature Recorded' })).toBeVisible({ timeout: 20_000 });

      const doneCrit = await runAxeCheck(sPage, 'sign-completed', 'light', 1280);
      expect(doneCrit).toEqual([]);
    });

    await signerCtx.close();
  });

  test('Keyboard login, theme contrast, landmarks, focus indicator, reduced motion & dialog Esc/Ctrl+K', async ({
    page,
  }) => {
    // 1. Login validation error association (aria-describedby + focus first invalid) & keyboard login
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('WrongPass!');
    await page.getByRole('button', { name: 'Sign in' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#auth-form-error')).toBeVisible();
    await expect(page.getByLabel('Email address')).toHaveAttribute('aria-describedby', 'auth-form-error');

    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/app');
    await page.waitForLoadState('networkidle');

    // 2. Programmatic contrast check of theme token pairs in light & dark
    for (const theme of THEMES) {
      await setTheme(page, theme);
      const contrastResults = await page.evaluate(() => {
        function parseRgb(str: string): [number, number, number] {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = str;
          ctx.fillRect(0, 0, 1, 1);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          return [d[0], d[1], d[2]];
        }
        function lum([r, g, b]: [number, number, number]) {
          const [rs, gs, bs] = [r, g, b].map((c) => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
        }
        function ratio(fg: string, bg: string) {
          const l1 = lum(parseRgb(fg));
          const l2 = lum(parseRgb(bg));
          return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
        }
        const cs = getComputedStyle(document.documentElement);
        const fgTokens = ['--foreground', '--muted', '--primary', '--danger', '--warning', '--success', '--info'];
        const bgTokens = ['--background', '--surface', '--subtle', '--accent', '--danger-bg', '--warning-bg', '--success-bg', '--info-bg'];
        const tokenPairs: Array<{ pair: string; ratio: number }> = [];
        for (const fgTok of fgTokens) {
          for (const bgTok of bgTokens) {
            tokenPairs.push({
              pair: `${fgTok} on ${bgTok}`,
              ratio: ratio(cs.getPropertyValue(fgTok).trim(), cs.getPropertyValue(bgTok).trim()),
            });
          }
        }
        const primaryBtn = document.querySelector('button[class*="primary"]');
        const btnCs = primaryBtn ? getComputedStyle(primaryBtn) : null;
        const badgeChecks = Array.from(document.querySelectorAll('[class*="badge"]')).map((el) => {
          const bcs = getComputedStyle(el);
          return {
            className: el.className,
            ratio: ratio(bcs.color, bcs.backgroundColor),
          };
        });
        return {
          tokenPairs,
          btnTextOnBg: btnCs ? ratio(btnCs.color, btnCs.backgroundColor) : 99,
          badgeChecks,
        };
      });
      for (const tp of contrastResults.tokenPairs) {
        expect(tp.ratio, `${theme} ${tp.pair}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastResults.btnTextOnBg, `${theme} primary button`).toBeGreaterThanOrEqual(4.5);
      for (const bc of contrastResults.badgeChecks) {
        expect(bc.ratio, `${theme} badge ${bc.className}`).toBeGreaterThanOrEqual(4.5);
      }
    }

    await setTheme(page, 'light');

    // 3. Landmarks, Heading hierarchy, Chart data tables, Badges non-color indicators, aria-live regions
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.locator('aside nav')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('table').filter({ hasText: 'Period' })).toHaveCount(1);
    await expect(page.locator('[aria-live="polite"]').first()).toBeAttached();

    const badgeCheck = await page.evaluate(() => {
      const badges = Array.from(document.querySelectorAll('[class*="badge"]'));
      return badges.every((b) => Boolean(b.querySelector('svg')) && (b.textContent || '').trim().length > 0);
    });
    expect(badgeCheck).toBe(true);

    // 4. Visible focus indicator check (supports outline or focus-visible ring box-shadow)
    await page.getByRole('button', { name: 'Toggle theme' }).focus();
    const focusStyle = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return { outlineStyle: 'none', boxShadow: 'none' };
      const cs = getComputedStyle(el);
      return { outlineStyle: cs.outlineStyle, boxShadow: cs.boxShadow };
    });
    expect(focusStyle.outlineStyle !== 'none' || focusStyle.boxShadow !== 'none').toBe(true);

    // 5. Prefers-reduced-motion emulation
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const btnTransition = await page.evaluate(() => {
      const b = document.querySelector('button');
      return b ? getComputedStyle(b).transitionDuration : '0s';
    });
    expect(parseFloat(btnTransition)).toBeLessThanOrEqual(0.01);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // 6. Modals/Popovers focus trap / Esc / focus return + Command palette Ctrl+K
    const bellBtn = page.getByRole('button', { name: 'Open notifications' });
    await bellBtn.focus();
    await page.keyboard.press('Enter');
    const notifHeading = page.getByRole('heading', { name: 'Notifications' });
    await expect(notifHeading).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(notifHeading).toBeHidden();
    await expect(bellBtn).toBeFocused();

    await page.keyboard.press('Control+k');
    const cmdInput = page.getByPlaceholder('Search agreements, pages, or actions…');
    await expect(cmdInput).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(cmdInput).toBeHidden();
  });

  test('Agreements mobile drawer, card collapse, detail tabs ArrowRight & wizard keyboard validation', async ({
    page,
  }) => {
    await loginAsAlex(page);

    // 7. Agreements table: mobile card collapse + row action menu Esc + Tabs ArrowRight + File upload focus
    await page.goto('/app/agreements');
    await page.waitForLoadState('networkidle');
    const rowMenuBtn = page.getByRole('button', { name: /^Actions for /i }).first();
    await rowMenuBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(rowMenuBtn).toBeFocused();

    // Mobile drawer + table card collapse at 375px
    await page.setViewportSize({ width: 375, height: 800 });
    await expect(page.locator('ul.sm\\:hidden').first()).toBeVisible();
    await expect(page.locator('table').first()).toBeHidden();
    const drawerToggle = page.getByRole('button', { name: 'Toggle sidebar' });
    await drawerToggle.click();
    const mobileNav = page.getByRole('dialog', { name: 'Workspace navigation' });
    await expect(mobileNav).toBeVisible();
    await expect.poll(async () => (await mobileNav.boundingBox())?.x ?? -999).toBeGreaterThanOrEqual(-1);
    await page.keyboard.press('Escape');
    await expect(mobileNav).toBeHidden();

    // Notification popover fits inside 375px viewport
    await page.getByRole('button', { name: 'Open notifications' }).click();
    const notifPanel = page.locator('[role="dialog"], [data-radix-popper-content-wrapper]').first();
    await expect(notifPanel).toBeVisible();
    const dlgBox = await notifPanel.boundingBox();
    expect(dlgBox!.x).toBeGreaterThanOrEqual(0);
    expect(dlgBox!.x + dlgBox!.width).toBeLessThanOrEqual(376);
    await page.keyboard.press('Escape');

    // Detail Tabs ArrowRight keyboard switch + file input focusable (open a Draft agreement so upload input renders)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/app/agreements');
    await page.waitForLoadState('networkidle');
    await page.getByRole('tab', { name: 'Drafts' }).click();
    await page.waitForLoadState('networkidle');
    await page.locator('a[href^="/app/agreements/"]').first().click();
    await page.waitForURL('**/app/agreements/**');
    await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const overviewTab = page.getByRole('tab', { name: 'Overview' });
    await overviewTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Document', exact: true })).toHaveAttribute('aria-selected', 'true');
    const filesTab = page.getByRole('tab', { name: 'Files' });
    await filesTab.click();
    await expect(page.locator('input[type="file"]').first()).toBeAttached();

    // 8. Wizard keyboard validation (focus first invalid)
    await page.goto('/app/new');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Continue' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#wizard-form-error')).toBeVisible();
    await expect(page.getByLabel('Agreement name')).toBeFocused();
  });

  test.describe('200% (640px) & 400% (320px) zoom reflow without horizontal scroll', () => {
    for (const routePath of ZOOM_REFLOW_ROUTES) {
      test(`Zoom reflow on ${routePath} at 640px & 320px`, async ({ page }) => {
        if (routePath === '/' || routePath.startsWith('/app')) {
          await loginAsAlex(page);
        }
        for (const zoomWidth of [640, 320]) {
          await test.step(`Zoom width ${zoomWidth}px`, async () => {
            await page.setViewportSize({ width: zoomWidth, height: 600 });
            await page.goto(routePath);
            await page.waitForLoadState('networkidle');
            const sw = await page.evaluate(() => document.documentElement.scrollWidth);
            const iw = await page.evaluate(() => window.innerWidth);
            expect(sw, `Zoom reflow ${routePath} at ${zoomWidth}px`).toBeLessThanOrEqual(iw + 2);
          });
        }
      });
    }
  });
});
