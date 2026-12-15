import { test, expect } from '@playwright/test';

test.describe.serial('Phase 11.0 Item 6 — Real-Browser Regressions for Phase 10 E2E Defects', () => {
  test('Modal uses native showModal/close across Send, AI drawer, Notification, and confirm dialogs without InvalidStateError, and /app/ai has zero layout overlap at 375/768/1280', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && msg.text().includes('InvalidStateError')) {
        pageErrors.push(msg.text());
      }
    });

    // Authenticate as Owner
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/app');
    await page.waitForLoadState('networkidle');

    // 1. Shell Modals: AI Drawer + Notifications Dialog
    await page.getByRole('button', { name: 'Open AI assistant' }).click();
    const aiDialog = page.locator('dialog[aria-label="Agree2Met AI"]');
    await expect(aiDialog).toBeVisible();
    await expect(aiDialog).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(aiDialog).toBeHidden();

    await page.getByRole('button', { name: 'Open notifications' }).click();
    const notifDialog = page.locator('dialog[aria-label="Notifications"]');
    await expect(notifDialog).toBeVisible();
    await expect(notifDialog).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(notifDialog).toBeHidden();

    // 2. Detail Modals: Send for signature & Delete confirm dialog
    await page.goto('/app/agreements');
    await page.waitForLoadState('networkidle');
    const draftLink = page.locator('a[href^="/app/agreements/"]').first();
    await draftLink.click();
    await page.waitForURL('**/app/agreements/**');
    await page.waitForLoadState('networkidle');

    const sendBtn = page.getByRole('button', { name: 'Send for signature' });
    if (await sendBtn.isVisible()) {
      await sendBtn.click();
      const sendDialog = page.locator('dialog[open]').first();
      await expect(sendDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sendDialog).toBeHidden();
    }

    // Settings -> Data & account confirm modal
    await page.goto('/app/settings');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Data & account' }).click();
    const deleteDemoBtn = page.getByRole('button', { name: /Delete|Reset/i }).first();
    if (await deleteDemoBtn.isVisible()) {
      await deleteDemoBtn.click();
      const confirmDialog = page.locator('dialog[open]').first();
      if (await confirmDialog.isVisible()) {
        await page.keyboard.press('Escape');
        await expect(confirmDialog).toBeHidden();
      }
    }

    // 3. /app/ai layout non-overlap check at 1280, 768, and 375 widths (with conversation controls present in .aiHistory)
    await page.goto('/app/settings');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Organization' }).click();
    const enableToggle = page.getByLabel('Enable Agree2Met AI Assistant for this organization');
    const wasEnabled = await enableToggle.isChecked();
    if (!wasEnabled) {
      await enableToggle.check();
      await page.getByLabel(/I acknowledge that submitted agreement text/i).check();
      await page.getByRole('button', { name: 'Save AI settings' }).click();
      await expect(page.getByText(/AI assistant enabled/i)).toBeVisible();
    }

    await page.goto('/app/ai');
    await page.waitForLoadState('networkidle');
    const aiMain = page.getByRole('main');
    await aiMain.getByLabel('Assistant mode').selectOption('Explain clause');
    await aiMain.getByLabel('Clause text to explain').fill('Confidentiality survives 3 years post-termination.');
    await aiMain.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(aiMain.getByText(/Agree2Met AI provides informational assistance/i).first()).toBeVisible();

    for (const width of [1280, 768, 375]) {
      await page.setViewportSize({ width, height: 860 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const layoutCheck = await page.evaluate((vw) => {
        const aside = document.querySelector('main aside') as HTMLElement | null;
        if (!aside) return { ok: false, reason: 'aside (.aiHistory) missing', vw };
        const body = aside.nextElementSibling as HTMLElement | null;
        if (!body) return { ok: false, reason: '.aiBody missing', vw };
        const aRect = aside.getBoundingClientRect();
        const bRect = body.getBoundingClientRect();
        const overlapX = Math.max(0, Math.min(aRect.right, bRect.right) - Math.max(aRect.left, bRect.left));
        const overlapY = Math.max(0, Math.min(aRect.bottom, bRect.bottom) - Math.max(aRect.top, bRect.top));

        // Check buttons inside .aiHistory do not overlap one another or overflow right edge
        const historyBtns = Array.from(aside.querySelectorAll('button')).map((b) => b.getBoundingClientRect());
        let buttonOverlap = false;
        for (let i = 0; i < historyBtns.length; i++) {
          if (historyBtns[i].right > vw + 2) buttonOverlap = true;
          for (let j = i + 1; j < historyBtns.length; j++) {
            const ox = Math.max(0, Math.min(historyBtns[i].right, historyBtns[j].right) - Math.max(historyBtns[i].left, historyBtns[j].left));
            const oy = Math.max(0, Math.min(historyBtns[i].bottom, historyBtns[j].bottom) - Math.max(historyBtns[i].top, historyBtns[j].top));
            if (ox > 1 && oy > 1) buttonOverlap = true;
          }
        }

        return {
          ok:
            overlapX * overlapY <= 1 &&
            !buttonOverlap &&
            aRect.right <= vw + 2 &&
            bRect.right <= vw + 2,
          overlapArea: overlapX * overlapY,
          buttonOverlap,
          vw,
        };
      }, width);
      expect(layoutCheck.ok).toBe(true);
    }

    // Delete E2E conversation & restore AI toggle cleanly
    const delBtn = page.locator('button[aria-label^="Delete "]').first();
    if (await delBtn.isVisible()) {
      await delBtn.click();
      await page.getByRole('button', { name: 'Confirm delete' }).click();
    }
    if (!wasEnabled) {
      await page.goto('/app/settings');
      await page.getByRole('button', { name: 'Organization' }).click();
      const disableToggle = page.getByLabel('Enable Agree2Met AI Assistant for this organization');
      if (await disableToggle.isChecked()) {
        await disableToggle.uncheck();
        await page.getByRole('button', { name: 'Save AI settings' }).click();
      }
    }

    expect(pageErrors).toEqual([]);
  });
});
