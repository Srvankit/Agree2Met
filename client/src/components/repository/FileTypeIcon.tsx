import { FileText, FileImage, FileSpreadsheet, FileCode2, File } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FileTypeIconProps {
  mimeType?: string | null;
  filename?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function FileTypeIcon({ mimeType, filename, size = 'md', className }: FileTypeIconProps) {
  const mime = String(mimeType || '').toLowerCase();
  const ext = String(filename || '').split('.').pop()?.toLowerCase() || '';

  const sizeWrap =
    size === 'sm' ? 'h-7 w-7 rounded-md' : size === 'lg' ? 'h-10 w-10 rounded-lg' : 'h-8 w-8 rounded-md';
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';

  if (mime === 'application/pdf' || ext === 'pdf') {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center border border-[color-mix(in_oklch,var(--danger),transparent_78%)] bg-[var(--danger-bg)] text-[var(--danger)]',
          sizeWrap,
          className,
        )}
        aria-hidden="true"
      >
        <FileText className={iconSize} />
      </span>
    );
  }

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center border border-[color-mix(in_oklch,var(--info),transparent_78%)] bg-[var(--info-bg)] text-[var(--info)]',
          sizeWrap,
          className,
        )}
        aria-hidden="true"
      >
        <FileImage className={iconSize} />
      </span>
    );
  }

  if (mime.includes('spreadsheet') || mime.includes('excel') || ['xlsx', 'xls', 'csv'].includes(ext)) {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center border border-[color-mix(in_oklch,var(--success),transparent_78%)] bg-[var(--success-bg)] text-[var(--success)]',
          sizeWrap,
          className,
        )}
        aria-hidden="true"
      >
        <FileSpreadsheet className={iconSize} />
      </span>
    );
  }

  if (mime.includes('text/') || ['txt', 'md', 'json'].includes(ext)) {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center border border-[color-mix(in_oklch,var(--primary),transparent_80%)] bg-[var(--accent)] text-[var(--primary)]',
          sizeWrap,
          className,
        )}
        aria-hidden="true"
      >
        <FileCode2 className={iconSize} />
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center border border-border bg-subtle text-muted-foreground',
        sizeWrap,
        className,
      )}
      aria-hidden="true"
    >
      <File className={iconSize} />
    </span>
  );
}
