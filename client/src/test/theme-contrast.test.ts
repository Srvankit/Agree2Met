import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type Rgb = [number, number, number];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function oklchToSrgb(L: number, C: number, hDeg: number): Rgb {
  const hRad = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const mg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const sb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const toGamma = (c: number) => {
    const x = clamp01(c);
    return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  };
  return [toGamma(lr), toGamma(mg), toGamma(sb)];
}

function parseColor(raw: string): Rgb {
  const v = raw.trim().toLowerCase();
  if (v === '#fff' || v === '#ffffff') return [1, 1, 1];
  if (v === '#000' || v === '#000000') return [0, 0, 0];
  const hexMatch = v.match(/^#([0-9a-f]{6})$/);
  if (hexMatch && hexMatch[1]) {
    const h = hexMatch[1];
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255,
    ];
  }
  const m = v.match(/^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (!m) {
    throw new Error(`Unsupported CSS color format in contrast test: "${raw}"`);
  }
  return oklchToSrgb(Number(m[1]), Number(m[2]), Number(m[3]));
}

function relativeLuminance([r, g, b]: Rgb): number {
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(parseColor(fg));
  const l2 = relativeLuminance(parseColor(bg));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseThemeBlock(blockBody: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of blockBody.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    const name = match[1];
    const value = match[2];
    if (name && value) {
      tokens[name] = value.trim();
    }
  }
  return tokens;
}

function getToken(tokens: Record<string, string>, key: string): string {
  const val = tokens[key];
  if (!val) {
    throw new Error(`Missing CSS token ${key}`);
  }
  return val;
}

describe('Semantic theme & CSS module WCAG AA color-contrast regression', () => {
  const stylesCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css'), 'utf8');
  const uiModuleCss = fs.readFileSync(path.resolve(process.cwd(), 'src/components/demo/ui.module.css'), 'utf8');
  const pagesModuleCss = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/pages.module.css'), 'utf8');

  const rootMatch = stylesCss.match(/:root\s*\{([^}]+)\}/);
  const darkMatch = stylesCss.match(/\[data-theme=dark\]\s*\{([^}]+)\}/);
  const rootBody = rootMatch?.[1];
  const darkBody = darkMatch?.[1];
  if (!rootBody || !darkBody) {
    throw new Error('Could not parse :root or [data-theme=dark] token blocks from src/styles.css');
  }

  const lightTokens = parseThemeBlock(rootBody);
  const darkTokens = { ...lightTokens, ...parseThemeBlock(darkBody) };

  const semanticFgs = ['--foreground', '--muted', '--primary', '--danger', '--warning', '--success', '--info'];
  const semanticBgs = ['--background', '--surface', '--subtle', '--accent', '--danger-bg', '--warning-bg', '--success-bg', '--info-bg'];

  it.each([
    ['light', lightTokens],
    ['dark', darkTokens],
  ] as const)('%s theme meets WCAG AA (>= 4.5:1) for every semantic foreground on every surface', (theme, tokens) => {
    for (const fg of semanticFgs) {
      for (const bg of semanticBgs) {
        const fgVal = getToken(tokens, fg);
        const bgVal = getToken(tokens, bg);
        const ratio = contrastRatio(fgVal, bgVal);
        expect(ratio, `${theme}: ${fg} (${fgVal}) on ${bg} (${bgVal})`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('meets WCAG AA (>= 4.5:1) for CSS module semantic component pairs in light and dark', () => {
    expect(uiModuleCss).toMatch(/\.danger\{[^}]*color:var\(--danger\);background:var\(--danger-bg\)/);
    expect(pagesModuleCss).toMatch(/\.error\{[^}]*background:var\(--danger-bg\);color:var\(--danger\)/);
    expect(pagesModuleCss).toMatch(/\.success\{[^}]*background:var\(--success-bg\);color:var\(--success\)/);

    const modulePairs: Array<[string, string, string]> = [
      ['.danger/.rejected/.expired/.error', '--danger', '--danger-bg'],
      ['.completed/.success', '--success', '--success-bg'],
      ['.awaitingsignatures', '--warning', '--warning-bg'],
      ['.sent', '--info', '--info-bg'],
      ['.draft/.cancelled', '--muted', '--subtle'],
      ['.pendingreview/.partiallysigned/.notice', '--primary', '--accent'],
    ];

    for (const [label, fgTok, bgTok] of modulePairs) {
      expect(contrastRatio(getToken(lightTokens, fgTok), getToken(lightTokens, bgTok)), `light ${label}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(getToken(darkTokens, fgTok), getToken(darkTokens, bgTok)), `dark ${label}`).toBeGreaterThanOrEqual(4.5);
    }

    expect(
      contrastRatio(getToken(lightTokens, '--primary-foreground'), getToken(lightTokens, '--primary')),
      'light .primary',
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(getToken(darkTokens, '--primary-foreground'), getToken(darkTokens, '--primary')),
      'dark --primary-foreground on --primary',
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(getToken(lightTokens, '--diff-added-fg'), getToken(lightTokens, '--diff-added-bg')),
      'light diff-added',
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(getToken(darkTokens, '--diff-added-fg'), getToken(darkTokens, '--diff-added-bg')),
      'dark diff-added',
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(getToken(lightTokens, '--diff-removed-fg'), getToken(lightTokens, '--diff-removed-bg')),
      'light diff-removed',
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(getToken(darkTokens, '--diff-removed-fg'), getToken(darkTokens, '--diff-removed-bg')),
      'dark diff-removed',
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(getToken(lightTokens, '--toast-fg'), getToken(lightTokens, '--toast-bg')),
      'light toast',
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(getToken(darkTokens, '--toast-fg'), getToken(darkTokens, '--toast-bg')),
      'dark toast',
    ).toBeGreaterThanOrEqual(4.5);
    const darkPrimaryOverride = uiModuleCss.match(/:global\(\[data-theme=dark\]\)\s*\.primary\{background:([^;]+);[^}]*color:([^}]+)\}/);
    const darkBg = darkPrimaryOverride?.[1];
    const darkFg = darkPrimaryOverride?.[2];
    expect(darkBg && darkFg).toBeTruthy();
    if (darkBg && darkFg) {
      expect(contrastRatio(darkFg, darkBg), 'dark .primary').toBeGreaterThanOrEqual(4.5);
    }
  });

  it('activates Tailwind CSS v4 and references bundled @fontsource font families', () => {
    expect(stylesCss).toMatch(/@import\s+['"]tailwindcss['"]/);
    expect(stylesCss).toMatch(/@import\s+['"]tw-animate-css['"]/);
    expect(stylesCss).toContain('--font-ui:');
    expect(getToken(lightTokens, '--font-ui')).toContain("'Inter Variable'");
    expect(getToken(lightTokens, '--font-document')).toContain("'Source Serif 4'");
    expect(getToken(lightTokens, '--font-mono')).toContain("'JetBrains Mono'");
  });

  it('does not transition button color or background across theme switches (prevents mid-transition contrast drop)', () => {
    const btnMatch = uiModuleCss.match(/\.button\{([^}]+)\}/);
    const btnRules = btnMatch?.[1];
    expect(btnRules).toBeDefined();
    const transitionMatch = btnRules?.match(/transition:([^;]+)/);
    const transitionVal = transitionMatch?.[1];
    expect(transitionVal).toBeDefined();
    const props = (transitionVal ?? '')
      .split(',')
      .map((s) => (s.trim().split(/\s+/)[0] ?? '').toLowerCase());
    expect(props).not.toContain('background');
    expect(props).not.toContain('background-color');
    expect(props).not.toContain('color');
    expect(props).not.toContain('all');
  });
});
