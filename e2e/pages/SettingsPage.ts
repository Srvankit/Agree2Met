import { Page, expect } from '@playwright/test';

export class SettingsPage {
  constructor(private readonly page: Page) {}

  async goto(tabName?: string) {
    await this.page.goto('/app/settings');
    await this.page.waitForLoadState('networkidle');
    if (tabName) {
      await this.page.getByRole('button', { name: tabName, exact: true }).click();
    }
  }

  async ensureAiEnabled(enabled: boolean) {
    await this.goto('Organization');
    const toggle = this.page.getByLabel('Enable Agree2Met AI Assistant for this organization');
    const current = await toggle.isChecked();
    if (current !== enabled) {
      if (enabled) {
        await toggle.check();
        const ack = this.page.getByLabel(/I acknowledge that submitted agreement text/i);
        if (await ack.isVisible()) await ack.check();
      } else {
        await toggle.uncheck();
      }
      await this.page.getByRole('button', { name: 'Save AI settings' }).click();
      await expect(this.page.getByText(/AI assistant (enabled|disabled)/i)).toBeVisible({ timeout: 15_000 });
    }
  }
}
