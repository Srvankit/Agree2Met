import { Page, expect } from '@playwright/test';

export class DetailPage {
  constructor(private readonly page: Page) {}

  async goto(id: string) {
    await this.page.goto(`/app/agreements/${id}`);
    await expect(this.page.getByRole('tab', { name: 'Overview' })).toBeVisible({ timeout: 20_000 });
    await this.page.waitForLoadState('networkidle');
  }

  async selectTab(name: string) {
    await this.page.getByRole('tab', { name, exact: true }).click();
  }

  async sendForSignature(opts?: {
    accessCodes?: string[];
    accessCodesByParty?: Record<string, string>;
    expiryDays?: number;
    message?: string;
  }) {
    await this.page.getByRole('button', { name: 'Send for signature' }).click();
    const dlg = this.page.locator('dialog[aria-label="Send agreement for signature"][open]');
    await expect(dlg).toBeVisible();
    if (opts?.expiryDays) {
      await dlg.getByLabel('Invitation Expiration (Days)').fill(String(opts.expiryDays));
    }
    if (opts?.message) {
      await dlg.getByLabel('Optional Message to Recipients').fill(opts.message);
    }
    if (opts?.accessCodesByParty) {
      for (const [partyName, code] of Object.entries(opts.accessCodesByParty)) {
        await dlg.getByLabel(`Optional access code for ${partyName}`).fill(code);
      }
    } else if (opts?.accessCodes) {
      for (let i = 0; i < opts.accessCodes.length; i++) {
        if (opts.accessCodes[i]) {
          await dlg.getByPlaceholder('Access code (optional)').nth(i).fill(opts.accessCodes[i]);
        }
      }
    }
    await dlg.getByRole('button', { name: /Send invitations/i }).click();
    await expect(this.page.getByText(/Awaiting Signatures/i).first()).toBeVisible({ timeout: 20_000 });
  }
}
