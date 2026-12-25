import { cn } from '@/lib/utils';

export interface SectionHeadingProps {
  id?: string;
  eyebrow?: string;
  title: string;
  description?: string;
  align?: 'left' | 'center';
  className?: string;
}

export function SectionHeading({
  id,
  eyebrow,
  title,
  description,
  align = 'left',
  className,
}: SectionHeadingProps) {
  const centered = align === 'center';
  return (
    <div
      className={cn(
        'space-y-3',
        centered ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl',
        className,
      )}
    >
      {eyebrow && (
        <p className="font-mono text-[11px] font-normal uppercase tracking-[0.1em] text-[var(--primary)]">
          {eyebrow}
        </p>
      )}
      <h2
        id={id}
        className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.03em] leading-[1.14] text-foreground text-balance"
      >
        {title}
      </h2>
      {description && (
        <p className="text-[15px] sm:text-base leading-[1.65] text-muted-foreground text-pretty">
          {description}
        </p>
      )}
    </div>
  );
}
