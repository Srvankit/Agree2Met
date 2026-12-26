import { forwardRef, type InputHTMLAttributes } from 'react';
import { Search, X, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  loading?: boolean;
  onClear?: () => void;
  shortcut?: string;
  containerClassName?: string;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  ({ className, containerClassName, loading = false, onClear, shortcut, value, ...props }, ref) => {
    const hasValue = Boolean(value && String(value).length > 0);

    return (
      <div className={cn('relative flex items-center min-w-0', containerClassName)}>
        {loading ? (
          <Loader2
            className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground animate-spin"
            aria-hidden="true"
          />
        ) : (
          <Search
            className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
        )}
        <input
          ref={ref}
          type="search"
          value={value}
          className={cn(
            'h-9 w-full min-w-0 rounded-md border border-border bg-surface pl-9 pr-8 text-[13px] text-foreground placeholder:text-muted-foreground shadow-[var(--shadow-xs)] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-transparent disabled:cursor-not-allowed disabled:opacity-50 [&::-webkit-search-cancel-button]:hidden',
            shortcut && !hasValue && 'pr-14',
            className,
          )}
          {...props}
        />
        {hasValue && onClear ? (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear search"
            className="absolute right-2 inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-subtle hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : shortcut ? (
          <kbd
            aria-hidden="true"
            className="pointer-events-none absolute right-2 hidden sm:inline-flex items-center rounded border border-border bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground"
          >
            {shortcut}
          </kbd>
        ) : null}
      </div>
    );
  },
);
SearchInput.displayName = 'SearchInput';
