import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface ActiveFilterChip {
  key: string;
  label: string;
  value: string;
  onRemove: () => void;
}

export interface ActiveFilterChipsProps {
  chips: ActiveFilterChip[];
  onClearAll: () => void;
}

export function ActiveFilterChips({ chips, onClearAll }: ActiveFilterChipsProps) {
  if (!chips.length) return null;

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={chip.onRemove}
          aria-label={`Remove filter ${chip.label}: ${chip.value}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklch,var(--primary),transparent_78%)] bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--primary)] transition-colors hover:bg-[color-mix(in_oklch,var(--primary),transparent_85%)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          <span className="text-muted-foreground font-normal">{chip.label}:</span>
          <span>{chip.value}</span>
          <X className="h-3 w-3 opacity-80" aria-hidden="true" />
        </button>
      ))}
      <Button
        variant="ghost"
        size="sm"
        onClick={onClearAll}
        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
      >
        Clear all
      </Button>
    </div>
  );
}
