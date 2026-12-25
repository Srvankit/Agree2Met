import { test, expect } from '@playwright/test';
import { waitForMailpitMessage } from './helpers/mailpit.js';

test.describe('Section 11E.5 — Cross-Browser Smoke (Chromium, Firefox, WebKit)', () => {
  test('Auth + Modal <dialog> + Wizard + Send + Typed Signing Portal complete cleanly', async ({
    browser,
    page,
  }, testInfo) => {
    const projectName = testInfo.project.name;
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 1. Auth login flow
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/app');
    await expect(page.getByText('Total agreements').first()).toBeVisible({ timeout: 20_000 });
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // 2. Notification popover open / Esc close check across browsers
    const notifTrigger = page.getByRole('button', { name: 'Open notifications' });
    await notifTrigger.click();
    const notifHeading = page.getByRole('heading', { name: 'Notifications' });
    await expect(notifHeading).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(notifHeading).toBeHidden();

    // 3. Wizard 6-step draft creation
    const signerEmail = `xb-${projectName}-${Date.now()}@example.com`;
    const agTitle = `XB Smoke ${projectName} ${Date.now()}`;
    await page.goto('/app/new');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Agreement name').fill(agTitle);
    const nextMonth = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    await page.getByLabel('Deadline / Expiration date').fill(nextMonth);
    await page.getByRole('button', { name: 'Continue' }).click();

    const nameInputs = page.getByLabel('Full name / organization');
    const emailInputs = page.getByLabel('Email address');
    await nameInputs.nth(0).fill(`Signer ${projectName}`);
    await emailInputs.nth(0).fill(signerEmail);
    await nameInputs.nth(1).fill('Reviewer Party');
    await emailInputs.nth(1).fill(`rev-${projectName}-${Date.now()}@example.com`);
    // Make second party a viewer so only 1 signer is needed
    await page.getByLabel('Role').nth(1).selectOption('VIEWER');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.getByRole('button', { name: 'Save as draft' }).click();
    await page.waitForURL('**/app/agreements/**');
    await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
    await page.waitForLoadState('networkidle');

    // 4. Send for signature via <dialog> modal
    await page.getByRole('button', { name: 'Send for signature' }).click();
    const sendDialog = page.locator('dialog[open]').first();
    await expect(sendDialog).toBeVisible();
    await sendDialog.getByRole('button', { name: /Send/i }).click();
    await expect(page.getByText(/Awaiting Signatures/i).first()).toBeVisible({ timeout: 20_000 });

    // 5. Retrieve Mailpit link and complete typed signing in isolated context
    const { detail } = await waitForMailpitMessage(
      (m) => (m.To || []).some((t: any) => String(t.Address).toLowerCase() === signerEmail.toLowerCase()),
      20_000,
    );
    const bodyText = `${detail.HTML || ''}\n${detail.Text || ''}`;
    const tokenMatch = bodyText.match(/\/sign#([A-Za-z0-9._-]+)/);
    expect(tokenMatch).not.toBeNull();

    const signerContext = await browser.newContext();
    const signerPage = await signerContext.newPage();
    signerPage.on('pageerror', (err) => errors.push(`signer:${err.message}`));

    await signerPage.goto(`/sign#${tokenMatch![1]}`);
    await signerPage.waitForLoadState('networkidle');
    await signerPage.getByRole('checkbox').check();
    await signerPage.getByRole('button', { name: /Review document/i }).click();
    await signerPage.getByRole('button', { name: /Continue to signature/i }).click();

    await signerPage.getByRole('button', { name: 'Switch to typed signature' }).click();
    await signerPage.getByLabel('Type your full name').fill(`Signer ${projectName}`);
    await signerPage.getByRole('button', { name: 'Confirm & sign' }).click();
    await expect(signerPage.getByText(/Signature Recorded/i)).toBeVisible({ timeout: 20_000 });

    await signerContext.close();
    expect(errors, `Uncaught errors in ${projectName}: ${errors.join('; ')}`).toEqual([]);
  });
});
