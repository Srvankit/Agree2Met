import { Fragment } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  className?: string;
}

export function Breadcrumbs({ items, className }: BreadcrumbsProps) {
  if (!items.length) return null;

  return (
    <nav aria-label="Breadcrumb" className={cn('min-w-0 flex items-center', className)}>
      <ol className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground list-none m-0 p-0">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <Fragment key={`${item.label}-${idx}`}>
              {idx > 0 && (
                <li aria-hidden="true" className="hidden sm:flex items-center text-muted-foreground/60 shrink-0">
                  <ChevronRight className="h-3.5 w-3.5" />
                </li>
              )}
              <li
                className={cn(
                  'min-w-0',
                  !isLast && 'hidden sm:inline-flex items-center shrink-0',
                  isLast && 'inline-flex items-center',
                )}
              >
                {isLast ? (
                  <span
                    aria-current="page"
                    className="truncate font-medium text-foreground max-w-[160px] sm:max-w-[260px]"
                  >
                    {item.label}
                  </span>
                ) : item.to ? (
                  <Link
                    to={item.to}
                    className="hover:text-foreground transition-colors whitespace-nowrap"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <span className="whitespace-nowrap">{item.label}</span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
