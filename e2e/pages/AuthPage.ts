import { Page, expect } from '@playwright/test';

export class AuthPage {
  constructor(private readonly page: Page) {}

  async login(email: string, password: string) {
    await this.page.goto('/login');
    await this.page.waitForLoadState('networkidle');

    // /login redirects authenticated sessions to /app; reuse if matching user, else sign out first
    if (new URL(this.page.url()).pathname === '/app') {
      const meRes = await this.page.request.get('http://localhost:5000/api/v1/auth/me').catch(() => null);
      const meJson = meRes && meRes.ok() ? await meRes.json().catch(() => null) : null;
      const currentEmail = String(meJson?.data?.user?.email || meJson?.data?.email || '').toLowerCase();
      if (currentEmail === email.toLowerCase()) {
        await expect(this.page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
        return;
      }
      await this.logoutFromSidebar();
      await this.page.goto('/login');
      await this.page.waitForLoadState('networkidle');
    }

    await this.page.getByLabel('Email address').fill(email);
    await this.page.getByLabel('Password', { exact: true }).fill(password);
    await this.page.getByRole('button', { name: 'Sign in' }).click();
    await this.page.waitForURL((u) => u.pathname === '/app');
    await this.page.waitForLoadState('networkidle');
    await expect(this.page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
  }

  async register(name: string, email: string, password: string) {
    await this.page.goto('/register');
    await this.page.waitForLoadState('networkidle');
    await this.page.getByLabel('Full name').fill(name);
    await this.page.getByLabel('Email address').fill(email);
    await this.page.getByLabel('Password', { exact: true }).fill(password);
    await this.page.getByRole('checkbox').check();
    await this.page.getByRole('button', { name: /Create account/i }).click();
    await expect(this.page.getByRole('status')).toBeVisible({ timeout: 20_000 });
  }

  async logoutFromSidebar() {
    const accountTrigger = this.page.locator('aside button[aria-haspopup="menu"]').last();
    await accountTrigger.click();
    await this.page.getByRole('menuitem', { name: 'Sign out' }).click();
    await this.page.waitForURL((u) => u.pathname === '/');
  }
}
