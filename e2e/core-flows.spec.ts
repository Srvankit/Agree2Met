import { test, expect, Page } from '@playwright/test';

const MAILPIT_API = 'http://127.0.0.1:8025/api/v1';

async function clearMailpit() {
  await fetch(`${MAILPIT_API}/messages`, { method: 'DELETE' }).catch(() => {});
}

async function waitForMailpitMessage(
  predicate: (msg: any, detail: any) => boolean,
  timeoutMs = 25_000,
): Promise<{ meta: any; detail: any }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const listRes = await fetch(`${MAILPIT_API}/messages`);
    if (listRes.ok) {
      const json: any = await listRes.json();
      for (const m of json.messages || []) {
        const detRes = await fetch(`${MAILPIT_API}/message/${m.ID}`);
        if (detRes.ok) {
          const detail: any = await detRes.json();
          if (predicate(m, detail)) {
            return { meta: m, detail };
          }
        }
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Timed out waiting for matching Mailpit email');
}

async function drawSignatureOnCanvas(page: Page) {
  const canvas = page.locator('canvas[aria-label="Draw your signature"]');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Signature canvas boundingBox missing');
  const sx = box.x + 40;
  const sy = box.y + box.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 90, sy - 20, { steps: 6 });
  await page.mouse.move(sx + 180, sy + 15, { steps: 6 });
  await page.mouse.up();
}

