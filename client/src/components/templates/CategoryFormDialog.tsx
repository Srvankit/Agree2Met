import { useState, useEffect, type FormEvent } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { CategoryItem } from '@/services/categoriesService';

export interface CategoryFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: CategoryItem | null;
  busy?: boolean;
  error?: string;
  onSubmit: (payload: { name: string; slug: string; description?: string }) => void;
}

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

/**
 * Create / edit dialog for organization-scoped agreement categories.
 * Validation mirrors server/src/validators/agreement.validator.ts.
 */
export function CategoryFormDialog({
  open,
  onOpenChange,
  editing,
  busy = false,
  error = '',
  onSubmit,
}: CategoryFormDialogProps) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setSlug(editing?.slug || '');
    setSlugTouched(Boolean(editing));
    setDescription(editing?.description || '');
    setLocalError('');
  }, [open, editing]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanSlug = (editing ? editing.slug : slug || toSlug(cleanName)).trim();

    if (cleanName.length < 2 || cleanName.length > 100) {
      setLocalError('Category name must be between 2 and 100 characters.');
      return;
    }
    if (!editing && !/^[a-z0-9-]+$/.test(cleanSlug)) {
      setLocalError('Slug must use lower-case letters, numbers, and hyphens only.');
      return;
    }
    if (description.length > 500) {
      setLocalError('Description cannot exceed 500 characters.');
      return;
    }

    setLocalError('');
    const trimmedDesc = description.trim();
    onSubmit(
      trimmedDesc
        ? { name: cleanName, slug: cleanSlug, description: trimmedDesc }
        : { name: cleanName, slug: cleanSlug },
    );
  };

  const displayError = localError || error;

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="bg-surface border-border sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit category' : 'New organization category'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Update this organization category name or description.'
              : 'Create a reusable category for your organization, then attach starter clauses.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {displayError && (
            <div
              role="alert"
              className="rounded-lg border border-[color-mix(in_oklch,var(--danger),transparent_75%)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {displayError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="cat-name-input">Category name</Label>
            <Input
              id="cat-name-input"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => {
                const next = e.target.value;
                setName(next);
                if (!editing && !slugTouched) setSlug(toSlug(next));
              }}
              placeholder="e.g. Vendor Retainer"
              className="bg-surface"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cat-slug-input">Identifier slug</Label>
            <Input
              id="cat-slug-input"
              required
              disabled={Boolean(editing)}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value.toLowerCase());
              }}
              placeholder="vendor-retainer"
              className="bg-surface font-mono text-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              {editing
                ? 'Category slug cannot be changed after creation.'
                : 'Lower-case letters, numbers, and hyphens only.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cat-desc-input">Description (optional)</Label>
            <Textarea
              id="cat-desc-input"
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="When should teammates choose this category?"
              className="bg-surface"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Create category'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
