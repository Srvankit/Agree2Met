import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';

const CANARY_DIR = path.resolve(process.cwd(), 'e2e/fixtures/canaries');

test.describe('Phase 12.0.5 — QA Harness Canaries (Axe, Dead-Control & Visual Threshold)', () => {
  test('Axe canary: fails WCAG 2.2 AA check on intentionally broken fixture (color-contrast, button-name, image-alt)', async ({
    page,
  }) => {
    const html = fs.readFileSync(path.join(CANARY_DIR, 'broken-axe.html'), 'utf8');
    await page.setContent(html);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    const criticalSeriousIds = results.violations
      .filter((v) => v.impact === 'critical' || v.impact === 'serious')
      .map((v) => v.id);

    expect(criticalSeriousIds.length).toBeGreaterThanOrEqual(2);
    expect(criticalSeriousIds).toContain('color-contrast');
    expect(criticalSeriousIds).toContain('button-name');
  });

  test('Dead-control canary: detects empty # link, non-activating tab, and placeholder copy', async ({ page }) => {
    const html = fs.readFileSync(path.join(CANARY_DIR, 'broken-dead-control.html'), 'utf8');
    await page.setContent(html);

    const deadControls: string[] = [];

    const tabs = page.getByRole('tab');
    for (let i = 0; i < (await tabs.count()); i++) {
      const t = tabs.nth(i);
      if (await t.isVisible()) {
        await t.click();
        if ((await t.getAttribute('aria-selected')) !== 'true') {
          deadControls.push(`tab "${await t.innerText()}" did not activate aria-selected`);
        }
      }
    }

    const links = page.locator('main a:visible');
    for (let i = 0; i < (await links.count()); i++) {
      const href = await links.nth(i).getAttribute('href');
      if (!href || href === '#') {
        deadControls.push(`link "${(await links.nth(i).innerText()).trim()}" has empty/# href`);
      }
    }

    const bodyText = (await page.locator('body').textContent()) || '';
    if (/Available in an upcoming release/i.test(bodyText)) {
      deadControls.push('contains stale "Available in an upcoming release" stub');
    }

    expect(deadControls).toHaveLength(3);
  });

  test('Visual canary: broken visual screenshot exceeds 2.5% diff ratio against committed 02-login baseline & CI never regenerates snapshots', async ({
    page,
  }) => {
    const baselineName = `02-login-chromium-${process.platform}.png`;
    const baselinePath = path.resolve(process.cwd(), 'e2e/a11y-responsive.spec.ts-snapshots', baselineName);
    const linuxBaselinePath = path.resolve(
      process.cwd(),
      'e2e/a11y-responsive.spec.ts-snapshots',
      '02-login-chromium-linux.png',
    );
    const resolvedBaseline = fs.existsSync(baselinePath) ? baselinePath : linuxBaselinePath;
    expect(fs.existsSync(resolvedBaseline), `Missing visual baseline ${resolvedBaseline}`).toBe(true);

    const html = fs.readFileSync(path.join(CANARY_DIR, 'broken-visual.html'), 'utf8');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.setContent(html);
    const brokenPngBase64 = (await page.screenshot({ animations: 'disabled' })).toString('base64');
    const baselinePngBase64 = fs.readFileSync(resolvedBaseline).toString('base64');

    const diffRatio = await page.evaluate(
      async ({ aB64, bB64 }) => {
        const decode = (b64: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = `data:image/png;base64,${b64}`;
          });
        const [imgA, imgB] = await Promise.all([decode(aB64), decode(bB64)]);
        const w = Math.min(imgA.width, imgB.width);
        const h = Math.min(imgA.height, imgB.height);
        const cA = document.createElement('canvas');
        cA.width = w;
        cA.height = h;
        const cB = document.createElement('canvas');
        cB.width = w;
        cB.height = h;
        const ctxA = cA.getContext('2d')!;
        const ctxB = cB.getContext('2d')!;
        ctxA.drawImage(imgA, 0, 0);
        ctxB.drawImage(imgB, 0, 0);
        const dataA = ctxA.getImageData(0, 0, w, h).data;
        const dataB = ctxB.getImageData(0, 0, w, h).data;
        let diffPixels = 0;
        for (let i = 0; i < dataA.length; i += 4) {
          if (
            Math.abs(dataA[i] - dataB[i]) > 10 ||
            Math.abs(dataA[i + 1] - dataB[i + 1]) > 10 ||
            Math.abs(dataA[i + 2] - dataB[i + 2]) > 10
          ) {
            diffPixels++;
          }
        }
        return diffPixels / (w * h);
      },
      { aB64: baselinePngBase64, bB64: brokenPngBase64 },
    );

    expect(diffRatio).toBeGreaterThan(0.025);

    // Also verify CI workflow never passes --update-snapshots
    const ciYml = fs.readFileSync(path.resolve(process.cwd(), '.github/workflows/ci.yml'), 'utf8');
    expect(ciYml).not.toMatch(/--update-snapshots|-u\b/);
  });
});
