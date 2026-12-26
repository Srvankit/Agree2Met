import { cn } from '@/lib/utils';

export interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}

const iconSizes = {
  sm: 'h-7 w-7 rounded-md',
  md: 'h-8 w-8 rounded-lg',
  lg: 'h-9 w-9 rounded-lg',
} as const;

const svgSizes = {
  sm: 16,
  md: 18,
  lg: 20,
} as const;

/**
 * Agree2Met geometric brand mark: two aligned agreement sheets forming a
 * subtle cryptographic seal/check corner.
 */
export function Logo({ className, size = 'md', showWordmark = false }: LogoProps) {
  const mark = (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)] shadow-[var(--shadow-xs)] ring-1 ring-inset ring-white/15',
        iconSizes[size],
        !showWordmark && className,
      )}
      aria-hidden="true"
    >
      <svg
        width={svgSizes[size]}
        height={svgSizes[size]}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M7 4.5C7 3.67157 7.67157 3 8.5 3H14.5L19 7.5V16.5C19 17.3284 18.3284 18 17.5 18H8.5C7.67157 18 7 17.3284 7 16.5V4.5Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M14 3V7.5C14 7.77614 14.2239 8 14.5 8H19"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M10.5 12.25L12.15 13.9L15.75 10.3"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M5 7.5V19C5 20.1046 5.89543 21 7 21H15.5"
          stroke="currentColor"
          strokeOpacity="0.6"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );

  if (!showWordmark) return mark;

  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      {mark}
      <span className="text-[17px] font-semibold tracking-[-0.025em] text-[var(--foreground)] leading-none">
        Agree<span className="text-[var(--primary)]">2</span>Met
      </span>
    </span>
  );
}
