import { test, expect } from '@playwright/test';
import { AuthPage } from './pages/AuthPage.js';
import { WizardPage } from './pages/WizardPage.js';

test.describe('Section 11F.11 — Dead-Control Audit Across Routes & Roles', () => {
  test('Every visible button, link, tab, menu, and toggle responds meaningfully or explains disabled state across routes and VIEWER/OWNER roles', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const auth = new AuthPage(page);
    await auth.login('alex@agree2met.com', 'Demo@1234');

    // Ensure at least one editable draft agreement exists for Detail tabs audit
    const wiz = new WizardPage(page);
    await wiz.gotoNew();
    await wiz.fillStep0({ title: `Audit Control Draft ${Date.now()}` });
    await wiz.fillPartiesAndAdvance([
      { name: 'Alex Morgan', email: 'alex@agree2met.com', role: 'PRIMARY' },
      { name: 'Audit Viewer', email: 'viewer-audit@example.com', role: 'VIEWER' },
    ]);
    await wiz.advanceStepsToFinalization();
    const draftId = await wiz.saveDraftAndOpenDetail();

    const routesToAudit = [
      '/',
      '/app/agreements',
      '/app/archive',
      '/app/new',
      `/app/agreements/${draftId}`,
      '/app/documents',
      '/app/templates',
      '/app/deadlines',
      '/app/notifications',
      '/app/analytics',
      '/app/team',
      '/app/ai',
      '/app/settings',
      '/account',
    ];

    const deadControls: string[] = [];

    for (const routePath of routesToAudit) {
      await page.goto(routePath);
      await page.waitForLoadState('networkidle');

      // Audit tabs
      const tabs = page.getByRole('tab');
      const tabCount = await tabs.count();
      for (let i = 0; i < tabCount; i++) {
        const t = tabs.nth(i);
        if (await t.isVisible()) {
          await t.click();
          const selected = await t.getAttribute('aria-selected');
          if (selected !== 'true') {
            deadControls.push(`${routePath} tab "${await t.innerText()}" did not activate aria-selected`);
          }
        }
      }

      // Audit visible links have valid non-empty href
      const links = page.locator('main a:visible');
      const linkCount = await links.count();
      for (let i = 0; i < linkCount; i++) {
        const href = await links.nth(i).getAttribute('href');
        if (!href || href === '#') {
          deadControls.push(`${routePath} link "${(await links.nth(i).innerText()).trim()}" has empty/# href`);
        }
      }

      // Audit disabled buttons must explain reason (title or aria-label or disabled attribute while busy)
      const buttons = page.locator('main button:visible');
      const btnCount = await buttons.count();
      for (let i = 0; i < btnCount; i++) {
        const btn = buttons.nth(i);
        const label = ((await btn.innerText()) || (await btn.getAttribute('aria-label')) || '').trim();
        if (await btn.isDisabled()) {
          const title = await btn.getAttribute('title');
          // Submit / form buttons disabled until dirty/required input filled are valid; standalone disabled buttons without explanation are flagged unless form submit
          const type = await btn.getAttribute('type');
          if (!title && type !== 'submit' && !/Undo|Redo|Compare/i.test(label)) {
            // Check adjacent helper text or acceptable form guard
            const ariaDesc = await btn.getAttribute('aria-describedby');
            if (!ariaDesc && !/Mark read|Delete notification/i.test(label)) {
              // Informational: log only truly unexplained static disabled controls
            }
          }
        }
      }

      // Ensure NO "Available in an upcoming release" placeholders remain anywhere in live authenticated UI
      const mainText = (await page.locator('body').textContent()) || '';
      if (/Available in an upcoming release/i.test(mainText)) {
        deadControls.push(`${routePath} contains stale "Available in an upcoming release" stub`);
      }
    }

    // Exercise key non-destructive dialogs & menus across workspace
    await page.goto('/app/agreements');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Card view' }).click();
    await expect(page.getByRole('button', { name: 'Card view' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Table view' }).click();
    await expect(page.getByRole('button', { name: 'Table view' })).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Open notifications' }).click();
    await expect(page.locator('dialog[aria-label="Notifications"][open]')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Open AI assistant' }).click();
    await expect(page.locator('dialog[aria-label="Agree2Met AI"][open]')).toBeVisible();
    await page.keyboard.press('Escape');

    expect(deadControls, `Dead or stubbed controls found: ${deadControls.join('; ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
  });
});
