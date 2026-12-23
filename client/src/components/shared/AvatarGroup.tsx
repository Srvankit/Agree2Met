import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

// eslint-disable-next-line react-refresh/only-export-components
export function getInitials(name?: string | null): string {
  const parts = String(name || 'U')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] || ''}${parts[parts.length - 1]![0] || ''}`.toUpperCase();
}

export interface AvatarItem {
  id?: string;
  name: string;
  email?: string;
  src?: string | null;
}

export interface UserAvatarProps {
  name?: string | null | undefined;
  src?: string | null | undefined;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeClasses = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-8 w-8 text-[11px]',
  lg: 'h-10 w-10 text-xs',
} as const;

export function UserAvatar({ name, src, size = 'md', className }: UserAvatarProps) {
  return (
    <Avatar className={cn(sizeClasses[size], 'shrink-0 ring-1 ring-border', className)}>
      {src ? <AvatarImage src={src} alt={name || 'User avatar'} referrerPolicy="no-referrer" /> : null}
      <AvatarFallback className="bg-[var(--accent)] text-[var(--primary)] font-semibold">
        {getInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}

export interface AvatarGroupProps {
  items: AvatarItem[];
  max?: number;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export function AvatarGroup({ items, max = 3, size = 'sm', className }: AvatarGroupProps) {
  if (!items.length) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  const visible = items.slice(0, max);
  const overflow = items.length - visible.length;

  return (
    <div className={cn('inline-flex items-center -space-x-1.5', className)}>
      {visible.map((item, idx) => (
        <Tooltip key={item.id || item.email || `${item.name}-${idx}`}>
          <TooltipTrigger asChild>
            <span className="inline-flex rounded-full ring-2 ring-[var(--surface)]">
              <UserAvatar name={item.name} src={item.src} size={size} className="ring-border" />
            </span>
          </TooltipTrigger>
          <TooltipContent side="top">
            <p className="font-medium">{item.name}</p>
            {item.email && <p className="opacity-80">{item.email}</p>}
          </TooltipContent>
        </Tooltip>
      ))}
      {overflow > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={cn(
                'inline-flex items-center justify-center rounded-full bg-subtle text-muted-foreground font-semibold ring-2 ring-[var(--surface)] border border-border tabular-nums',
                sizeClasses[size],
              )}
            >
              +{overflow}
            </span>
          </TooltipTrigger>
          <TooltipContent side="top">
            <p>
              {items
                .slice(max)
                .map((i) => i.name)
                .join(', ')}
            </p>
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
