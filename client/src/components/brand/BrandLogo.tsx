import { cn } from '@/lib/utils';

export type BrandLogoVariant = 'horizontal' | 'stacked' | 'icon';
export type BrandLogoSize = 'sm' | 'md' | 'lg' | 'xl';
export type BrandLogoTheme = 'auto' | 'light' | 'dark' | 'mono-black' | 'mono-white';

export interface BrandLogoProps {
  /** Lockup style rendered from canonical outlined SVG artwork in /brand/. */
  variant?: BrandLogoVariant;
  /** Semantic display size respecting minimum legibility widths from DESIGN.md. */
  size?: BrandLogoSize;
  /**
   * 'auto' (default) renders both light and dark canonical SVGs and switches
   * purely via CSS ([data-theme="dark"] & prefers-color-scheme) so SSR and
   * hydration never flash the wrong variant. Pass an explicit value only when
   * placing the logo on a permanently fixed background surface.
   */
  theme?: BrandLogoTheme;
  /** Marks the logo image as purely decorative (empty alt, aria-hidden). */
  decorative?: boolean;
  /** Accessible alternative text when decorative is false. */
  alt?: string | undefined;
  className?: string | undefined;
}

const INTRINSIC_DIMENSIONS: Record<BrandLogoVariant, { width: number; height: number }> = {
  horizontal: { width: 720, height: 164 },
  stacked: { width: 440, height: 352 },
  icon: { width: 384, height: 384 },
};

const SIZE_CLASSES: Record<BrandLogoVariant, Record<BrandLogoSize, string>> = {
  horizontal: {
    sm: 'w-[136px] h-auto',
    md: 'w-[156px] h-auto',
    lg: 'w-[178px] h-auto',
    xl: 'w-[216px] h-auto',
  },
  stacked: {
    sm: 'w-[112px] h-auto',
    md: 'w-[144px] h-auto',
    lg: 'w-[184px] h-auto',
    xl: 'w-[232px] h-auto',
  },
  icon: {
    sm: 'w-7 h-7',
    md: 'w-8 h-8',
    lg: 'w-10 h-10',
    xl: 'w-12 h-12',
  },
};

function getLogoSrc(variant: BrandLogoVariant, tone: Exclude<BrandLogoTheme, 'auto'>): string {
  // Stacked SVGs ship color light/dark variants; horizontal and icon also ship mono variants.
  const effectiveTone =
    variant === 'stacked' && (tone === 'mono-black' || tone === 'mono-white')
      ? tone === 'mono-white'
        ? 'dark'
        : 'light'
      : tone;
  return `/brand/agree2met-${variant}-${effectiveTone}.svg`;
}

/**
 * Canonical Agree2Met brand logo component.
 * Renders supplied outlined SVG artwork from client/public/brand/ with exact
 * intrinsic dimensions (zero CLS) and CSS-driven light/dark theme selection
 * (zero SSR hydration flash). Never approximates the wordmark with HTML text.
 */
export function BrandLogo({
  variant = 'horizontal',
  size = 'md',
  theme = 'auto',
  decorative = false,
  alt = 'Agree2Met',
  className,
}: BrandLogoProps) {
  const dims = INTRINSIC_DIMENSIONS[variant];
  const sizeClass = SIZE_CLASSES[variant][size];
  const imgAlt = decorative ? '' : alt;

  if (theme !== 'auto') {
    return (
      <img
        src={getLogoSrc(variant, theme)}
        width={dims.width}
        height={dims.height}
        alt={imgAlt}
        aria-hidden={decorative || undefined}
        decoding="async"
        draggable={false}
        className={cn('inline-block shrink-0 select-none object-contain', sizeClass, className)}
      />
    );
  }

  return (
    <span
      className={cn('inline-flex shrink-0 items-center select-none', className)}
      aria-hidden={decorative || undefined}
    >
      <img
        src={getLogoSrc(variant, 'light')}
        width={dims.width}
        height={dims.height}
        alt={imgAlt}
        decoding="async"
        draggable={false}
        className={cn('a2m-logo-light shrink-0 object-contain', sizeClass)}
      />
      <img
        src={getLogoSrc(variant, 'dark')}
        width={dims.width}
        height={dims.height}
        alt={imgAlt}
        decoding="async"
        draggable={false}
        className={cn('a2m-logo-dark shrink-0 object-contain', sizeClass)}
      />
    </span>
  );
}
