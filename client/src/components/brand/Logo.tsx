import { BrandLogo, type BrandLogoSize, type BrandLogoTheme } from './BrandLogo';

export { BrandLogo, type BrandLogoProps, type BrandLogoSize, type BrandLogoTheme, type BrandLogoVariant } from './BrandLogo';

export interface LogoProps {
  className?: string | undefined;
  size?: Extract<BrandLogoSize, 'sm' | 'md' | 'lg'>;
  showWordmark?: boolean;
  theme?: BrandLogoTheme;
  decorative?: boolean;
  alt?: string | undefined;
}

/**
 * Backwards-compatible wrapper around BrandLogo preserving the legacy `showWordmark` prop.
 */
export function Logo({
  className,
  size = 'md',
  showWordmark = false,
  theme = 'auto',
  decorative = false,
  alt = 'Agree2Met',
}: LogoProps) {
  return (
    <BrandLogo
      variant={showWordmark ? 'horizontal' : 'icon'}
      size={size}
      theme={theme}
      decorative={decorative}
      alt={alt}
      className={className}
    />
  );
}
