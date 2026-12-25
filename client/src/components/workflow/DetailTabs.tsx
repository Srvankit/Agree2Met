import { useRef, type KeyboardEvent } from 'react';
import {
  LayoutDashboard,
  FileText,
  FileCheck2,
  Users,
  History,
  GitCompare,
  Paperclip,
  Bell,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const TAB_ICONS: Record<string, typeof FileText> = {
  Overview: LayoutDashboard,
  Document: FileText,
  Documents: FileCheck2,
  Parties: Users,
  'Activity & Audit': History,
  Versions: GitCompare,
  Files: Paperclip,
  Reminders: Bell,
};

export interface DetailTabsProps {
  items: string[];
  value: string;
  onChange: (value: string) => void;
}

export function DetailTabs({ items, value, onChange }: DetailTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (items.length === 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % items.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = items.length - 1;
    const nextItem = items[nextIdx];
    if (nextItem === undefined) return;
    e.preventDefault();
    onChange(nextItem);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Agreement workspace sections"
      className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-border"
    >
      {items.map((label, idx) => {
        const active = value === label;
        const Icon = TAB_ICONS[label] || FileText;
        return (
          <button
            key={label}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(label)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
              active
                ? 'border-[var(--primary-solid)] text-foreground'
                : 'border-transparent text-muted-foreground hover:border-border-strong hover:text-foreground',
            )}
          >
            <Icon className={cn('h-3.5 w-3.5', active && 'text-[var(--primary)]')} aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
