// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPerfBudgets } from '../../scripts/check-perf-budgets.mjs';

describe('Wave 4 performance budgets & regression guards', () => {
  it('passes all deterministic build, split-chunk, font, and lazy-dep budgets', () => {
    const failures = checkPerfBudgets(path.resolve('dist/client'));
    expect(failures).toEqual([]);
  });

  it('keeps Landing hero and section eyebrows free of jetbrains-mono font-medium (saves 22 kB woff2)', () => {
    for (const rel of [
      'src/pages/Landing.tsx',
      'src/components/marketing/FinalCTA.tsx',
      'src/components/marketing/SectionHeading.tsx',
      'src/components/marketing/ProductPreview.tsx',
    ]) {
      const src = fs.readFileSync(path.resolve(rel), 'utf8');
      expect(src).not.toMatch(/font-mono[^"]*font-medium/);
      expect(src).not.toMatch(/blur-2xl/);
    }
  });

  it('preserves SSR HTML while applying content-visibility to below-the-fold Landing sections', () => {
    const src = fs.readFileSync(path.resolve('src/pages/Landing.tsx'), 'utf8');
    expect(src).toContain('[content-visibility:auto]');
    expect(src).toContain('<WorkflowSection />');
    expect(src).toContain('<FAQSection />');
  });

  it('reserves Documents storage quota card dimensions to prevent CLS on mobile and desktop', () => {
    const src = fs.readFileSync(path.resolve('src/pages/Documents.tsx'), 'utf8');
    expect(src).toContain('min-h-[92px]');
    expect(src).toContain('sm:min-h-[70px]');
    expect(src).toContain('Loading storage usage');
  });
});