test.describe.serial('Phase 9 Close-Out Core Real-Browser E2E Flows', () => {
  test('(a) register -> read verification email from Mailpit -> verify -> login -> dashboard', async ({ page }) => {
    await clearMailpit();
    const uniqueEmail = `e2e-reg-${Date.now()}@example.com`;
    const password = 'E2ePassword!2026';

    await page.goto('/register');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Full name').fill('Elena Rostova');
    await page.getByLabel('Email address').fill(uniqueEmail);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await expect(page.getByText(/Password strength:/i)).not.toContainText('Not set');
    await page.getByRole('checkbox', { name: /I agree to the/i }).check();
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByText(/verification link has been sent/i)).toBeVisible();

    const { detail } = await waitForMailpitMessage((m) =>
      (m.To || []).some((t: any) => String(t.Address).toLowerCase() === uniqueEmail.toLowerCase()),
    );
    const bodyText = `${detail.HTML || ''}\n${detail.Text || ''}`;
    const verifyMatch = bodyText.match(/verify-email\?token=([A-Za-z0-9._-]+)/);
    expect(verifyMatch).not.toBeNull();

    await page.goto(`/verify-email?token=${verifyMatch![1]}`);
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/Email verified/i)).toBeVisible();

    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill(uniqueEmail);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await expect(page.getByLabel('Email address')).toHaveValue(uniqueEmail);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await page.waitForURL('**/');
    await expect(page.getByText(/Good morning|Connected to live workspace engine/i).first()).toBeVisible();
    await page.screenshot({ path: 'e2e/artifacts/flow-a-dashboard.png', fullPage: true });
  });

  test('(b)+(c) wizard agreement -> send to two signers -> Mailpit links in separate contexts -> draw signature -> Completed -> executed PDF downloadable & bell notification mark read', async ({
    browser,
    page,
  }) => {
    await clearMailpit();

    // Sign in as seeded Owner Alex Morgan
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/');
    await page.waitForLoadState('networkidle');

    const s1Email = `e2e-s1-${Date.now()}@example.com`;
    const s2Email = `e2e-s2-${Date.now()}@example.com`;
    const agTitle = `E2E Signing Agreement ${Date.now()}`;

    // Create agreement in Wizard
    await page.goto('/app/new');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Agreement name').fill(agTitle);
    const nextMonth = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    await page.getByLabel('Deadline / Expiration date').fill(nextMonth);
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 1: Parties (2 signers)
    const nameInputs = page.getByLabel('Full name / organization');
    const emailInputs = page.getByLabel('Email address');
    await nameInputs.nth(0).fill('Signer One');
    await emailInputs.nth(0).fill(s1Email);
    await nameInputs.nth(1).fill('Signer Two');
    await emailInputs.nth(1).fill(s2Email);
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 2: Terms (defaults present) -> Step 3: Payment -> Step 4: Review -> Step 5: Finalization
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.getByRole('button', { name: 'Save as draft' }).click();
    await page.waitForURL('**/app/agreements/**');
    const agreementUrl = page.url();

    // Send for signature
    await page.getByRole('button', { name: 'Send for signature' }).click();
    await page.getByRole('button', { name: 'Send invitations' }).click();
    await expect(page.getByText(/Awaiting signatures/i).first()).toBeVisible();

    // Read both Mailpit links and sign in two separate isolated BrowserContexts
    for (const [idx, signerEmail] of [s1Email, s2Email].entries()) {
      const { detail } = await waitForMailpitMessage(
        (m) =>
          (m.To || []).some((t: any) => String(t.Address).toLowerCase() === signerEmail.toLowerCase()) &&
          String(m.Subject).includes('Signature requested'),
      );
      const linkMatch = `${detail.HTML || ''}\n${detail.Text || ''}`.match(/\/sign#([A-Za-z0-9._-]+)/);
      expect(linkMatch).not.toBeNull();

      const ctx = await browser.newContext();
      const sPage = await ctx.newPage();
      try {
        await sPage.goto(`http://localhost:5173/sign#${linkMatch![1]}`);
        await sPage.waitForLoadState('networkidle');
        await expect(sPage.getByRole('heading', { name: 'Electronic consent', level: 1 })).toBeVisible();
        await sPage.locator('input[type="checkbox"]').check();
        await sPage.getByRole('button', { name: /Review document/i }).click();
        await sPage.getByRole('button', { name: /Continue to signature/i }).click();

        await drawSignatureOnCanvas(sPage);
        await sPage.getByRole('button', { name: 'Confirm & sign' }).click();
        await expect(sPage.getByRole('heading', { name: 'Signature Recorded' })).toBeVisible();
        await sPage.screenshot({ path: `e2e/artifacts/flow-b-signer-${idx + 1}.png`, fullPage: true });
      } finally {
        await ctx.close();
      }
    }

    // Creator checks Completed status and downloads Executed PDF (reloads until background worker marks READY)
    await expect(async () => {
      await page.goto(agreementUrl);
      await page.waitForLoadState('networkidle');
      await expect(page.getByText('Completed').first()).toBeVisible({ timeout: 5_000 });
      await page.getByRole('tab', { name: 'Documents', exact: true }).click();
      await expect(page.getByText('Executed PDF (with Certificate)')).toBeVisible({ timeout: 3_000 });
      await expect(page.getByText('READY').first()).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 45_000, intervals: [1_500] });

    const [dlResponse] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/documents/') && res.url().includes('/download')),
      page.getByRole('button', { name: 'Download PDF' }).first().click(),
    ]);
    expect(dlResponse.status()).toBe(200);
    const dlJson = await dlResponse.json();
    const downloadUrl = dlJson?.data?.downloadUrl;
    expect(downloadUrl).toBeTruthy();
    const pdfRes = await page.request.get(downloadUrl);
    expect(pdfRes.status()).toBe(200);
    const pdfBytes = await pdfRes.body();
    expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    await page.screenshot({ path: 'e2e/artifacts/flow-b-completed-docs.png', fullPage: true });

    // (c) Notification bell shows creator notification and mark read works
    await page.reload();
    await page.getByRole('button', { name: 'Open notifications' }).click();
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
    const markReadBtns = page.getByRole('button', { name: 'Mark read' });
    const countBefore = await markReadBtns.count();
    expect(countBefore).toBeGreaterThanOrEqual(1);
    await markReadBtns.first().click();
    await expect(markReadBtns).toHaveCount(countBefore - 1);
    await page.screenshot({ path: 'e2e/artifacts/flow-c-notifications.png', fullPage: true });
  });

  test('(d) /app/ai with AI_PROVIDER=fake: enable AI as OWNER, explain a clause, disclaimer visible, delete conversation', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/');
    await page.waitForLoadState('networkidle');

    // Enable AI as OWNER in Settings -> Organization
    await page.goto('/app/settings');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Organization' }).click();
    const enableToggle = page.getByLabel('Enable Agree2Met AI Assistant for this organization');
    await expect(enableToggle).toBeVisible();
    if (!(await enableToggle.isChecked())) {
      await enableToggle.check();
      await page.getByLabel(/I acknowledge that submitted agreement text/i).check();
      await page.getByRole('button', { name: 'Save AI settings' }).click();
      await expect(page.getByText(/AI assistant enabled for organization/i)).toBeVisible();
    }

    // Visit /app/ai, explain a clause, verify disclaimer visible, delete conversation
    await page.goto('/app/ai');
    await page.waitForLoadState('networkidle');
    const aiMain = page.getByRole('main');
    await aiMain.getByLabel('Assistant mode').selectOption('Explain clause');
    await aiMain.getByLabel('Clause text to explain').fill(
      'Receiving Party shall protect Confidential Information using reasonable care for 3 years.',
    );
    await aiMain.getByRole('button', { name: 'Send', exact: true }).click();

    await expect(aiMain.getByText(/Agree2Met AI provides informational assistance only and does not constitute legal advice/i).first()).toBeVisible();
    await expect(aiMain.getByText(/limited strictly to the agreement text/i).first()).toBeVisible();
    await page.screenshot({ path: 'e2e/artifacts/flow-d-ai-explain.png', fullPage: true });

    // Delete the newly created conversation
    const deleteBtns = aiMain.locator('button[aria-label^="Delete "]');
    const delCountBefore = await deleteBtns.count();
    expect(delCountBefore).toBeGreaterThanOrEqual(1);
    await deleteBtns.first().click();
    await aiMain.getByRole('button', { name: 'Confirm delete' }).click();
    await expect(deleteBtns).toHaveCount(delCountBefore - 1);
    await page.screenshot({ path: 'e2e/artifacts/flow-d-ai-deleted.png', fullPage: true });

    // Restore AI setting back to disabled so integration tests remain deterministic
    await page.goto('/app/settings');
    await page.getByRole('button', { name: 'Organization' }).click();
    const disableToggle = page.getByLabel('Enable Agree2Met AI Assistant for this organization');
    if (await disableToggle.isChecked()) {
      await disableToggle.uncheck();
      await page.getByRole('button', { name: 'Save AI settings' }).click();
      await expect(page.getByText(/AI assistant disabled/i)).toBeVisible();
    }
  });

  test('(e) Phase 10: upload PDF attachment -> reload -> pdfjs preview -> integrity check OK -> edit clause -> version diff & restore new draft -> /app/documents quota & library', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email address').fill('alex@agree2met.com');
    await page.getByLabel('Password', { exact: true }).fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/');
    await page.waitForLoadState('networkidle');

    const agTitle = `E2E Phase 10 Docs Agreement ${Date.now()}`;

    await page.goto('/app/new');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Agreement name').fill(agTitle);
    const nextMonth = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    await page.getByLabel('Deadline / Expiration date').fill(nextMonth);
    await page.getByRole('button', { name: 'Continue' }).click();

    // Parties -> Terms -> Payment -> Review -> Finalize
    const nameInputs = page.getByLabel('Full name / organization');
    const emailInputs = page.getByLabel('Email address');
    await nameInputs.nth(0).fill('Phase10 Signer One');
    await emailInputs.nth(0).fill(`p10-s1-${Date.now()}@example.com`);
    await nameInputs.nth(1).fill('Phase10 Signer Two');
    await emailInputs.nth(1).fill(`p10-s2-${Date.now()}@example.com`);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Save as draft' }).click();
    await page.waitForURL('**/app/agreements/**');
    const agreementUrl = page.url();

    // Upload a valid minimal single-page PDF on the Files tab
    await page.getByRole('tab', { name: 'Files' }).click();
    const minimalPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000052 00000 n \n0000000101 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n169\n%%EOF\n',
      'utf8',
    );
    const attName = `phase10-e2e-${Date.now()}.pdf`;
    await page.locator('input[aria-label="Upload attachment file"]').setInputFiles({
      name: attName,
      mimeType: 'application/pdf',
      buffer: minimalPdf,
    });
    await expect(page.getByText(attName)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/SHA-256 [a-f0-9]{64}/i)).toBeVisible();

    // Reload and verify persistence + pdfjs-dist canvas preview
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.getByRole('tab', { name: 'Files' }).click();
    await expect(page.getByText(attName)).toBeVisible();
    await page.getByRole('button', { name: 'Preview' }).first().click();
    await expect(page.locator('dialog[open] canvas, [role="dialog"] canvas').first()).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: 'e2e/artifacts/flow-e-pdf-preview.png', fullPage: true });
    await page.keyboard.press('Escape');

    // Run integrity check and verify OK result
    await page.getByRole('tab', { name: 'Activity & Audit' }).click();
    await page.getByRole('button', { name: 'Run integrity check' }).click();
    await expect(page.getByText(/OK · Checked/i)).toBeVisible({ timeout: 25_000 });
    await page.screenshot({ path: 'e2e/artifacts/flow-e-integrity-ok.png', fullPage: true });

    // Edit agreement clause to produce v2 snapshot
    await page.getByRole('tab', { name: 'Overview' }).click();
    await page.getByRole('button', { name: 'Edit agreement' }).click();
    await page.waitForURL('**/app/new**');
    await expect(page.getByLabel('Agreement name')).not.toHaveValue('');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    const clauseArea = page.getByLabel('Clause text').first();
    await clauseArea.fill('Updated Phase 10 deliverable terms verified across versions.');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Save as draft' }).click();
    await page.waitForURL('**/app/agreements/**');

    // Versions tab: structured diff + restore v1 as new draft
    await page.getByRole('tab', { name: 'Versions' }).click();
    await expect(page.getByText('MODIFIED', { exact: true })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /Restore v\d+ as new draft/i }).click();
    await expect(page.getByText('Open restored draft →')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: 'e2e/artifacts/flow-e-version-diff-restore.png', fullPage: true });
    await page.getByText('Open restored draft →').click();
    await page.waitForURL('**/app/agreements/**');
    expect(page.url()).not.toBe(agreementUrl);

    // Unified Documents Library (/app/documents) & Storage Quota bar
    await page.goto('/app/documents');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('progressbar')).toBeVisible();
    await page.getByLabel('Filter document type').selectOption('ATTACHMENT');
    await expect(page.getByText(attName)).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: 'e2e/artifacts/flow-e-documents-library.png', fullPage: true });
  });
});
