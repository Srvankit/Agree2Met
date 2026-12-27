import fs from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Logo } from '@/components/brand/Logo';
import { pageHead } from '@/lib/page-head';

describe('Agree2Met Brand Identity Integration', () => {
  it('renders horizontal, stacked, and icon auto-theme SVGs with exact intrinsic dimensions', () => {
    const { container: h } = render(<BrandLogo variant="horizontal" size="md" alt="Agree2Met" />);
    const hLight = h.querySelector('img.a2m-logo-light') as HTMLImageElement;
    const hDark = h.querySelector('img.a2m-logo-dark') as HTMLImageElement;
    expect(hLight?.getAttribute('src')).toBe('/brand/agree2met-horizontal-light.svg');
    expect(hDark?.getAttribute('src')).toBe('/brand/agree2met-horizontal-dark.svg');
    expect(hLight?.getAttribute('width')).toBe('720');
    expect(hLight?.getAttribute('height')).toBe('164');

    const { container: st } = render(<BrandLogo variant="stacked" size="lg" />);
    expect(st.querySelector('img.a2m-logo-light')?.getAttribute('src')).toBe('/brand/agree2met-stacked-light.svg');
    expect(st.querySelector('img.a2m-logo-dark')?.getAttribute('src')).toBe('/brand/agree2met-stacked-dark.svg');
    expect(st.querySelector('img.a2m-logo-light')?.getAttribute('width')).toBe('440');
    expect(st.querySelector('img.a2m-logo-light')?.getAttribute('height')).toBe('352');

    const { container: ic } = render(<BrandLogo variant="icon" size="sm" />);
    expect(ic.querySelector('img.a2m-logo-light')?.getAttribute('src')).toBe('/brand/agree2met-icon-light.svg');
    expect(ic.querySelector('img.a2m-logo-dark')?.getAttribute('src')).toBe('/brand/agree2met-icon-dark.svg');
    expect(ic.querySelector('img.a2m-logo-light')?.getAttribute('width')).toBe('384');
    expect(ic.querySelector('img.a2m-logo-light')?.getAttribute('height')).toBe('384');
  });

  it('supports explicit light, dark, and monochrome logo variants as single images', () => {
    const { rerender } = render(<BrandLogo variant="horizontal" theme="dark" alt="Agree2Met" />);
    expect(screen.getByRole('img', { name: 'Agree2Met' }).getAttribute('src')).toBe(
      '/brand/agree2met-horizontal-dark.svg',
    );

    rerender(<BrandLogo variant="icon" theme="mono-black" alt="Agree2Met mark" />);
    expect(screen.getByRole('img', { name: 'Agree2Met mark' }).getAttribute('src')).toBe(
      '/brand/agree2met-icon-mono-black.svg',
    );

    rerender(<BrandLogo variant="horizontal" theme="mono-white" alt="Agree2Met white" />);
    expect(screen.getByRole('img', { name: 'Agree2Met white' }).getAttribute('src')).toBe(
      '/brand/agree2met-horizontal-mono-white.svg',
    );
  });

  it('sets empty alt and aria-hidden on decorative duplicate logos', () => {
    const { container } = render(<BrandLogo variant="horizontal" size="md" decorative />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute('aria-hidden')).toBe('true');
    for (const img of Array.from(container.querySelectorAll('img'))) {
      expect(img.getAttribute('alt')).toBe('');
    }
  });

  it('preserves backwards-compatible Logo wrapper mapping showWordmark to horizontal/icon', () => {
    const { container: iconOnly } = render(<Logo size="sm" decorative />);
    expect(iconOnly.querySelector('img.a2m-logo-light')?.getAttribute('src')).toBe('/brand/agree2met-icon-light.svg');

    const { container: withWordmark } = render(<Logo size="md" showWordmark decorative />);
    expect(withWordmark.querySelector('img.a2m-logo-light')?.getAttribute('src')).toBe(
      '/brand/agree2met-horizontal-light.svg',
    );
  });

  it('ships all required production brand SVGs, favicons, app icons, and OG card in client/public/', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const requiredFiles = [
      'brand/agree2met-horizontal-light.svg',
      'brand/agree2met-horizontal-dark.svg',
      'brand/agree2met-horizontal-mono-black.svg',
      'brand/agree2met-horizontal-mono-white.svg',
      'brand/agree2met-stacked-light.svg',
      'brand/agree2met-stacked-dark.svg',
      'brand/agree2met-icon-light.svg',
      'brand/agree2met-icon-dark.svg',
      'brand/agree2met-icon-mono-black.svg',
      'brand/agree2met-icon-mono-white.svg',
      'favicon.svg',
      'favicon.ico',
      'apple-touch-icon.png',
      'icon-192x192.png',
      'icon-512x512.png',
      'icon-maskable-512x512.png',
      'og-image.png',
    ];
    for (const rel of requiredFiles) {
      const full = path.join(publicDir, rel);
      expect(fs.existsSync(full), `Missing production brand asset: ${rel}`).toBe(true);
      expect(fs.statSync(full).size, `Empty brand asset: ${rel}`).toBeGreaterThan(0);
    }
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/components/demo/Logo.jsx'))).toBe(false);
  });

  it('formats page titles consistently and omits public OG image on noindex routes', () => {
    const pub = pageHead('Digital agreements', 'Agreements. Made clearer.');
    expect(pub.meta).toEqual(
      expect.arrayContaining([
        { title: 'Digital agreements | Agree2Met' },
        { property: 'og:image', content: '/og-image.png' },
        { name: 'twitter:image', content: '/og-image.png' },
      ]),
    );

    const exact = pageHead('Agree2Met', 'Agreements. Made clearer.');
    expect(exact.meta.find((m) => 'title' in m)?.['title']).toBe('Agree2Met');

    const priv = pageHead('Agreement', 'Private workspace agreement.', { noindex: true });
    expect(priv.meta).toEqual(
      expect.arrayContaining([
        { title: 'Agreement | Agree2Met' },
        { name: 'robots', content: 'noindex, nofollow' },
      ]),
    );
    expect(priv.meta.some((m) => m['property'] === 'og:image')).toBe(false);
  });

  it('declares favicon.svg, favicon.ico, apple-touch-icon, theme-color, and BrandLogo on root route without leaking OG tags onto noindex routes', () => {
    const rootSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/routes/__root.tsx'), 'utf8');
    const pageHeadSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/page-head.ts'), 'utf8');
    expect(rootSrc).toContain('/favicon.svg');
    expect(rootSrc).toContain('/favicon.ico');
    expect(rootSrc).toContain('/apple-touch-icon.png');
    expect(rootSrc).toContain("name: 'theme-color', content: '#F4F8FB'");
    expect(rootSrc).toContain("name: 'theme-color', content: '#091A32'");
    expect(rootSrc).not.toContain('/og-image.png');
    expect(pageHeadSrc).toContain('/og-image.png');
    expect(rootSrc).toContain('<BrandLogo');
  });
});
