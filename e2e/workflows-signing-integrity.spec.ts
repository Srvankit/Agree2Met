import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { AuthPage } from './pages/AuthPage.js';
import { WizardPage } from './pages/WizardPage.js';
import { DetailPage } from './pages/DetailPage.js';
import { SigningPage } from './pages/SigningPage.js';
import { clearMailpit, waitForMailpitMessage } from './helpers/mailpit.js';
import { testDb } from './helpers/test-db.js';

async function getSignTokenForEmail(email: string): Promise<string> {
  const { detail } = await waitForMailpitMessage(
    (m, d) =>
      (m.To || []).some((t: any) => String(t.Address).toLowerCase() === email.toLowerCase()) &&
      /\/sign#/.test(`${d.HTML || ''}\n${d.Text || ''}`),
    25_000,
  );
  const body = `${detail.HTML || ''}\n${detail.Text || ''}`;
  const m = body.match(/\/sign#([A-Za-z0-9._-]+)/);
  if (!m) throw new Error(`No signing token found in Mailpit email for ${email}`);
  return m[1];
}

test.describe('Section 11F.4 — Signing Workflows, Executed PDF Verification & Integrity Tamper Detection', () => {
  test('Parallel 3 signers -> executed PDF text/hashes check -> Integrity OK -> guarded DB tamper -> Integrity MISMATCH -> INTEGRITY_ALERT notification', async ({
    browser,
    page,
  }) => {
    await clearMailpit();
    const ts = Date.now();
    const signers = [
      { name: 'Signer One', email: `s1-${ts}@example.com` },
      { name: 'Signer Two', email: `s2-${ts}@example.com` },
      { name: 'Signer Three', email: `s3-${ts}@example.com` },
    ];

    const auth = new AuthPage(page);
    await auth.login('alex@agree2met.com', 'Demo@1234');

    const wiz = new WizardPage(page);
    await wiz.gotoNew();
    const title = `E2E Parallel 3-Signer ${ts}`;
    await wiz.fillStep0({ title, signingOrder: 'PARALLEL' });
    await wiz.fillPartiesAndAdvance(signers.map((s) => ({ ...s, role: 'COUNTERPARTY' as const })));
    await wiz.advanceStepsToFinalization();
    const agId = await wiz.saveDraftAndOpenDetail();

    const detail = new DetailPage(page);
    await detail.sendForSignature();

    for (const signer of signers) {
      const token = await getSignTokenForEmail(signer.email);
      const sCtx = await browser.newContext();
      const sPage = await sCtx.newPage();
      const sp = new SigningPage(sPage);
      await sp.openWithToken(token);
      await sp.consentAndReview();
      await sp.completeTypedSignature(signer.name);
      await sCtx.close();
    }

    // Verify Agreement is Completed and Executed PDF compiles & downloads cleanly
    await expect(async () => {
      await detail.goto(agId);
      await expect(page.getByText(/Completed/i).first()).toBeVisible();
      await detail.selectTab('Documents');
      await expect(page.getByRole('button', { name: 'Download PDF' }).first()).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 45_000, intervals: [1500, 2000, 3000] });

    const dlBtn = page.getByRole('button', { name: 'Download PDF' }).first();
    const [dlOrPopup] = await Promise.all([
      Promise.race([
        page.waitForEvent('download').then((d) => ({ kind: 'download' as const, d })),
        page.waitForEvent('popup').then((p) => ({ kind: 'popup' as const, p })),
      ]),
      dlBtn.click(),
    ]);
    let savedPath: string;
    if (dlOrPopup.kind === 'download') {
      savedPath = (await dlOrPopup.d.path())!;
    } else {
      const pdfUrl = dlOrPopup.p.url();
      await dlOrPopup.p.close().catch(() => {});
      const resp = await page.request.get(pdfUrl);
      expect(resp.ok()).toBeTruthy();
      const tmpPdf = `e2e/artifacts/executed-${Date.now()}.pdf`;
      fs.mkdirSync('e2e/artifacts', { recursive: true });
      fs.writeFileSync(tmpPdf, await resp.body());
      savedPath = tmpPdf;
    }
    expect(savedPath && fs.existsSync(savedPath)).toBeTruthy();

    const parsedPdf = testDb.parsePdf(savedPath!);
    expect(parsedPdf.text).toContain(title);
    for (const signer of signers) {
      expect(parsedPdf.text).toContain(signer.name);
    }
    expect(parsedPdf.text).toMatch(/Certificate|Executed|Signature|SHA-256|Hash/i);

    // Run Integrity Check -> OK
    await detail.selectTab('Activity & Audit');
    await page.getByRole('button', { name: 'Run integrity check' }).click();
    await expect(page.getByText(/Integrity verified: OK|OK · Checked/i).first()).toBeVisible({ timeout: 20_000 });

    // Tamper stored clause directly in isolated DB -> Re-run Integrity Check -> MISMATCH + INTEGRITY_ALERT
    testDb.tamperAgreement(agId);
    await page.getByRole('button', { name: 'Run integrity check' }).click();
    await expect(page.getByText(/MISMATCH/i).first()).toBeVisible({ timeout: 20_000 });

    await page.goto('/app/notifications');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/INTEGRITY_ALERT|Integrity.*mismatch/i).first()).toBeVisible({ timeout: 15_000 });
  });

  test('Sequential 2 tiers + Reviewer Approve & Request Changes + Access code (wrong, locked, correct) + Resend + Decline + Cancel + Expiry', async ({
    browser,
    page,
  }) => {
    await clearMailpit();
    const ts = Date.now();
    const auth = new AuthPage(page);
    await auth.login('alex@agree2met.com', 'Demo@1234');
    const wiz = new WizardPage(page);
    const detail = new DetailPage(page);

    // A) Sequential 2-tier signing + Access Code ("482910") on Tier 1
    const seq1 = `seq1-${ts}@example.com`;
    const seq2 = `seq2-${ts}@example.com`;
    await wiz.gotoNew();
    await wiz.fillStep0({ title: `E2E Sequential ${ts}`, signingOrder: 'SEQUENTIAL' });
    await wiz.fillPartiesAndAdvance([
      { name: 'Tier One Signer', email: seq1, role: 'COUNTERPARTY', signOrder: 1 },
      { name: 'Tier Two Signer', email: seq2, role: 'COUNTERPARTY', signOrder: 2 },
    ]);
    await wiz.advanceStepsToFinalization();
    const seqId = await wiz.saveDraftAndOpenDetail();
    await detail.sendForSignature({ accessCodesByParty: { 'Tier One Signer': '482910' } });

    const tok1 = await getSignTokenForEmail(seq1);
    const ctx1 = await browser.newContext();
    const p1 = await ctx1.newPage();
    const sp1 = new SigningPage(p1);
    await sp1.openWithToken(tok1);
    await sp1.enterAccessCode('999999');
    await expect(p1.getByText(/invalid|incorrect/i).first()).toBeVisible();
    await sp1.enterAccessCode('482910');
    await sp1.consentAndReview();
    await sp1.completeTypedSignature('Tier One Signer');
    await ctx1.close();

    // Tier 2 gets invite AFTER Tier 1 signs
    const tok2 = await getSignTokenForEmail(seq2);
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    const sp2 = new SigningPage(p2);
    await sp2.openWithToken(tok2);
    await sp2.consentAndReview();
    await sp2.completeTypedSignature('Tier Two Signer');
    await ctx2.close();

    // B) Wrong access code -> lockout path on separate agreement
    await clearMailpit();
    const lockEmail = `lock-${ts}@example.com`;
    await wiz.gotoNew();
    await wiz.fillStep0({ title: `E2E Access Lock ${ts}` });
    await wiz.fillPartiesAndAdvance([
      { name: 'Locked Signer', email: lockEmail, role: 'COUNTERPARTY' },
      { name: 'Observer Viewer', email: `obs-lock-${ts}@example.com`, role: 'VIEWER' },
    ]);
    await wiz.advanceStepsToFinalization();
    const lockId = await wiz.saveDraftAndOpenDetail();
    await detail.sendForSignature({ accessCodesByParty: { 'Locked Signer': '731904' } });
    const lockTok = await getSignTokenForEmail(lockEmail);
    const lockCtx = await browser.newContext();
    const lockPage = await lockCtx.newPage();
    const lockSp = new SigningPage(lockPage);
    await lockSp.openWithToken(lockTok);
    for (let i = 0; i < 7; i++) {
      const codeBox = lockPage.getByLabel('Access Code');
      if (await codeBox.isVisible()) {
        await Promise.all([
          lockPage.waitForResponse((r) => r.url().includes('/signing/')),
          lockSp.enterAccessCode(`00000${i}`),
        ]);
      } else {
        break;
      }
    }
    await expect(lockPage.getByText(/locked|too many/i).first()).toBeVisible({ timeout: 10_000 });
    await lockCtx.close();

    // C) Reviewer Approve + Reviewer Request Changes
    await clearMailpit();
    const revApproveEmail = `rev-ok-${ts}@example.com`;
    const revChangesEmail = `rev-chg-${ts}@example.com`;
    await wiz.gotoNew();
    await wiz.fillStep0({ title: `E2E Reviewer Flow ${ts}`, signingOrder: 'PARALLEL' });
    await wiz.fillPartiesAndAdvance([
      { name: 'Legal Reviewer', email: revApproveEmail, role: 'REVIEWER' },
      { name: 'Final Signer', email: `fin-rev-${ts}@example.com`, role: 'COUNTERPARTY' },
    ]);
    await wiz.advanceStepsToFinalization();
    await wiz.saveDraftAndOpenDetail();
    await detail.sendForSignature();
    const revTok = await getSignTokenForEmail(revApproveEmail);
    const revCtx = await browser.newContext();
    const revPage = await revCtx.newPage();
    const revSp = new SigningPage(revPage);
    await revSp.openWithToken(revTok);
    await revSp.consentAndReview();
    await revPage.getByRole('button', { name: 'Submit Review Decision' }).click();
    await revPage.getByLabel('Comments or requested revisions').fill('Approved cleanly by legal');
    await revPage.getByRole('button', { name: 'Approve Document' }).click();
    await expect(revPage.getByText(/Signature Recorded|Approved/i).first()).toBeVisible({ timeout: 15_000 });
    await revCtx.close();

    // Request changes path
    await clearMailpit();
    await wiz.gotoNew();
    await wiz.fillStep0({ title: `E2E Reviewer Changes ${ts}`, signingOrder: 'PARALLEL' });
    await wiz.fillPartiesAndAdvance([
      { name: 'Strict Reviewer', email: revChangesEmail, role: 'REVIEWER' },
      { name: 'Other Party', email: `other-rev-${ts}@example.com`, role: 'COUNTERPARTY' },
    ]);
    await wiz.advanceStepsToFinalization();
    await wiz.saveDraftAndOpenDetail();
    await detail.sendForSignature();
    const chgTok = await getSignTokenForEmail(revChangesEmail);
    const chgCtx = await browser.newContext();
    const chgPage = await chgCtx.newPage();
    const chgSp = new SigningPage(chgPage);
    await chgSp.openWithToken(chgTok);
    await chgSp.consentAndReview();
    await chgPage.getByRole('button', { name: 'Submit Review Decision' }).click();
    await chgPage.getByLabel('Comments or requested revisions').fill('Clause 2 needs revised indemnity');
    await chgPage.getByRole('button', { name: 'Request Changes' }).click();
    await expect(chgPage.getByText(/Declined|Changes|Recorded/i).first()).toBeVisible({ timeout: 15_000 });
    await chgCtx.close();

    // D) Resend (old link dead, new link valid) + Decline
    await clearMailpit();
    const resendEmail = `resend-${ts}@example.com`;
    await wiz.gotoNew();
    await wiz.fillStep0({ title: `E2E Resend Decline ${ts}` });
    await wiz.fillPartiesAndAdvance([
      { name: 'Resend Signer', email: resendEmail, role: 'COUNTERPARTY' },
      { name: 'Viewer Two', email: `v2-${ts}@example.com`, role: 'VIEWER' },
    ]);
    await wiz.advanceStepsToFinalization();
    const resId = await wiz.saveDraftAndOpenDetail();
    await detail.sendForSignature();
    const oldTok = await getSignTokenForEmail(resendEmail);

    await clearMailpit();
    await detail.goto(resId);
    await detail.selectTab('Parties');
    await page.getByRole('button', { name: /Resend/i }).first().click();
    await expect(page.getByText(/resent|invitation sent/i).first()).toBeVisible({ timeout: 15_000 });
    const newTok = await getSignTokenForEmail(resendEmail);
    expect(newTok).not.toBe(oldTok);

    const resCtx = await browser.newContext();
    const resPage = await resCtx.newPage();
    await resPage.goto(`/sign#${oldTok}`);
    await expect(resPage.getByText(/no longer valid|invalid|expired/i).first()).toBeVisible({ timeout: 15_000 });

    const newSp = new SigningPage(resPage);
    await newSp.openWithToken(newTok);
    await newSp.consentAndReview();
    await resPage.getByRole('button', { name: 'Decline to sign' }).click();
    await resPage.getByLabel(/Reason for declining/i).fill('Commercial terms disagree with SLA');
    await resPage.getByRole('button', { name: 'Confirm decline' }).click();
    await expect(resPage.getByText(/Agreement Declined/i)).toBeVisible({ timeout: 15_000 });
    await resCtx.close();

    // E) Cancel agreement -> old signing link dead
    await clearMailpit();
    const cancelEmail = `cancel-${ts}@example.com`;
    await wiz.gotoNew();
    await wiz.fillStep0({ title: `E2E Cancel ${ts}` });
    await wiz.fillPartiesAndAdvance([
      { name: 'Cancel Signer', email: cancelEmail, role: 'COUNTERPARTY' },
      { name: 'Viewer Three', email: `v3-${ts}@example.com`, role: 'VIEWER' },
    ]);
    await wiz.advanceStepsToFinalization();
    const canId = await wiz.saveDraftAndOpenDetail();
    await detail.sendForSignature();
    const canTok = await getSignTokenForEmail(cancelEmail);

    await detail.goto(canId);
    await page.getByRole('button', { name: 'Cancel agreement' }).first().click();
    const cancelDlg = page.locator('dialog[open]').first();
    await cancelDlg.locator('input, textarea').first().fill('Cancelled in E2E test');
    await cancelDlg.getByRole('button', { name: /Confirm|Cancel agreement/i }).last().click();
    await expect(page.getByText(/Cancelled/i).first()).toBeVisible({ timeout: 15_000 });

    const canCtx = await browser.newContext();
    const canPage = await canCtx.newPage();
    await canPage.goto(`/sign#${canTok}`);
    await expect(canPage.getByText(/no longer valid|cancelled|invalid/i).first()).toBeVisible({ timeout: 15_000 });
    await canCtx.close();

    // F) Expiry via guarded DB time helper -> expired portal screen + Expired status
    await clearMailpit();
    const expEmail = `exp-${ts}@example.com`;
    await wiz.gotoNew();
    await wiz.fillStep0({ title: `E2E Expiry ${ts}` });
    await wiz.fillPartiesAndAdvance([
      { name: 'Expiry Signer', email: expEmail, role: 'COUNTERPARTY' },
      { name: 'Viewer Four', email: `v4-${ts}@example.com`, role: 'VIEWER' },
    ]);
    await wiz.advanceStepsToFinalization();
    const expId = await wiz.saveDraftAndOpenDetail();
    await detail.sendForSignature();
    const expTok = await getSignTokenForEmail(expEmail);

    testDb.expireAgreement(expId);
    const expCtx = await browser.newContext();
    const expPage = await expCtx.newPage();
    await expPage.goto(`/sign#${expTok}`);
    await expect(expPage.getByText(/expired/i).first()).toBeVisible({ timeout: 15_000 });
    await expCtx.close();
    await detail.goto(expId);
    await expect(page.getByText(/Expired/i).first()).toBeVisible();
    expect(lockId).toBeTruthy();
    expect(seqId).toBeTruthy();
  });
});
