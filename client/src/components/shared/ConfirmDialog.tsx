import { useState, useEffect } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive';
  loading?: boolean;
  /** When set, user must type this exact phrase before confirming. */
  confirmText?: string;
  confirmTextLabel?: string;
  onConfirm: () => void | Promise<void>;
}

/**
 * Accessible confirmation dialog backed by Radix AlertDialog.
 * Traps focus, handles Escape dismissal, restores focus to trigger,
 * and replaces blocking native window.confirm() calls.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  loading = false,
  confirmText,
  confirmTextLabel,
  onConfirm,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (!open) setTyped('');
  }, [open]);

  const confirmDisabled =
    loading || (Boolean(confirmText) && typed.trim() !== confirmText);

  const handleConfirm = async () => {
    if (confirmDisabled) return;
    await onConfirm();
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <AlertDialogContent className="bg-popover text-popover-foreground border-border shadow-[var(--shadow-lg)]">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-[17px] font-semibold text-foreground">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-[13px] leading-relaxed text-muted-foreground">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {confirmText && (
          <div className="space-y-1.5 pt-1">
            <Label htmlFor="confirm-dialog-input" className="text-xs font-medium text-foreground">
              {confirmTextLabel || `Type "${confirmText}" to confirm`}
            </Label>
            <Input
              id="confirm-dialog-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={confirmText}
              autoComplete="off"
              className="bg-surface border-border"
            />
          </div>
        )}

        <AlertDialogFooter className="gap-2 pt-2">
          <AlertDialogCancel disabled={loading} className="mt-0">
            {cancelLabel}
          </AlertDialogCancel>
          <Button
            variant={variant === 'destructive' ? 'destructive' : 'default'}
            loading={loading}
            disabled={confirmDisabled}
            onClick={handleConfirm}
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
