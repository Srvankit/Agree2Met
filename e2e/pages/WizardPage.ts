import { Page, expect } from '@playwright/test';

export interface WizardPartyInput {
  name: string;
  email: string;
  role?: 'COUNTERPARTY' | 'PRIMARY' | 'REVIEWER' | 'VIEWER';
  signOrder?: number;
}

export class WizardPage {
  constructor(private readonly page: Page) {}

  async gotoNew() {
    await this.page.goto('/app/new');
    await this.page.waitForLoadState('networkidle');
  }

  async fillStep0(opts: { title: string; deadline?: string; signingOrder?: 'PARALLEL' | 'SEQUENTIAL' }) {
    await this.page.getByLabel('Agreement name').fill(opts.title);
    const deadline = opts.deadline || new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
    await this.page.getByLabel('Deadline / Expiration date').fill(deadline);
    if (opts.signingOrder) {
      await this.page.getByLabel('Signing order').selectOption(opts.signingOrder);
    }
    await this.page.getByRole('button', { name: 'Continue' }).click();
  }

  async fillPartiesAndAdvance(parties: WizardPartyInput[]) {
    const addPartyBtn = this.page.getByRole('button', { name: 'Add party' });
    while ((await this.page.getByLabel('Full name / organization').count()) < parties.length) {
      await addPartyBtn.click();
    }
    for (let i = 0; i < parties.length; i++) {
      await this.page.getByLabel('Full name / organization').nth(i).fill(parties[i].name);
      await this.page.getByLabel('Email address').nth(i).fill(parties[i].email);
      if (parties[i].role) {
        await this.page.getByLabel('Role').nth(i).selectOption(parties[i].role!);
      }
      if (parties[i].signOrder !== undefined) {
        await this.page.getByLabel('Signing sequence').nth(i).fill(String(parties[i].signOrder));
      }
    }
    await this.page.getByRole('button', { name: 'Continue' }).click();
  }

  async advanceStepsToFinalization() {
    for (let i = 0; i < 3; i++) {
      await this.page.getByRole('button', { name: 'Continue' }).click();
    }
  }

  async saveDraftAndOpenDetail(): Promise<string> {
    await this.page.getByRole('button', { name: 'Save as draft' }).click();
    await this.page.waitForURL('**/app/agreements/**');
    await expect(this.page.getByRole('tab', { name: 'Overview' })).toBeVisible();
    await this.page.waitForLoadState('networkidle');
    const url = this.page.url();
    return url.split('/app/agreements/')[1].split(/[?#]/)[0];
  }
}
