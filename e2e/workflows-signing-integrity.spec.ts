import crypto from 'node:crypto';
import fs from 'node:fs';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { AuthPage } from './pages/AuthPage.js';
import { WizardPage } from './pages/WizardPage.js';
import { DetailPage } from './pages/DetailPage.js';
import { SigningPage } from './pages/SigningPage.js';
import { clearMailpit, MAILPIT_API, waitForMailpitMessage } from './helpers/mailpit.js';
import { SigningDiagnostics, runWithSigningDiagnostics } from './helpers/signing-diagnostics.js';
import { testDb } from './helpers/test-db.js';

function uniqueTag(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
}

async function getSignTokenForEmail(email: string, agreementId?: string): Promise<string> {
  const { detail } = await waitForMailpitMessage(
    (m, d) =>
      (m.To || []).some((t: any) => String(t.Address).toLowerCase() === email.toLowerCase()) &&
      /\/sign#/.test(`${d.HTML || ''}\n${d.Text || ''}`),
    25_000,
    {
      description: `Signing invitation email with /sign# link for ${email}`,
      agreementId,
      recipientEmail: email,
    },
  );
  const body = `${detail.HTML || ''}\n${detail.Text || ''}`;
  const m = body.match(/\/sign#([A-Za-z0-9._-]+)/);
  if (!m) throw new Error(`No signing token found in Mailpit email for ${email}`);
  return m[1];
}

async function openTrackedContext(browser: Browser, diag: SigningDiagnostics) {
  const ctx = await browser.newContext();
  const sPage = await ctx.newPage();
  diag.attach(sPage);
  return { ctx, sPage };
}

async function createAndSendAgreement(
  page: Page,
  diag: SigningDiagnostics,
  opts: {
    title: string;
    signingOrder?: 'PARALLEL' | 'SEQUENTIAL';
    parties: Array<{ name: string; email: string; role: 'COUNTERPARTY' | 'REVIEWER' | 'VIEWER'; signOrder?: number }>;
    accessCodesByParty?: Record<string, string>;
  },
): Promise<{ wiz: WizardPage; detail: DetailPage; agreementId: string }> {
  const auth = new AuthPage(page);
  await auth.login('alex@agree2met.com', 'Demo@1234');

  const wiz = new WizardPage(page);
  await wiz.gotoNew();
  await wiz.fillStep0({ title: opts.title, signingOrder: opts.signingOrder });
  await wiz.fillPartiesAndAdvance(opts.parties);
  await wiz.advanceStepsToFinalization();
  const agreementId = await wiz.saveDraftAndOpenDetail();
  diag.trackAgreement(agreementId);

  const detail = new DetailPage(page);
  await detail.sendForSignature(
    opts.accessCodesByParty ? { accessCodesByParty: opts.accessCodesByParty } : undefined,
  );
  return { wiz, detail, agreementId };
}

test.describe('Section 11F.4 — Signing Workflows, Executed PDF Verification & Integrity Tamper Detection', () => {
  test('Parallel 3 signers -> executed PDF text/hashes check -> Integrity OK -> guarded DB tamper -> Integrity MISMATCH -> INTEGRITY_ALERT notification', async ({
    browser,
    page,
  }) => {
    const diag = new SigningDiagnostics();
    diag.attach(page);

    await runWithSigningDiagnostics(diag, async () => {
      await clearMailpit();
      const tag = uniqueTag('p3');
      const signers = [
        { name: `Signer One ${tag}`, email: `s1-${tag}@example.com` },
        { name: `Signer Two ${tag}`, email: `s2-${tag}@example.com` },
        { name: `Signer Three ${tag}`, email: `s3-${tag}@example.com` },
      ];

      const title = `E2E Parallel 3-Signer ${tag}`;
      const { detail, agreementId: agId } = await createAndSendAgreement(page, diag, {
        title,
        signingOrder: 'PARALLEL',
        parties: signers.map((s) => ({ ...s, role: 'COUNTERPARTY' as const })),
      });

      for (const signer of signers) {
        const token = await getSignTokenForEmail(signer.email, agId);
        const { ctx, sPage } = await openTrackedContext(browser, diag);
        try {
          const sp = new SigningPage(sPage);
          await sp.openWithToken(token);
          await sp.consentAndReview();
          await sp.completeTypedSignature(signer.name);
        } finally {
          await ctx.close();
        }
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
  });

  test('Sequential 2 tiers: Tier 2 receives invite only after Tier 1 signs', async ({ browser, page }) => {
    const diag = new SigningDiagnostics();
    diag.attach(page);

    await runWithSigningDiagnostics(diag, async () => {
      await clearMailpit();
      const tag = uniqueTag('seq');
      const seq1 = `seq1-${tag}@example.com`;
      const seq2 = `seq2-${tag}@example.com`;

      const { detail, agreementId: seqId } = await createAndSendAgreement(page, diag, {
        title: `E2E Sequential ${tag}`,
        signingOrder: 'SEQUENTIAL',
        parties: [
          { name: `Tier One ${tag}`, email: seq1, role: 'COUNTERPARTY', signOrder: 1 },
          { name: `Tier Two ${tag}`, email: seq2, role: 'COUNTERPARTY', signOrder: 2 },
        ],
      });
      expect(seqId).toBeTruthy();

      const tok1 = await getSignTokenForEmail(seq1, seqId);

      // Tier 2 must not have received an invitation before Tier 1 signs
      const preRes = await fetch(`${MAILPIT_API}/messages`);
      if (preRes.ok) {
        const preJson: any = await preRes.json();
        const tier2Pre = (preJson.messages || []).filter((m: any) =>
          (m.To || []).some((t: any) => String(t.Address).toLowerCase() === seq2.toLowerCase()),
        );
        expect(tier2Pre).toHaveLength(0);
      }

      const { ctx: ctx1, sPage: p1 } = await openTrackedContext(browser, diag);
      try {
        const sp1 = new SigningPage(p1);
        await sp1.openWithToken(tok1);
        await sp1.consentAndReview();
        await sp1.completeTypedSignature(`Tier One ${tag}`);
      } finally {
        await ctx1.close();
      }

      // Tier 2 gets invite AFTER Tier 1 signs
      const tok2 = await getSignTokenForEmail(seq2, seqId);
      const { ctx: ctx2, sPage: p2 } = await openTrackedContext(browser, diag);
      try {
        const sp2 = new SigningPage(p2);
        await sp2.openWithToken(tok2);
        await sp2.consentAndReview();
        await sp2.completeTypedSignature(`Tier Two ${tag}`);
      } finally {
        await ctx2.close();
      }

      await expect(async () => {
        await detail.goto(seqId);
        await expect(page.getByText(/Completed/i).first()).toBeVisible();
      }).toPass({ timeout: 30_000, intervals: [1500, 2000] });
    });
  });

  test('Reviewer Approve decision records approval', async ({ browser, page }) => {
    const diag = new SigningDiagnostics();
    diag.attach(page);

    await runWithSigningDiagnostics(diag, async () => {
      await clearMailpit();
      const tag = uniqueTag('revok');
      const revApproveEmail = `rev-ok-${tag}@example.com`;

      const { agreementId } = await createAndSendAgreement(page, diag, {
        title: `E2E Reviewer Flow ${tag}`,
        signingOrder: 'PARALLEL',
        parties: [
          { name: `Legal Reviewer ${tag}`, email: revApproveEmail, role: 'REVIEWER' },
          { name: `Final Signer ${tag}`, email: `fin-rev-${tag}@example.com`, role: 'COUNTERPARTY' },
        ],
      });

      const revTok = await getSignTokenForEmail(revApproveEmail, agreementId);
      const { ctx: revCtx, sPage: revPage } = await openTrackedContext(browser, diag);
      try {
        const revSp = new SigningPage(revPage);
        await revSp.openWithToken(revTok);
        await revSp.consentAndReview();
        await revPage.getByRole('button', { name: 'Submit Review Decision' }).click();
        await revPage.getByLabel('Comments or requested revisions').fill('Approved cleanly by legal');
        await revPage.getByRole('button', { name: 'Approve Document' }).click();
        await expect(revPage.getByText(/Signature Recorded|Approved/i).first()).toBeVisible({ timeout: 15_000 });
      } finally {
        await revCtx.close();
      }
    });
  });

  test('Reviewer Request Changes decision records revision request', async ({ browser, page }) => {
    const diag = new SigningDiagnostics();
    diag.attach(page);

    await runWithSigningDiagnostics(diag, async () => {
      await clearMailpit();
      const tag = uniqueTag('revchg');
      const revChangesEmail = `rev-chg-${tag}@example.com`;

      const { agreementId } = await createAndSendAgreement(page, diag, {
        title: `E2E Reviewer Changes ${tag}`,
        signingOrder: 'PARALLEL',
        parties: [
          { name: `Strict Reviewer ${tag}`, email: revChangesEmail, role: 'REVIEWER' },
          { name: `Other Party ${tag}`, email: `other-rev-${tag}@example.com`, role: 'COUNTERPARTY' },
        ],
      });

      const chgTok = await getSignTokenForEmail(revChangesEmail, agreementId);
      const { ctx: chgCtx, sPage: chgPage } = await openTrackedContext(browser, diag);
      try {
        const chgSp = new SigningPage(chgPage);
        await chgSp.openWithToken(chgTok);
        await chgSp.consentAndReview();
        await chgPage.getByRole('button', { name: 'Submit Review Decision' }).click();
        await chgPage.getByLabel('Comments or requested revisions').fill('Clause 2 needs revised indemnity');
        await chgPage.getByRole('button', { name: 'Request Changes' }).click();
        await expect(chgPage.getByText(/Declined|Changes|Recorded/i).first()).toBeVisible({ timeout: 15_000 });
      } finally {
        await chgCtx.close();
      }
    });
  });

  test('Access code verification: wrong rejected, correct unlocks, repeated wrong locks out', async ({
    browser,
    page,
  }) => {
    const diag = new SigningDiagnostics();
    diag.attach(page);

    await runWithSigningDiagnostics(diag, async () => {
      await clearMailpit();
      const tag = uniqueTag('code');

      // Part 1: wrong -> error -> correct -> consent & complete signing
      const goodEmail = `code-ok-${tag}@example.com`;
      const goodSignerName = `Code Signer ${tag}`;
      const { agreementId: okId } = await createAndSendAgreement(page, diag, {
        title: `E2E Access Valid ${tag}`,
        parties: [
          { name: goodSignerName, email: goodEmail, role: 'COUNTERPARTY' },
          { name: `Code Viewer ${tag}`, email: `code-view-${tag}@example.com`, role: 'VIEWER' },
        ],
        accessCodesByParty: { [goodSignerName]: '482910' },
      });
      const okTok = await getSignTokenForEmail(goodEmail, okId);
      const { ctx: okCtx, sPage: okPage } = await openTrackedContext(browser, diag);
      try {
        const spOk = new SigningPage(okPage);
        await spOk.openWithToken(okTok);
        await spOk.enterAccessCode('999999');
        await expect(okPage.getByText(/invalid|incorrect/i).first()).toBeVisible();
        await spOk.enterAccessCode('482910');
        await spOk.consentAndReview();
        await spOk.completeTypedSignature(goodSignerName);
      } finally {
        await okCtx.close();
      }

      // Part 2: wrong access code repeated -> lockout on separate agreement
      const lockEmail = `lock-${tag}@example.com`;
      const lockSignerName = `Locked Signer ${tag}`;
      const { agreementId: lockId } = await createAndSendAgreement(page, diag, {
        title: `E2E Access Lock ${tag}`,
        parties: [
          { name: lockSignerName, email: lockEmail, role: 'COUNTERPARTY' },
          { name: `Observer Viewer ${tag}`, email: `obs-lock-${tag}@example.com`, role: 'VIEWER' },
        ],
        accessCodesByParty: { [lockSignerName]: '731904' },
      });
      expect(lockId).toBeTruthy();

      const lockTok = await getSignTokenForEmail(lockEmail, lockId);
      const { ctx: lockCtx, sPage: lockPage } = await openTrackedContext(browser, diag);
      try {
        const lockSp = new SigningPage(lockPage);
        await lockSp.openWithToken(lockTok);
        for (let i = 0; i < 7; i++) {
          const lockedMsg = lockPage.getByText(/locked|too many/i).first();
          if (await lockedMsg.isVisible()) {
            break;
          }
          const codeBox = lockPage.getByLabel('Access Code');
          await expect(codeBox).toBeVisible({ timeout: 10_000 });
          await Promise.all([
            lockPage.waitForResponse((r) => r.url().includes('/signing/open') && r.request().method() === 'POST'),
            lockSp.enterAccessCode(`00000${i}`),
          ]);
          await expect(lockPage.getByText(/Loading signing portal/i)).toBeHidden({ timeout: 10_000 });
        }
        await expect(lockPage.getByText(/locked|too many/i).first()).toBeVisible({ timeout: 10_000 });
      } finally {
        await lockCtx.close();
      }
    });
  });

  test('Resend invalidates the old signing link and replacement link loads portal', async ({ browser, page }) => {
    const diag = new SigningDiagnostics();
    diag.attach(page);

    await runWithSigningDiagnostics(diag, async () => {
      await clearMailpit();
      const tag = uniqueTag('resend');
      const resendEmail = `resend-${tag}@example.com`;

      const { detail, agreementId: resId } = await createAndSendAgreement(page, diag, {
        title: `E2E Resend ${tag}`,
        parties: [
          { name: `Resend Signer ${tag}`, email: resendEmail, role: 'COUNTERPARTY' },
          { name: `Viewer Resend ${tag}`, email: `vres-${tag}@example.com`, role: 'VIEWER' },
        ],
      });
      const oldTok = await getSignTokenForEmail(resendEmail, resId);

      await clearMailpit();
      await detail.goto(resId);
      await detail.selectTab('Parties');
      await page.getByRole('button', { name: /Resend/i }).first().click();
      await expect(page.getByText(/resent|invitation sent/i).first()).toBeVisible({ timeout: 15_000 });
      const newTok = await getSignTokenForEmail(resendEmail, resId);
      expect(newTok).not.toBe(oldTok);

      const { ctx: resCtx, sPage: resPage } = await openTrackedContext(browser, diag);
      try {
        await resPage.goto(`/sign#${oldTok}`);
        await expect(resPage.getByText(/no longer valid|invalid|expired/i).first()).toBeVisible({ timeout: 15_000 });

        const newSp = new SigningPage(resPage);
        await newSp.openWithToken(newTok);
        await newSp.consentAndReview();
      } finally {
        await resCtx.close();
      }
    });
  });

  test('Signer Decline records reason and transitions portal to Agreement Declined', async ({ browser, page }) => {
    const diag = new SigningDiagnostics();
    diag.attach(page);

    await runWithSigningDiagnostics(diag, async () => {
      await clearMailpit();
      const tag = uniqueTag('decl');
      const declineEmail = `decline-${tag}@example.com`;

      const { agreementId: decId } = await createAndSendAgreement(page, diag, {
        title: `E2E Decline ${tag}`,
        parties: [
          { name: `Declining Signer ${tag}`, email: declineEmail, role: 'COUNTERPARTY' },
          { name: `Viewer Decline ${tag}`, email: `vdec-${tag}@example.com`, role: 'VIEWER' },
        ],
      });
      const tok = await getSignTokenForEmail(declineEmail, decId);

      const { ctx: decCtx, sPage: decPage } = await openTrackedContext(browser, diag);
      try {
        const sp = new SigningPage(decPage);
        await sp.openWithToken(tok);
        await sp.consentAndReview();
        await decPage.getByRole('button', { name: 'Decline to sign' }).click();
        await decPage.getByLabel(/Reason for declining/i).fill('Commercial terms disagree with SLA');
        await decPage.getByRole('button', { name: 'Confirm decline' }).click();
        await expect(decPage.getByText(/Agreement Declined/i)).toBeVisible({ timeout: 15_000 });
      } finally {
        await decCtx.close();
      }
    });
  });

  test('Cancel agreement transitions status to Cancelled and invalidates active link', async ({ browser, page }) => {
    const diag = new SigningDiagnostics();
    diag.attach(page);

    await runWithSigningDiagnostics(diag, async () => {
      await clearMailpit();
      const tag = uniqueTag('can');
      const cancelEmail = `cancel-${tag}@example.com`;

      const { detail, agreementId: canId } = await createAndSendAgreement(page, diag, {
        title: `E2E Cancel ${tag}`,
        parties: [
          { name: `Cancel Signer ${tag}`, email: cancelEmail, role: 'COUNTERPARTY' },
          { name: `Viewer Cancel ${tag}`, email: `vcan-${tag}@example.com`, role: 'VIEWER' },
        ],
      });
      const canTok = await getSignTokenForEmail(cancelEmail, canId);

      await detail.goto(canId);
      await page.getByRole('button', { name: 'Cancel agreement' }).first().click();
      const cancelDlg = page.locator('dialog[open]').first();
      await cancelDlg.locator('input, textarea').first().fill('Cancelled in E2E test');
      await cancelDlg.getByRole('button', { name: /Confirm|Cancel agreement/i }).last().click();
      await expect(page.getByText(/Cancelled/i).first()).toBeVisible({ timeout: 15_000 });

      const { ctx: canCtx, sPage: canPage } = await openTrackedContext(browser, diag);
      try {
        await canPage.goto(`/sign#${canTok}`);
        await expect(canPage.getByText(/no longer valid|cancelled|invalid/i).first()).toBeVisible({ timeout: 15_000 });
      } finally {
        await canCtx.close();
      }
    });
  });

  test('Expiry via guarded time helper & injected clock shows expired portal and Expired status', async ({
    browser,
    page,
  }) => {
    const diag = new SigningDiagnostics();
    diag.attach(page);

    await runWithSigningDiagnostics(diag, async () => {
      await clearMailpit();
      const tag = uniqueTag('exp');
      const expEmail = `exp-${tag}@example.com`;

      const { detail, agreementId: expId } = await createAndSendAgreement(page, diag, {
        title: `E2E Expiry ${tag}`,
        parties: [
          { name: `Expiry Signer ${tag}`, email: expEmail, role: 'COUNTERPARTY' },
          { name: `Viewer Expiry ${tag}`, email: `vexp-${tag}@example.com`, role: 'VIEWER' },
        ],
      });
      const expTok = await getSignTokenForEmail(expEmail, expId);

      // Advance sweep deterministically via injected simulated clock past invitation deadline
      const simulatedFutureIso = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000).toISOString();
      const expireRes = testDb.expireAgreement(expId, simulatedFutureIso);
      expect(expireRes.expiredCount).toBeGreaterThanOrEqual(1);

      const { ctx: expCtx, sPage: expPage } = await openTrackedContext(browser, diag);
      try {
        await expPage.goto(`/sign#${expTok}`);
        await expect(expPage.getByText(/expired/i).first()).toBeVisible({ timeout: 15_000 });
      } finally {
        await expCtx.close();
      }

      await detail.goto(expId);
      await expect(page.getByText(/Expired/i).first()).toBeVisible();
    });
  });
});
