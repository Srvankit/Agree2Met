import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface WizardStepperProps {
  steps: string[];
  currentStep: number;
  onSelectStep?: (index: number) => void;
  maxReachedStep?: number;
}

export function WizardStepper({
  steps,
  currentStep,
  onSelectStep,
  maxReachedStep = currentStep,
}: WizardStepperProps) {
  return (
    <nav aria-label="Agreement creation progress" className="w-full">
      {/* Compact Mobile Progress Bar */}
      <div className="space-y-2 sm:hidden">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-foreground">
            {currentStep + 1}. {steps[currentStep]}
          </span>
          <span className="font-mono text-muted-foreground tabular-nums">
            Step {currentStep + 1} of {steps.length}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
          <div
            className="h-full rounded-full bg-[var(--primary-solid)] transition-[width] duration-200"
            style={{ width: `${Math.round(((currentStep + 1) / Math.max(1, steps.length)) * 100)}%` }}
          />
        </div>
      </div>

      {/* Desktop / Tablet Stepper */}
      <ol className="m-0 hidden list-none items-center gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1.5 shadow-[var(--shadow-xs)] sm:flex">
        {steps.map((label, idx) => {
          const isCurrent = idx === currentStep;
          const isDone = idx < currentStep;
          const canJump = Boolean(onSelectStep && idx <= maxReachedStep && idx !== currentStep);

          return (
            <li key={label} className="min-w-0 flex-1">
              <button
                type="button"
                disabled={!canJump && !isCurrent}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => canJump && onSelectStep?.(idx)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isCurrent
                    ? 'bg-[var(--accent)] text-[var(--primary)] shadow-[var(--shadow-xs)]'
                    : isDone
                      ? 'text-foreground hover:bg-subtle cursor-pointer'
                      : 'text-muted-foreground cursor-default',
                )}
              >
                <span
                  className={cn(
                    'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold tabular-nums',
                    isCurrent
                      ? 'bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]'
                      : isDone
                        ? 'bg-[var(--success-bg)] text-[var(--success)]'
                        : 'border border-border bg-subtle text-muted-foreground',
                  )}
                  aria-hidden="true"
                >
                  {isDone ? <Check className="h-3 w-3" /> : idx + 1}
                </span>
                <span className="truncate">{label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
