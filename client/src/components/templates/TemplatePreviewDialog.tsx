import { useState, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Lock, Plus } from 'lucide-react';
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
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/shared';
import {
  categoriesService,
  type CategoryItem,
} from '@/services/categoriesService';
import { queryKeys } from '@/lib/queryKeys';

export interface TemplatePreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: CategoryItem | null;
  userId?: string | null;
  orgId?: string | null;
  canManage: boolean;
  canWrite: boolean;
  isReal: boolean;
  onUseCategory: (category: CategoryItem) => void;
  onNotify?: (msg: string) => void;
}

/**
 * Displays starter clauses loaded strictly from GET /api/v1/categories/:id/template-clauses
 * (or mock demo data when isReal === false).
 * Allows admins/owners to append new starter clauses to organization-owned categories only.
 */
export function TemplatePreviewDialog({
  open,
  onOpenChange,
  category,
  userId,
  orgId,
  canManage,
  canWrite,
  isReal,
  onUseCategory,
  onNotify,
}: TemplatePreviewDialogProps) {
  const queryClient = useQueryClient();
  const [addingClause, setAddingClause] = useState(false);
  const [sectionNumber, setSectionNumber] = useState('');
  const [clauseTitle, setClauseTitle] = useState('');
  const [clauseContent, setClauseContent] = useState('');
  const [isMandatory, setIsMandatory] = useState(true);
  const [formError, setFormError] = useState('');

  const categoryId = category?.id ?? '';

  const clausesQuery = useQuery({
    queryKey: queryKeys.templates.clauses(userId, orgId, categoryId),
    queryFn: () => categoriesService.getTemplateClauses(categoryId, orgId || undefined),
    enabled: open && Boolean(categoryId),
    retry: false,
  });

  const addClauseMutation = useMutation({
    mutationFn: () =>
      categoriesService.createTemplateClause(
        categoryId,
        {
          sectionNumber: sectionNumber.trim() || `${(clausesQuery.data?.length ?? 0) + 1}.0`,
          title: clauseTitle.trim(),
          content: clauseContent.trim(),
          isMandatory,
          displayOrder: (clausesQuery.data?.length ?? 0) + 1,
        },
        orgId || undefined,
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.templates.clauses(userId, orgId, categoryId),
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.templates.categories(userId, orgId),
      });
      setSectionNumber('');
      setClauseTitle('');
      setClauseContent('');
      setIsMandatory(true);
      setFormError('');
      setAddingClause(false);
      onNotify?.('Starter clause added to category.');
    },
    onError: (err: any) => {
      setFormError(err?.message || 'Failed to add starter clause.');
    },
  });

  const canAddClauses = Boolean(isReal && canManage && category && !category.isSystemDefault);

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!clauseTitle.trim() || !clauseContent.trim()) {
      setFormError('Clause title and content are required.');
      return;
    }
    setFormError('');
    addClauseMutation.mutate();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setAddingClause(false);
          setFormError('');
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[88dvh] flex-col bg-surface border-border sm:max-w-[680px]">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <DialogTitle>{category?.name || 'Category preview'}</DialogTitle>
            {category && (
              <span
                className={
                  category.isSystemDefault
                    ? 'inline-flex items-center gap-1 rounded-md border border-border bg-subtle px-2 py-0.5 text-[11px] font-medium text-muted-foreground'
                    : 'rounded-md border border-[color-mix(in_oklch,var(--primary),transparent_78%)] bg-[var(--accent)] px-2 py-0.5 text-[11px] font-medium text-[var(--primary)]'
                }
              >
                {category.isSystemDefault && <Lock className="h-3 w-3" aria-hidden="true" />}
                {category.isSystemDefault ? 'System default (read-only)' : 'Organization category'}
              </span>
            )}
          </div>
          <DialogDescription>
            {category?.description?.trim() ||
              'Starter clauses prefill Step 3 (Terms & conditions) when creating a new agreement.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto py-1">
          {clausesQuery.isLoading && (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </div>
          )}

          {clausesQuery.isError && (
            <ErrorState
              compact
              title="Unable to load starter clauses"
              message={
                (clausesQuery.error as any)?.message ||
                'Failed to retrieve starter clauses for this category.'
              }
              onRetry={() => clausesQuery.refetch()}
            />
          )}

          {!clausesQuery.isLoading &&
            !clausesQuery.isError &&
            (clausesQuery.data?.length ?? 0) === 0 && (
              <EmptyState
                compact
                title="No starter clauses yet"
                description={
                  canAddClauses
                    ? 'Add reusable starter clauses below so teammates can start agreements faster.'
                    : 'This category does not have any configured starter clauses yet.'
                }
              />
            )}

          {!clausesQuery.isLoading &&
            !clausesQuery.isError &&
            (clausesQuery.data?.length ?? 0) > 0 && (
              <ol className="space-y-3">
                {clausesQuery.data!.map((clause) => (
                  <li
                    key={clause.id}
                    className="rounded-lg border border-border bg-subtle/40 p-4 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[13px] font-semibold text-foreground">
                        <span className="mr-1.5 font-mono text-[11px] font-medium text-muted-foreground">
                          {clause.sectionNumber}
                        </span>
                        {clause.title}
                      </h3>
                      <span
                        className={
                          clause.isMandatory
                            ? 'rounded border border-[color-mix(in_oklch,var(--primary),transparent_78%)] bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--primary)]'
                            : 'rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground'
                        }
                      >
                        {clause.isMandatory ? 'Mandatory' : 'Optional'}
                      </span>
                    </div>
                    <p className="text-[13px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
                      {clause.content}
                    </p>
                  </li>
                ))}
              </ol>
            )}

          {canAddClauses && !addingClause && (
            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Existing clauses are append-only until clause editing/deletion endpoints are added.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAddingClause(true)}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add starter clause
                </Button>
              </div>
            </div>
          )}

          {canAddClauses && addingClause && (
            <form
              onSubmit={handleAddSubmit}
              className="space-y-3 rounded-lg border border-border bg-subtle/40 p-4"
            >
              <h3 className="text-[13px] font-semibold text-foreground">New starter clause</h3>
              {formError && (
                <p role="alert" className="text-xs font-medium text-[var(--danger)]">
                  {formError}
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="clause-section-input">Section</Label>
                  <Input
                    id="clause-section-input"
                    value={sectionNumber}
                    onChange={(e) => setSectionNumber(e.target.value)}
                    placeholder={`${(clausesQuery.data?.length ?? 0) + 1}.0`}
                    className="bg-surface font-mono text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <Label htmlFor="clause-title-input">Clause heading</Label>
                  <Input
                    id="clause-title-input"
                    required
                    value={clauseTitle}
                    onChange={(e) => setClauseTitle(e.target.value)}
                    placeholder="e.g. Intellectual Property"
                    className="bg-surface"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="clause-content-input">Clause text</Label>
                <Textarea
                  id="clause-content-input"
                  required
                  rows={4}
                  value={clauseContent}
                  onChange={(e) => setClauseContent(e.target.value)}
                  placeholder="Enter standard clause language…"
                  className="bg-surface"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={isMandatory}
                  onChange={(e) => setIsMandatory(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-[var(--primary-solid)]"
                />
                Mark as mandatory starter clause
              </label>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={addClauseMutation.isPending}
                  onClick={() => {
                    setAddingClause(false);
                    setFormError('');
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={addClauseMutation.isPending}>
                  {addClauseMutation.isPending ? 'Saving…' : 'Save clause'}
                </Button>
              </div>
            </form>
          )}
        </div>

        <DialogFooter className="gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {canWrite && category && (
            <Button
              type="button"
              onClick={() => {
                onOpenChange(false);
                onUseCategory(category);
              }}
            >
              Use in new agreement
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
