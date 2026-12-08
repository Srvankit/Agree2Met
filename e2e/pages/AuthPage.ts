import { Page, expect } from '@playwright/test';

export class AuthPage {
  constructor(private readonly page: Page) {}

  async login(email: string, password: string) {
    await this.page.goto('/login');
    await this.page.waitForLoadState('networkidle');
    await this.page.getByLabel('Email address').fill(email);
    await this.page.getByLabel('Password', { exact: true }).fill(password);
    await this.page.getByRole('button', { name: 'Sign in' }).click();
    await this.page.waitForURL((u) => u.pathname === '/' || u.pathname === '/app');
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
    await this.page.locator('aside details summary').click();
    await this.page.locator('aside').getByRole('button', { name: 'Sign out' }).click();
    await this.page.waitForURL('**/auth**');
  }
}
