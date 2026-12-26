import { test, expect } from '@playwright/test';
import { AuthPage } from './pages/AuthPage.js';

test.describe('Landing-First Auth Flow & Real-Mode Session Isolation', () => {
  test('(a) logged out: / renders public landing and /app redirects to /login?redirect=%2Fapp', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: /Clear agreements, from first draft to signature/i }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Get started|Create account/i }).first()).toBeVisible();
    await expect(page.getByText(/No access token provided/i)).toHaveCount(0);
    await expect(page.getByText(/Demo mode/i)).toHaveCount(0);

    // Unauthenticated /app redirects cleanly to /login?redirect=%2Fapp
    await page.goto('/app');
    await page.waitForURL(/\/login\?.*redirect=%2Fapp/);
    await expect(page.getByTestId('auth-redirect-reason')).toHaveText(/Please log in to continue/i);
    await expect(page.getByTestId('auth-demo-banner')).toHaveCount(0);
    await expect(page.getByText(/alex@agree2met\.com/i)).toHaveCount(0);
    await expect(page.getByText(/No access token provided/i)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('(b)+(c)+(d) deep-link login returns to intended page, dashboard loads real data, and logout blocks /app again', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Visiting a protected deep link while logged out preserves redirect target
    await page.goto('/app/agreements?status=DRAFT');
    await page.waitForURL(/\/login\?.*redirect=%2Fapp%2Fagreements%3Fstatus%3DDRAFT/);
    await expect(page.getByTestId('auth-redirect-reason')).toHaveText(/Please log in to continue/i);

    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await page.waitForURL(/\/app\/agreements\?status=DRAFT/);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1, name: 'Agreements' })).toBeVisible();
    await expect(page.getByText(/No access token provided/i)).toHaveCount(0);

    // Navigating to /app loads live dashboard metrics cleanly without Demo mode banner
    await page.goto('/app');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good morning/i);
    await expect(page.getByText(/Demo mode/i)).toHaveCount(0);
    await expect(page.getByText(/No access token provided/i)).toHaveCount(0);

    // Visiting / while logged in renders Landing with "Go to dashboard"
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.getByRole('link', { name: /Go to dashboard/i }).first()).toBeVisible();

    // Visiting /login while authenticated redirects cleanly to /app
    await page.goto('/login');
    await page.waitForURL((u) => u.pathname === '/app');

    // Open-redirect defense check: visiting /login?redirect=https://evil.example falls back to /app after logout + re-login
    const authPage = new AuthPage(page);
    await authPage.logoutFromSidebar();
    await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible();

    // After logout, /app is blocked again
    await page.goto('/app');
    await page.waitForURL(/\/login\?.*redirect=%2Fapp/);

    // Log back in using malicious external redirect param; must stay on same origin (/app)
    await page.goto('/login?redirect=https%3A%2F%2Fevil.example%2Fphish');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL((u) => u.pathname === '/app');
    expect(new URL(page.url()).origin).toBe('http://localhost:5173');
    expect(pageErrors).toEqual([]);
  });

  test('(e) stale demo localStorage session does not leak into real mode', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'agree2met-demo-v4',
        JSON.stringify({
          _version: 4,
          org: 'studio',
          orgName: 'Studio Collective',
          profile: { name: 'Alex Morgan', email: 'alex@agree2met.com' },
          agreements: [{ id: 'FAKE-1', title: 'Fake Demo Agreement', org: 'studio' }],
        }),
      );
      localStorage.setItem('agree2met-mock-session', 'fake-mock-session-token');
      localStorage.setItem('agree2met-theme', 'light');
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Demo localStorage keys must be scrubbed at startup while theme preference stays intact
    const storageCheck = await page.evaluate(() => ({
      demoV4: localStorage.getItem('agree2met-demo-v4'),
      mockSession: localStorage.getItem('agree2met-mock-session'),
      theme: localStorage.getItem('agree2met-theme'),
    }));
    expect(storageCheck.demoV4).toBeNull();
    expect(storageCheck.mockSession).toBeNull();
    expect(storageCheck.theme).toBe('light');

    // User stays logged out on Landing
    await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Go to dashboard/i })).toHaveCount(0);

    // /app refuses fake local session and redirects to /login without showing Studio Collective or Alex Morgan
    await page.goto('/app');
    await page.waitForURL(/\/login\?.*redirect=%2Fapp/);
    await expect(page.getByText(/Studio Collective/i)).toHaveCount(0);
    await expect(page.getByText(/Alex Morgan/i)).toHaveCount(0);
    await expect(page.getByText(/No access token provided/i)).toHaveCount(0);
  });
});
