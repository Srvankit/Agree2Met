import { Page, expect } from '@playwright/test';

export class SigningPage {
  constructor(private readonly page: Page) {}

  async openWithToken(token: string) {
    await this.page.goto(`/sign#${token}`);
    await this.page.waitForLoadState('networkidle');
  }

  async enterAccessCode(code: string) {
    await this.page.getByLabel('Access Code').fill(code);
    await this.page.getByRole('button', { name: /Verify/i }).click();
  }

  async consentAndReview() {
    const box = this.page.getByRole('checkbox');
    await expect(box).toBeVisible({ timeout: 15_000 });
    await box.check();
    await this.page.getByRole('button', { name: /Review document/i }).click();
  }

  async completeTypedSignature(fullName: string) {
    await this.page.getByRole('button', { name: /Continue to signature/i }).click();
    await this.page.getByRole('button', { name: 'Switch to typed signature' }).click();
    await this.page.getByLabel('Type your full name').fill(fullName);
    await this.page.getByRole('button', { name: 'Confirm & sign' }).click();
    await expect(this.page.getByText(/Signature Recorded/i)).toBeVisible({ timeout: 20_000 });
  }
}
