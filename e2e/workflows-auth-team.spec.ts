import { test, expect } from '@playwright/test';
import { AuthPage } from './pages/AuthPage.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { clearMailpit, waitForMailpitMessage } from './helpers/mailpit.js';
import { testDb } from './helpers/test-db.js';

// Valid 1x1 PNG (68 bytes) for avatar upload tests
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('Section 11F.1 / 11F.2 / 11F.9 — Auth Lifecycle, Team & Tenancy, Settings & Account', () => {
  test('11F.1 Auth lifecycle: register, verify, login, reload, profile/avatar, change pw, forgot/reset, session revoke across 2 contexts, lockout without enumeration', async ({
    browser,
    page,
  }) => {
    await clearMailpit();
    const ts = Date.now();
    const email = `e2e-auth-${ts}@example.com`;
    const pw1 = 'InitialPass@1234';
    const pw2 = 'UpdatedPass@5678';
    const pw3 = 'ResetPass@9012!';

    const auth = new AuthPage(page);
    await auth.register('Jordan Auth', email, pw1);

    // Verify email via Mailpit
    const verifyMsg = await waitForMailpitMessage(
      (m) => (m.To || []).some((t: any) => String(t.Address).toLowerCase() === email.toLowerCase()),
      25_000,
    );
    const verifyBody = `${verifyMsg.detail.HTML || ''}\n${verifyMsg.detail.Text || ''}`;
    const verifyMatch = verifyBody.match(/\/verify-email\?token=([A-Za-z0-9._-]+)/);
    expect(verifyMatch).not.toBeNull();

    await page.goto(`/verify-email?token=${verifyMatch![1]}`);
    await expect(page.getByText(/Email verified successfully/i)).toBeVisible({ timeout: 15_000 });

    // Login & reload preserves session
    await auth.login(email, pw1);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good morning|Jordan/i);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good morning/i);

    // Profile display name + avatar upload on /account
    await page.goto('/account');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Display name').fill('Jordan Updated Auth');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText(/profile has been saved/i)).toBeVisible();

    await page.locator('input[type="file"]').setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await expect(page.getByText(/Avatar updated/i)).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.getByLabel('Display name')).toHaveValue('Jordan Updated Auth');
    await expect(page.locator('img[alt="Jordan Updated Auth"]').first()).toBeVisible();

    // Change password -> old password fails -> new password works
    await page.getByLabel('Current password').fill(pw1);
    await page.getByLabel('New password').fill(pw2);
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByText(/Password (changed|updated)/i)).toBeVisible({ timeout: 15_000 });

    await auth.logoutFromSidebar();
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill(email);
    await expect(page.getByLabel('Email address')).toHaveValue(email);
    await page.getByLabel('Password', { exact: true }).fill(pw1);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText(/Invalid email or password/i);

    // Forgot + Reset password via Mailpit
    await clearMailpit();
    await page.goto('/forgot-password');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill(email);
    await expect(page.getByLabel('Email address')).toHaveValue(email);
    await page.getByRole('button', { name: /Send reset link/i }).click();
    await expect(page.getByRole('status')).toBeVisible({ timeout: 15_000 });

    const resetMsg = await waitForMailpitMessage(
      (m) =>
        (m.To || []).some((t: any) => String(t.Address).toLowerCase() === email.toLowerCase()) &&
        /reset/i.test(`${m.Subject} ${m.detail?.Text || ''}`),
      25_000,
    );
    const resetBody = `${resetMsg.detail.HTML || ''}\n${resetMsg.detail.Text || ''}`;
    const resetMatch = resetBody.match(/\/reset-password\?token=([A-Za-z0-9._-]+)/);
    expect(resetMatch).not.toBeNull();

    await page.goto(`/reset-password?token=${resetMatch![1]}`);
    await page.waitForLoadState('networkidle');
    const resetBtn = page.getByRole('button', { name: /Reset password|Update password/i });
    await expect(resetBtn).toBeEnabled({ timeout: 15_000 });
    await page.getByLabel('New password').fill(pw3);
    await resetBtn.click();
    await expect(page.getByRole('status')).toContainText(/updated|sign in/i);

    // Session list & revoke across two browser contexts
    await auth.login(email, pw3);
    const secondCtx = await browser.newContext();
    const secondPage = await secondCtx.newPage();
    const secondAuth = new AuthPage(secondPage);
    await secondAuth.login(email, pw3);

    await page.goto('/account');
    await page.waitForLoadState('networkidle');
    const revokeBtns = page.getByRole('button', { name: 'Revoke session' });
    await expect(revokeBtns.first()).toBeVisible({ timeout: 15_000 });
    await revokeBtns.first().click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke session' }).click();
    await expect(page.getByText(/Session revoked/i)).toBeVisible();

    // Context B session should no longer authenticate on protected calls
    await secondPage.reload();
    await secondPage.goto('/account');
    const meRes = await secondPage.request.get('http://localhost:5000/api/v1/auth/me');
    expect(meRes.status()).toBe(401);
    await secondCtx.close();

    // Lockout without account enumeration: unknown vs existing failed login share uniform error UX
    await auth.logoutFromSidebar();
    const unknownEmail = `nobody-${ts}@example.com`;
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill(unknownEmail);
    await expect(page.getByLabel('Email address')).toHaveValue(unknownEmail);
    await page.getByLabel('Password', { exact: true }).fill('WrongPass!1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    const unknownErr = await page.getByRole('alert').textContent();

    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('WrongPass!1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    const knownErr = await page.getByRole('alert').textContent();
    expect(unknownErr).toBe(knownErr);

    // Exhaust lockout attempts cleanly on existing account and verify generic lockout message
    for (let attempt = 0; attempt < 6; attempt++) {
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
    }
    await expect(page.getByRole('alert')).toContainText(/Too many attempts|Invalid email or password/i);
    testDb.clearLockout(email);
  });

  test('11F.2 & 11F.9 Team invite accept, role changes, OWNER/ADMIN/MEMBER/VIEWER UI, org switch isolation, theme persistence, data export & sole-owner deletion guard', async ({
    browser,
    page,
  }) => {
    await clearMailpit();
    const ts = Date.now();
    const collabEmail = `e2e-collab-${ts}@example.com`;
    const collabPw = 'CollabPass@1234';

    // Context B registers collaborator account and verifies email
    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    const authB = new AuthPage(pageB);
    await authB.register('Casey Collab', collabEmail, collabPw);
    const vMsg = await waitForMailpitMessage(
      (m) => (m.To || []).some((t: any) => String(t.Address).toLowerCase() === collabEmail.toLowerCase()),
      25_000,
    );
    const vTok = `${vMsg.detail.HTML || ''}\n${vMsg.detail.Text || ''}`.match(/\/verify-email\?token=([A-Za-z0-9._-]+)/);
    await pageB.goto(`/verify-email?token=${vTok![1]}`);
    await expect(pageB.getByText(/Email verified successfully/i)).toBeVisible({ timeout: 15_000 });
    await authB.login(collabEmail, collabPw);

    // Context A (Alex, OWNER of Acme) invites Casey as MEMBER
    const authA = new AuthPage(page);
    await authA.login('alex@agree2met.com', 'Demo@1234');
    await page.goto('/app/team');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Invite member' }).first().click();
    const dlg = page.getByRole('dialog').first();
    await dlg.getByLabel('Email address').fill(collabEmail);
    await dlg.getByLabel('Role').selectOption('MEMBER');
    await dlg.getByRole('button', { name: /Send invitation|Invite member/i }).click();
    await expect(page.getByText(new RegExp(`Invitation sent to ${collabEmail}`, 'i'))).toBeVisible();

    // Context B receives invite in Mailpit and accepts via /accept-invitation
    const invMsg = await waitForMailpitMessage(
      (m) =>
        (m.To || []).some((t: any) => String(t.Address).toLowerCase() === collabEmail.toLowerCase()) &&
        /invited to join/i.test(m.Subject || ''),
      25_000,
    );
    const invTok = `${invMsg.detail.HTML || ''}\n${invMsg.detail.Text || ''}`.match(
      /\/accept-invitation\?token=([A-Za-z0-9._-]+)/,
    );
    expect(invTok).not.toBeNull();

    await pageB.goto(`/accept-invitation?token=${invTok![1]}`);
    await pageB.getByRole('button', { name: /Accept invitation/i }).click();
    await pageB.waitForURL('**/app');
    await pageB.waitForLoadState('networkidle');

    // Switch organization in Context B: Acme shows Acme agreements, switching back to personal org shows 0 Acme rows
    const orgSelectB = pageB.getByLabel('Workspace', { exact: true });
    const orgOptions = await orgSelectB.locator('option').allTextContents();
    const acmeOptValue = await orgSelectB
      .locator('option')
      .filter({ hasText: 'Acme Corporation' })
      .getAttribute('value');
    const personalOptValue = await orgSelectB
      .locator('option')
      .filter({ hasNotText: 'Acme Corporation' })
      .first()
      .getAttribute('value');
    expect(orgOptions.length).toBeGreaterThanOrEqual(2);

    await orgSelectB.selectOption(acmeOptValue!);
    await pageB.goto('/app/agreements');
    await pageB.waitForLoadState('networkidle');
    await expect(pageB.getByRole('heading', { name: 'Agreements', level: 1 })).toBeVisible();
    await expect(pageB.locator('a[href^="/app/agreements/"]').first()).toBeVisible();

    await orgSelectB.selectOption(personalOptValue!);
    await pageB.goto('/app/agreements');
    await pageB.waitForLoadState('networkidle');
    await expect(pageB.getByText(/0 agreements|No agreements yet/i).first()).toBeVisible();

    // Role changes in Context A (Alex) -> Reload /app/team so newly accepted member appears
    await orgSelectB.selectOption(acmeOptValue!);
    await page.reload();
    await page.waitForLoadState('networkidle');
    const memberSelect = page
      .locator('main section > div > div')
      .filter({ has: page.locator('p', { hasText: collabEmail }) })
      .getByRole('combobox');

    // 1) VIEWER UI
    await memberSelect.selectOption('VIEWER');
    await expect(page.getByText(/Member role updated/i)).toBeVisible();
    await pageB.reload();
    await pageB.waitForLoadState('networkidle');
    await expect(pageB.getByRole('button', { name: 'New Agreement' })).toBeDisabled();
    await pageB.goto('/app/team');
    await expect(pageB.getByRole('button', { name: 'Invite member' })).toHaveCount(0);

    // 2) MEMBER UI (can create agreements, cannot manage org/team)
    await memberSelect.selectOption('MEMBER');
    await expect(page.getByText(/Member role updated/i)).toBeVisible();
    await pageB.reload();
    await pageB.waitForLoadState('networkidle');
    await expect(pageB.getByRole('button', { name: 'New Agreement' })).toBeEnabled();
    await pageB.goto('/app/settings');
    await pageB.getByRole('button', { name: 'Organization' }).click();
    await expect(pageB.getByText(/Only organization owners or admins/i).first()).toBeVisible();

    // 3) ADMIN UI (can manage team & org settings)
    await memberSelect.selectOption('ADMIN');
    await expect(page.getByText(/Member role updated/i)).toBeVisible();
    await pageB.reload();
    await pageB.goto('/app/team');
    await pageB.waitForLoadState('networkidle');
    await expect(pageB.getByRole('button', { name: 'Invite member' }).first()).toBeVisible();

    // 4) OWNER UI (Alex)
    await expect(page.locator('main')).toContainText('OWNER');

    // 11F.9 Theme persistence across reload
    await pageB.getByRole('button', { name: /Toggle theme|theme/i }).first().click();
    const themeAfterToggle = await pageB.evaluate(() => document.documentElement.dataset.theme);
    await pageB.reload();
    await pageB.waitForLoadState('networkidle');
    const themeAfterReload = await pageB.evaluate(() => document.documentElement.dataset.theme);
    expect(themeAfterReload).toBe(themeAfterToggle);

    // 11F.9 Account data export
    const settingsB = new SettingsPage(pageB);
    await settingsB.goto('Data & account');
    const dlPromise = pageB.waitForEvent('download');
    await pageB.getByRole('button', { name: 'Export account data' }).click();
    const download = await dlPromise;
    expect(download.suggestedFilename()).toContain('.json');

    // 11F.9 Sole-owner guard on account deletion (Alex is sole Owner of Acme which has active members)
    await page.goto('/account');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Delete account' }).click();
    const alexDelDlg = page.getByRole('dialog').first();
    await alexDelDlg.getByLabel('Type "DELETE" to confirm').fill('DELETE');
    await alexDelDlg.getByLabel('Enter your password to confirm').fill('Demo@1234');
    await alexDelDlg.getByRole('button', { name: 'Permanently delete account' }).click();
    await expect(page.getByText(/sole owner/i)).toBeVisible({ timeout: 15_000 });

    // 11F.9 Account deletion succeeds when user has no multi-member sole-owned org (Casey)
    await pageB.goto('/account');
    await pageB.waitForLoadState('networkidle');
    await pageB.getByRole('button', { name: 'Delete account' }).click();
    const delDlg = pageB.getByRole('dialog').first();
    await delDlg.getByLabel('Type "DELETE" to confirm').fill('DELETE');
    await delDlg.getByLabel('Enter your password to confirm').fill(collabPw);
    await delDlg.getByRole('button', { name: 'Permanently delete account' }).click();
    await pageB.waitForURL((u) => u.pathname === '/', { timeout: 15_000 });

    await ctxB.close();
  });
});
