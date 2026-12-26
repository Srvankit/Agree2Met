import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SigningProgressProps {
  currentStep: number;
  role?: string;
}

export function SigningProgress({ currentStep, role }: SigningProgressProps) {
  const isReviewer = String(role || '').toUpperCase() === 'REVIEWER';
  const steps = isReviewer
    ? ['Consent', 'Review', 'Decision', 'Complete']
    : ['Consent', 'Review', 'Sign', 'Complete'];

  const visualStep = isReviewer && currentStep === 3 ? 3 : currentStep;

  return (
    <nav aria-label="Signing progress" className="mb-6">
      <ol className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-3 shadow-[var(--shadow-xs)] sm:px-5">
        {steps.map((label, idx) => {
          const isComplete = idx < visualStep;
          const isActive = idx === visualStep;
          return (
            <li
              key={label}
              aria-current={isActive ? 'step' : undefined}
              className={cn(
                'flex flex-1 items-center gap-2',
                idx < steps.length - 1 && 'after:hidden sm:after:block sm:after:h-px sm:after:flex-1 sm:after:bg-border',
                isComplete && 'sm:after:bg-[var(--primary)]',
              )}
            >
              <span
                className={cn(
                  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold tabular-nums transition-colors',
                  isComplete &&
                    'border-[var(--primary-solid)] bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]',
                  isActive &&
                    'border-[var(--primary)] bg-[var(--accent)] text-[var(--primary)] ring-2 ring-[var(--accent)]',
                  !isComplete && !isActive && 'border-border bg-subtle text-muted-foreground',
                )}
              >
                {isComplete ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : idx + 1}
              </span>
              <span
                className={cn(
                  'text-xs font-medium whitespace-nowrap',
                  isActive ? 'text-foreground' : isComplete ? 'text-foreground/80' : 'text-muted-foreground',
                  !isActive && 'hidden sm:inline',
                )}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
