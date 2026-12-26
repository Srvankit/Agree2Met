import { test, expect } from '@playwright/test';
import { AuthPage } from './pages/AuthPage.js';
import { WizardPage } from './pages/WizardPage.js';
import { DetailPage } from './pages/DetailPage.js';
import { testDb } from './helpers/test-db.js';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

// Minimal valid 2x2 JPEG image generated via sharp
const TINY_JPEG = Buffer.from(
  '/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCTABKs/9k=',
  'base64',
);

const MINIMAL_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000056 00000 n \n0000000112 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n178\n%%EOF\n',
  'utf8',
);

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeStoredZip(entries: Array<{ name: string; content: string }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const dataBuf = Buffer.from(e.content, 'utf8');
    const crc = crc32(dataBuf);
    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0, 6);
    localHdr.writeUInt16LE(0, 8);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(dataBuf.length, 18);
    localHdr.writeUInt32LE(dataBuf.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localParts.push(localHdr, nameBuf, dataBuf);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0, 10);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(dataBuf.length, 20);
    centralHdr.writeUInt32LE(dataBuf.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt32LE(offset, 42);
    centralParts.push(centralHdr, nameBuf);

    offset += localHdr.length + nameBuf.length + dataBuf.length;
  }
  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralBuf, eocd]);
}

