import { cn } from '@/lib/utils';

export interface StatusTabOption {
  id: string;
  label: string;
  count?: number | null | undefined;
}

export interface StatusTabsProps {
  items: StatusTabOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
}

export function StatusTabs({
  items,
  value,
  onChange,
  ariaLabel = 'Agreement lifecycle filter',
}: StatusTabsProps) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-border pb-0"
    >
      {items.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
              active
                ? 'border-[var(--primary-solid)] text-foreground'
                : 'border-transparent text-muted-foreground hover:border-border-strong hover:text-foreground',
            )}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={cn(
                  'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-medium tabular-nums',
                  active
                    ? 'bg-[var(--accent)] text-[var(--primary)]'
                    : 'bg-subtle text-muted-foreground',
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
