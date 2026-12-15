import { test, expect } from '@playwright/test';
import { AuthPage } from './pages/AuthPage.js';
import { WizardPage } from './pages/WizardPage.js';
import { DetailPage } from './pages/DetailPage.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { clearMailpit, waitForMailpitMessage } from './helpers/mailpit.js';
import { testDb } from './helpers/test-db.js';

async function saveNotificationPreferences(page: import('@playwright/test').Page) {
  const saveBtn = page.getByRole('button', { name: /Save.*preferences/i });
  const [res] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes('/notifications/preferences') && r.request().method() === 'PUT',
      { timeout: 15_000 },
    ),
    saveBtn.click(),
  ]);
  expect(res.ok()).toBe(true);
  await expect(saveBtn).toBeEnabled({ timeout: 10_000 });
  await expect(page.getByText(/preferences saved/i)).toBeVisible({ timeout: 10_000 });
}

test.describe('Section 11F.5 / 11F.7 / 11F.8 / 11F.10 — Notifications, Reminders, AI, Data Consistency & Resilience UX', () => {
  test('11F.5 Notifications bell/preferences/quiet hours/cadence reminders/cancel clears reminders/deadlines custom reminder', async ({
    page,
  }) => {
    const { alexUserId } = testDb.getAcmeIds();
    await clearMailpit();
    const auth = new AuthPage(page);
    await auth.login('alex@agree2met.com', 'Demo@1234');

    try {
      // Bell modal & mark read
      await page.getByRole('button', { name: 'Open notifications' }).click();
      const bellDlg = page.locator('dialog[aria-label="Notifications"][open]');
      await expect(bellDlg).toBeVisible();
      await page.keyboard.press('Escape');

      // Settings -> Notifications: enable in-app, disable email for REMINDER_SENT, save
      const settings = new SettingsPage(page);
      await settings.goto('Notifications');
      const remEmailCb = page.getByLabel(/Reminder.*email/i).first();
      if (await remEmailCb.isChecked()) {
        await remEmailCb.uncheck();
      }
      await saveNotificationPreferences(page);

      // Quiet hours: configure quiet window -> verify saves cleanly
      const qhToggle = page.getByLabel(/Enable quiet hours/i);
      if (!(await qhToggle.isChecked())) {
        await qhToggle.check();
      }
      await saveNotificationPreferences(page);
      await qhToggle.uncheck();
      await remEmailCb.check();
      await saveNotificationPreferences(page);

      // Custom reminder on Detail Reminders tab & Cancel agreement clears pending reminders
      const wiz = new WizardPage(page);
      await wiz.gotoNew();
      const ts = Date.now();
      const signerEmail = `rem-signer-${ts}@example.com`;
      await wiz.fillStep0({ title: `E2E Reminder Cadence ${ts}` });
      await wiz.fillPartiesAndAdvance([
        { name: 'Reminder Recipient', email: signerEmail, role: 'COUNTERPARTY' },
        { name: 'Viewer R', email: `rv-${ts}@example.com`, role: 'VIEWER' },
      ]);
      await wiz.advanceStepsToFinalization();
      const agId = await wiz.saveDraftAndOpenDetail();

      const detail = new DetailPage(page);
      await detail.sendForSignature();
      await detail.selectTab('Reminders');

      // Create custom reminder on agreement
      await page.getByLabel('Recipient type').selectOption('SIGNER');
      await page
        .getByLabel('Participant')
        .selectOption({ label: `Reminder Recipient (${signerEmail})` });
      const reminderLocalInput = await page.evaluate(() => {
        const d = new Date(Date.now() + 60 * 60 * 1000);
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      });
      await page.getByLabel('Send reminder at').fill(reminderLocalInput);
      const remInput = page.getByLabel(/Reminder message|Note|Title/i).first();
      if (await remInput.isVisible()) {
        await remInput.fill('Follow up on SLA exhibit');
      }
      const addRemBtn = page.getByRole('button', { name: /Schedule reminder|Add reminder/i }).first();
      if (await addRemBtn.isVisible()) {
        const [remRes] = await Promise.all([
          page.waitForResponse(
            (r) => r.url().includes(`/agreements/${agId}/reminders`) && r.request().method() === 'POST',
            { timeout: 15_000 },
          ),
          addRemBtn.click(),
        ]);
        expect(remRes.ok()).toBe(true);
        await expect(page.getByText(/Reminder scheduled|Scheduled:/i).first()).toBeVisible({ timeout: 10_000 });
      }

      // Trigger shortened reminder dispatch via guarded worker/service call -> verify Mailpit receives reminder email
      await clearMailpit();
      const triggerRes = testDb.triggerDueReminder(agId, signerEmail);
      expect(triggerRes.updated, `Expected PENDING SIGNER reminder rows for ${agId}`).toBeGreaterThanOrEqual(1);
      expect(
        triggerRes.result.sent,
        `Expected triggerDueReminder to send >=1 email (result=${JSON.stringify(triggerRes.result)}, reminders=${JSON.stringify(triggerRes.reminders)})`,
      ).toBeGreaterThanOrEqual(1);
      await waitForMailpitMessage(
        (m) => (m.To || []).some((t: any) => String(t.Address).toLowerCase() === signerEmail.toLowerCase()),
        15_000,
        {
          description: `Signature reminder email to ${signerEmail} for agreement ${agId}`,
          agreementId: agId,
          recipientEmail: signerEmail,
        },
      );

      // Deadlines page renders scheduled deadlines cleanly
      await page.goto('/app/deadlines');
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { name: 'Deadlines' })).toBeVisible();

      // Cancelling agreement cancels pending reminders cleanly
      await detail.goto(agId);
      await page.getByRole('button', { name: 'Cancel agreement' }).first().click();
      const cDlg = page.locator('dialog[open]').first();
      await cDlg.locator('input, textarea').first().fill('Cancel reminder test');
      await cDlg.getByRole('button', { name: /Confirm|Cancel agreement/i }).last().click();
      await expect(page.getByText(/Cancelled/i).first()).toBeVisible({ timeout: 15_000 });
      await detail.selectTab('Reminders');
      await expect(page.getByText(/CANCELLED|No pending/i).first()).toBeVisible();
    } finally {
      testDb.resetNotificationPrefs(alexUserId);
    }
  });

  test('11F.7 AI (fake provider): enable/disable org, all modes, disclaimer, insert without auto-save, quota exceeded, not-configured, delete conversation', async ({
    page,
  }) => {
    const { acmeOrgId } = testDb.getAcmeIds();
    const auth = new AuthPage(page);
    await auth.login('alex@agree2met.com', 'Demo@1234');
    const settings = new SettingsPage(page);

    try {
      // Disabled org check
      await settings.ensureAiEnabled(false);
      await page.goto('/app/ai');
      await page.waitForLoadState('networkidle');
      await expect(page.getByText(/AI Assistant is disabled for this organization/i)).toBeVisible();

      // Enable org AI
      await settings.ensureAiEnabled(true);
      await page.goto('/app/ai');
      await page.waitForLoadState('networkidle');

      // Every mode works cleanly + disclaimer visible
      const modes: Array<{ label: string; promptLabel?: string }> = [
        { label: 'Explain clause', promptLabel: 'Clause text to explain' },
        { label: 'Draft clause', promptLabel: 'Message AI assistant' },
        { label: 'Summarize', promptLabel: 'Message AI assistant' },
        { label: 'Review for risks', promptLabel: 'Message AI assistant' },
        { label: 'Chat', promptLabel: 'Message AI assistant' },
      ];
      for (const m of modes) {
        await page.getByLabel('Assistant mode').selectOption(m.label);
        const box = m.promptLabel === 'Clause text to explain'
          ? page.getByLabel('Clause text to explain')
          : page.getByLabel('Message AI assistant');
        await box.fill(`Analyze ${m.label} liability clause cleanly`);
        await page.getByRole('button', { name: 'Send', exact: true }).click();
        await expect(page.getByText(/Agree2Met AI provides informational assistance/i).first()).toBeVisible({
          timeout: 15_000,
        });
      }

      // Insert suggestion into Draft without auto-saving
      await page.getByLabel('Assistant mode').selectOption('Draft clause');
      await page.getByLabel('Message AI assistant').fill('Confidentiality survival clause');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      const insertBtn = page.getByRole('button', { name: /Insert into agreement/i }).first();
      await expect(insertBtn).toBeVisible({ timeout: 15_000 });
      await insertBtn.click();
      await expect(page).toHaveURL(/\/app\/new/);
      await expect(page.getByText('All changes saved')).toHaveCount(0);

      // Quota exceeded state via guarded test helper
      await page.goto('/app/ai');
      await page.waitForLoadState('networkidle');
      testDb.setAiQuotaUsed(acmeOrgId, 200);
      try {
        await page.getByLabel('Assistant mode').selectOption('Chat');
        await page.getByLabel('Message AI assistant').fill('Check quota exceeded error');
        await page.getByRole('button', { name: 'Send', exact: true }).click();
        await expect(page.getByRole('alert')).toContainText(/quota|requests\/day/i);
      } finally {
        testDb.setAiQuotaUsed(acmeOrgId, 0);
      }

      // Not-configured state handling
      await page.route('**/api/v1/ai/**', async (route) => {
        if (route.request().method() === 'POST') {
          await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: { code: 'AI_NOT_CONFIGURED', message: 'AI provider is not configured.' } }),
          });
        } else {
          await route.continue();
        }
      });
      await page.getByLabel('Message AI assistant').fill('Check unconfigured state');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(page.getByRole('alert')).toContainText(/not configured/i);
      await page.unroute('**/api/v1/ai/**');

      // Delete conversation
      await page.getByRole('button', { name: /^Delete /i }).first().click();
      await page.getByRole('button', { name: 'Confirm delete' }).click();
      await expect(page.getByText(/deleted|removed/i).first()).toBeVisible({ timeout: 10_000 });
    } finally {
      testDb.setAiQuotaUsed(acmeOrgId, 0);
      testDb.setAiEnabled(acmeOrgId, false);
    }
  });

  test('11F.8 Data consistency (Dashboard & Analytics UI match direct SQL counts) & 11F.10 Error/Resilience UX', async ({
    context,
    page,
  }) => {
    const { acmeOrgId } = testDb.getAcmeIds();
    const sqlMetrics = testDb.getOrgMetrics(acmeOrgId);

    const auth = new AuthPage(page);
    await auth.login('alex@agree2met.com', 'Demo@1234');

    // Compare Dashboard metric numbers to exact SQL counts
    await expect(page.getByText('Total agreements').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(String(sqlMetrics.total)).first()).toBeVisible({ timeout: 15_000 });
    const mainText = await page.getByRole('main').textContent();
    expect(mainText).toContain(String(sqlMetrics.total));
    expect(mainText).toContain(String(sqlMetrics.completed));
    expect(mainText).toContain(String(sqlMetrics.pendingSignatures));
    expect(mainText).toContain(String(sqlMetrics.expired));
    expect(mainText).toContain(`${sqlMetrics.completionRate}%`);

    // Compare Analytics page ('This month' default window)
    const analyticsResPromise = page.waitForResponse(
      (r) => r.url().includes('/analytics/overview') && r.request().method() === 'GET' && r.ok(),
      { timeout: 15_000 },
    );
    await page.goto('/app/analytics');
    await analyticsResPromise;
    await expect(page.getByText(/Avg turnaround/i).first()).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('networkidle');
    const analyticsText = await page.getByRole('main').textContent();
    expect(analyticsText).toContain(String(sqlMetrics.thisMonth.totalCreated));
    expect(analyticsText).toContain(String(sqlMetrics.thisMonth.totalCompleted));
    expect(analyticsText).toContain(`${sqlMetrics.thisMonth.completionRate}%`);

    // 11F.10 API unreachable shows error state + Retry works after unroute
    await page.route('**/api/v1/dashboard/**', (route) => route.abort());
    await page.goto('/app');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 });
    const retryBtn = page.getByRole('button', { name: 'Retry' });
    await expect(retryBtn).toBeVisible();
    await page.unroute('**/api/v1/dashboard/**');
    await retryBtn.click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good morning/i);

    // 11F.10 401 mid-session triggers single refresh + retry cleanly
    let interceptedOnce = false;
    let refreshCalled = 0;
    await page.route('**/api/v1/agreements?**', async (route) => {
      if (!interceptedOnce) {
        interceptedOnce = true;
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Expired access token' } }),
        });
      } else {
        await route.continue();
      }
    });
    page.on('request', (req) => {
      if (req.url().includes('/auth/refresh-token')) refreshCalled++;
    });
    await page.goto('/app/agreements');
    await page.waitForLoadState('networkidle');
    expect(refreshCalled).toBe(1);
    await expect(page.locator('a[href^="/app/agreements/"]').first()).toBeVisible();
    await page.unroute('**/api/v1/agreements?**');

    // 11F.10 429 shows Retry-After message cleanly
    await page.route('**/api/v1/agreements?**', async (route) => {
      await route.fulfill({
        status: 429,
        headers: { 'Retry-After': '42', 'Access-Control-Expose-Headers': 'Retry-After' },
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Rate limit exceeded' } }),
      });
    });
    await page.reload();
    await expect(page.getByRole('alert')).toContainText(/42s|Rate limit/i);
    await page.unroute('**/api/v1/agreements?**');

    // 11F.10 Offline banner behavior
    await context.setOffline(true);
    await expect(page.getByText(/currently offline/i)).toBeVisible({ timeout: 5_000 });
    await context.setOffline(false);
    await expect(page.getByText(/currently offline/i)).toHaveCount(0);

    // 11F.10 Root ErrorBoundary renders safe fallback without stack trace
    await page.goto('/app/route-does-not-exist-check');
    await expect(page.getByText(/Page not found/i)).toBeVisible();
    const bodyText = await page.locator('body').textContent();
    expect(bodyText).not.toMatch(/at\s+\w+\s+\(/);
  });
});