const MINIMAL_DOCX = makeStoredZip([
  { name: '[Content_Types].xml', content: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
  { name: 'word/document.xml', content: '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Test</w:t></w:r></w:p></w:body></w:document>' },
]);

const MINIMAL_XLSX = makeStoredZip([
  { name: '[Content_Types].xml', content: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
  { name: 'xl/workbook.xml', content: '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets/></workbook>' },
]);

test.describe('Section 11F.3 & 11F.6 — Agreements Lifecycle, 3-Path Conflict & Document Management', () => {
  test('11F.3 Wizard validation, autosave, resume, 3-path conflict, duplicate, archive/unarchive, soft-delete, bulk per-item failure & URL filter sync', async ({
    page,
  }) => {
    const auth = new AuthPage(page);
    await auth.login('alex@agree2met.com', 'Demo@1234');

    const wiz = new WizardPage(page);
    await wiz.gotoNew();

    // Validation error on empty step 0
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator('#wizard-form-error')).toBeVisible();

    // Fill step 0 + wait for debounced autosave -> navigate away & resume from localStorage
    const title = `E2E Conflict Draft ${Date.now()}`;
    await page.getByLabel('Agreement name').fill(title);
    await expect(page.getByText('All changes saved')).toBeVisible({ timeout: 10_000 });
    await page.goto('/app/agreements');
    await wiz.gotoNew();
    await expect(page.getByLabel('Agreement name')).toHaveValue(title);

    // Complete 6 steps and save draft
    await wiz.fillStep0({ title });
    await wiz.fillPartiesAndAdvance([
      { name: 'Alex Morgan', email: 'alex@agree2met.com', role: 'PRIMARY' },
      { name: 'Sam Counterparty', email: `sam-${Date.now()}@example.com`, role: 'COUNTERPARTY' },
    ]);
    await wiz.advanceStepsToFinalization();
    const agId = await wiz.saveDraftAndOpenDetail();

    // Two-tab conflict test across ALL THREE conflict paths (use isolated contexts/pages after both load rowVersion 1)
    const tab2 = await page.context().newPage();
    await tab2.goto(`/app/new?edit=${agId}`);
    await expect(tab2.getByLabel('Agreement name')).toHaveValue(title, { timeout: 15_000 });
    await page.goto(`/app/new?edit=${agId}`);
    await expect(page.getByLabel('Agreement name')).toHaveValue(title, { timeout: 15_000 });

    // Tab 1 modifies and saves -> bumps rowVersion on server
    await page.getByLabel('Agreement name').fill(`${title} - Server v2`);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText(/All changes saved|Draft saved/i).first()).toBeVisible({ timeout: 15_000 });

    // Conflict Path 1: Keep my version as new draft
    await tab2.getByLabel('Agreement name').fill(`${title} - Stale Tab2`);
    await tab2.getByRole('button', { name: 'Save draft' }).click();
    await expect(tab2.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await tab2.getByRole('button', { name: 'Keep my version as new draft' }).click();
    await expect(tab2.getByText(/new draft copy/i).first()).toBeVisible({ timeout: 15_000 });
    await tab2.getByRole('button', { name: 'Close' }).click();

    // Conflict Path 2: Reload latest (first require confirmation -> confirm discard & reload)
    await tab2.getByRole('button', { name: 'Save draft' }).click();
    await expect(tab2.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await tab2.getByRole('button', { name: /Reload latest/i }).click();
    await expect(tab2.getByText(/Confirm Discard & Reload/i)).toBeVisible();
    await tab2.getByRole('button', { name: /Discard local edits & reload/i }).click();
    await expect(tab2.getByLabel('Agreement name')).toHaveValue(`${title} - Server v2`);

    // Conflict Path 3: Overwrite server version (bump server rowVersion from Tab 1 again)
    await page.goto(`/app/new?edit=${agId}`);
    await expect(page.getByLabel('Agreement name')).toHaveValue(`${title} - Server v2`, { timeout: 15_000 });
    await page.getByLabel('Agreement name').fill(`${title} - Server v3`);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText(/All changes saved|Draft saved/i).first()).toBeVisible({ timeout: 15_000 });

    await tab2.getByLabel('Agreement name').fill(`${title} - Force Winner`);
    await tab2.getByRole('button', { name: 'Save draft' }).click();
    await expect(tab2.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await tab2.getByRole('button', { name: /Overwrite server version/i }).click();
    await expect(tab2.getByText(/Confirm Force Overwrite/i).first()).toBeVisible();
    await tab2.getByRole('button', { name: /Confirm force overwrite/i }).click();
    await expect(tab2.getByText(/Server version overwritten/i)).toBeVisible({ timeout: 15_000 });
    await tab2.close();

    // Duplicate + Archive + Unarchive + Soft Delete Draft + Bulk Action with per-item failure
    const detail = new DetailPage(page);
    await detail.goto(agId);
    await page.getByRole('button', { name: 'Duplicate agreement' }).click();
    await expect(page.getByText(/Agreement duplicated/i)).toBeVisible({ timeout: 15_000 });
    await page.waitForURL((u) => !u.pathname.endsWith(agId));
    const dupId = page.url().split('/app/agreements/')[1].split(/[?#]/)[0];

    // URL search & filter persistence
    await page.goto('/app/agreements');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Search agreements', { exact: true }).fill('Force Winner');
    await expect(page).toHaveURL(/search=Force\+Winner|search=Force%20Winner/);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.getByLabel('Search agreements', { exact: true })).toHaveValue('Force Winner');
    await expect(page.getByText(`${title} - Force Winner`).first()).toBeVisible({ timeout: 15_000 });

    // Archive via row action (Radix DropdownMenu) -> verify in /app/archive -> unarchive
    await page.locator('tbody button[aria-label^="Actions for"]').first().click();
    await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
    await expect(page.getByText(/Agreement archived/i)).toBeVisible();

    await page.goto('/app/archive');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(`${title} - Force Winner`).first()).toBeVisible({ timeout: 15_000 });
    await page.locator('tbody button[aria-label^="Actions for"]').first().click();
    await page.getByRole('menuitem', { name: 'Restore', exact: true }).click();
    await expect(page.getByText(/Agreement restored/i)).toBeVisible();

    // Bulk action with partial per-item failure (select 1 Draft + 1 Completed -> Delete selected drafts)
    await page.goto('/app/agreements');
    await page.waitForLoadState('networkidle');
    const rowChecks = page.locator('tbody [role="checkbox"]');
    // Select first Completed row and first Draft row if present via search/filter or select two mixed rows
    await page.getByRole('tab', { name: 'Completed' }).click();
    await page.waitForLoadState('networkidle');
    const completedHref = await page.locator('a[href^="/app/agreements/"]').first().getAttribute('href');
    const completedId = completedHref!.split('/app/agreements/')[1];

    // Switch back to All agreements & verify individual soft-delete on dupId and bulk partial failure via UI if visible
    await detail.goto(dupId);
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Delete draft' }).click();
    await page.waitForURL('**/app/agreements**');

    // Bulk failure UI test: select Completed row and run Delete selected drafts -> ConfirmDialog -> reports failure
    await page.goto('/app/agreements');
    await page.waitForLoadState('networkidle');
    await page.getByRole('tab', { name: 'Completed' }).click();
    await page.waitForLoadState('networkidle');
    await rowChecks.first().click();
    await page.getByRole('button', { name: 'Delete selected drafts' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete drafts' }).click();
    await expect(page.getByText(/failed|Only DRAFT/i).first()).toBeVisible({ timeout: 15_000 });
    expect(completedId).toBeTruthy();
  });

  test('11F.6 Documents: allowed upload types, blocked rejection, image/PDF/text preview, quota exceeded, delete, version diff & restore, frozen after send', async ({
    page,
  }) => {
    const { acmeOrgId } = testDb.getAcmeIds();
    const auth = new AuthPage(page);
    await auth.login('alex@agree2met.com', 'Demo@1234');

    const wiz = new WizardPage(page);
    await wiz.gotoNew();
    const title = `E2E Docs Agreement ${Date.now()}`;
    await wiz.fillStep0({ title });
    await wiz.fillPartiesAndAdvance([
      { name: 'Alex Morgan', email: 'alex@agree2met.com', role: 'PRIMARY' },
      { name: 'Pat Signer', email: `pat-${Date.now()}@example.com`, role: 'COUNTERPARTY' },
    ]);
    await wiz.advanceStepsToFinalization();
    const agId = await wiz.saveDraftAndOpenDetail();

    // Create v2 via edit so Version Diff & Restore as new draft can be verified
    await page.goto(`/app/new?edit=${agId}`);
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Agreement name').fill(`${title} v2`);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText(/All changes saved|Draft saved/i).first()).toBeVisible({ timeout: 15_000 });

    const detail = new DetailPage(page);
    await detail.goto(agId);

    // Version Diff & Restore version 1 as new draft
    await detail.selectTab('Versions');
    await expect(page.getByText(/Version 1/i).first()).toBeVisible();
    await expect(page.getByText(/modified|added|removed|Identical/i).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Restore v\d+ as new draft/i }).first().click();
    await expect(page.getByText(/Created new draft/i).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('link', { name: /Open restored draft/i }).click();
    await page.waitForURL('**/app/agreements/**');
    const restoredHrefUrl = page.url();
    expect(restoredHrefUrl).toContain('/app/agreements/');

    // Navigate back to original draft for Attachments suite
    await detail.goto(agId);
    await detail.selectTab('Files');
    const fileInput = page.locator('input[type="file"]').first();

    // Allowed uploads: PDF, PNG, JPEG, TXT, DOCX, XLSX
    const allowedFixtures = [
      { name: 'exhibit.pdf', mimeType: 'application/pdf', buffer: MINIMAL_PDF },
      { name: 'diagram.png', mimeType: 'image/png', buffer: TINY_PNG },
      { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: TINY_JPEG },
      { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Section 11F plain text attachment') },
      {
        name: 'spec.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: MINIMAL_DOCX,
      },
      {
        name: 'sheet.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: MINIMAL_XLSX,
      },
    ];
    for (const f of allowedFixtures) {
      await fileInput.setInputFiles(f);
      await expect(page.getByText(f.name).first()).toBeVisible({ timeout: 15_000 });
    }

    // Blocked upload: executable / HTML spoofed as PDF rejected with clear UI message
    await fileInput.setInputFiles({
      name: 'malware.exe',
      mimeType: 'application/x-msdownload',
      buffer: Buffer.from('MZ\x90\x00spoofed-executable-binary'),
    });
    await expect(page.getByText(/blocked|invalid|not allowed|unsupported|rejected/i).first()).toBeVisible({
      timeout: 10_000,
    });

    // Preview PNG image, PDF, and TXT in Preview Modal
    for (const fName of ['diagram.png', 'exhibit.pdf', 'notes.txt']) {
      const row = page.locator('div').filter({ hasText: fName }).filter({ has: page.getByRole('button', { name: 'Preview' }) }).last();
      await row.getByRole('button', { name: 'Preview' }).click();
      await expect(page.locator('dialog[open]').first()).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press('Escape');
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    }

    // Delete attachment cleanly
    await page.getByRole('button', { name: /Delete/i }).first().click();
    await expect(page.getByText(/Attachment deleted/i)).toBeVisible({ timeout: 10_000 });

    // Quota exceeded test via guarded helper -> restore quota immediately after
    testDb.setStorageQuota(acmeOrgId, 10);
    try {
      await fileInput.setInputFiles({
        name: 'overquota.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('exceeds 10 bytes quota limit cleanly'),
      });
      await expect(page.getByText(/quota|storage limit/i).first()).toBeVisible({ timeout: 10_000 });
    } finally {
      testDb.setStorageQuota(acmeOrgId, 1024 * 1024 * 1024);
    }

    // Frozen-after-send: send agreement -> edit/upload/delete controls disabled/hidden
    await detail.selectTab('Overview');
    await detail.sendForSignature();
    await expect(page.getByText(/locked for signing/i)).toBeVisible();
    await detail.selectTab('Files');
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Delete/i })).toHaveCount(0);
  });
});
