import { useState, useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Info, Plus } from 'lucide-react';
import { useWorkspace } from '@/context/Workspace';
import { usePermissions } from '@/hooks/usePermissions';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  SearchInput,
  Skeleton,
} from '@/components/shared';
import {
  TemplateCard,
  TemplatePreviewDialog,
  CategoryFormDialog,
} from '@/components/templates';
import {
  categoriesService,
  type CategoryItem,
} from '@/services/categoriesService';
import { queryKeys } from '@/lib/queryKeys';

type ScopeFilter = 'ALL' | 'SYSTEM' | 'ORG';

/**
 * Dedicated Agreement Categories & Starter Clauses Library (/app/templates).
 * Grounded strictly in the real backend AgreementCategory + AgreementCategoryClause API:
 * - Zero fake localStorage template persistence in real mode.
 * - Zero fabricated usage counts, popularity tags, or legal-reviewed badges.
 * - Navigates to /app/new?categoryId=<id> without overwriting existing drafts silently.
 */
export function Templates() {
  const { data, update, toast, user } = useWorkspace() as any;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const permissions = usePermissions();

  const isReal = categoriesService.isReal();
  const userId = user?.id ?? null;
  const orgId = data?.org ?? null;

  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('ALL');
  const [previewTarget, setPreviewTarget] = useState<CategoryItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryItem | null>(null);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CategoryItem | null>(null);

  const categoriesQuery = useQuery({
    queryKey: queryKeys.templates.categories(userId, orgId),
    queryFn: () => categoriesService.getCategories(orgId || undefined),
    retry: false,
  });

  // In demo mode, reflect live workspace demo categories cleanly
  const allCategories: CategoryItem[] = useMemo(() => {
    if (!isReal) {
      return (data?.categories || []).map((name: string, i: number) => ({
        id: `mock-cat-${i + 1}`,
        name,
        slug: String(name)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-'),
        iconName: 'FileText',
        description: 'Demo agreement category with starter clauses.',
        isSystemDefault: false,
        _count: { templateClauses: 2 },
      }));
    }
    return categoriesQuery.data ?? [];
  }, [isReal, data?.categories, categoriesQuery.data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCategories.filter((cat) => {
      if (scope === 'SYSTEM' && !cat.isSystemDefault) return false;
      if (scope === 'ORG' && cat.isSystemDefault) return false;
      if (!q) return true;
      return (
        cat.name.toLowerCase().includes(q) ||
        cat.slug.toLowerCase().includes(q) ||
        (cat.description || '').toLowerCase().includes(q)
      );
    });
  }, [allCategories, search, scope]);

  const createMutation = useMutation({
    mutationFn: (payload: { name: string; slug: string; description?: string }) =>
      categoriesService.createCategory(payload, orgId || undefined),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.templates.all(userId, orgId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.agreements.categories(orgId) });
      setFormOpen(false);
      setEditing(null);
      setFormError('');
      toast('Organization category created');
    },
    onError: (err: any) => setFormError(err?.message || 'Failed to create category.'),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; name: string; description?: string }) =>
      categoriesService.updateCategory(
        payload.id,
        {
          name: payload.name,
          description: payload.description ?? null,
        },
        orgId || undefined,
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.templates.all(userId, orgId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.agreements.categories(orgId) });
      setFormOpen(false);
      setEditing(null);
      setFormError('');
      toast('Category updated');
    },
    onError: (err: any) => setFormError(err?.message || 'Failed to update category.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => categoriesService.deleteCategory(id, orgId || undefined),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.templates.all(userId, orgId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.agreements.categories(orgId) });
      setDeleteTarget(null);
      toast('Category deleted');
    },
    onError: (err: any) => {
      setDeleteTarget(null);
      toast(err?.message || 'Unable to delete category. It may be used by active agreements.');
    },
  });

  const handleFormSubmit = (payload: { name: string; slug: string; description?: string }) => {
    setFormError('');
    if (!isReal) {
      const duplicate = (data?.categories || []).some(
        (c: string) =>
          c.toLowerCase() === payload.name.toLowerCase() && c !== editing?.name,
      );
      if (duplicate) {
        setFormError('A category with that name already exists.');
        return;
      }
      update((d: any) => ({
        ...d,
        categories: editing
          ? d.categories.map((c: string) => (c === editing.name ? payload.name : c))
          : [...d.categories, payload.name],
      }));
      setFormOpen(false);
      setEditing(null);
      toast(editing ? 'Category updated (demo)' : 'Category created (demo)');
      return;
    }

    if (editing) {
      updateMutation.mutate({
        id: editing.id,
        name: payload.name,
        ...(payload.description !== undefined ? { description: payload.description } : {}),
      });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleDeleteConfirm = () => {
    if (!deleteTarget) return;
    if (!isReal) {
      update((d: any) => ({
        ...d,
        categories: d.categories.filter((c: string) => c !== deleteTarget.name),
      }));
      setDeleteTarget(null);
      toast('Category deleted (demo)');
      return;
    }
    deleteMutation.mutate(deleteTarget.id);
  };

  const handleUseCategory = (category: CategoryItem) => {
    navigate({
      to: '/app/new',
      search: { categoryId: category.id } as any,
    });
  };

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow="Library"
        title="Templates & Categories"
        description="Agreement categories and reusable starter clauses to accelerate drafting."
        actions={
          permissions.canManage ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                setFormError('');
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New category
            </Button>
          ) : undefined
        }
      />

      <div className="flex items-start gap-2.5 rounded-lg border border-border bg-subtle/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
        <p>
          Categories provide reusable <strong className="font-medium text-foreground">starter clauses</strong>{' '}
          only—they do not store default parties, payment schedules, or expiration rules. Select{' '}
          <strong className="font-medium text-foreground">Use category</strong> to launch the creation
          wizard with that category preselected.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter categories by scope"
          className="inline-flex w-fit items-center rounded-lg border border-border bg-subtle p-1"
        >
          {(
            [
              { value: 'ALL', label: 'All' },
              { value: 'SYSTEM', label: 'System defaults' },
              { value: 'ORG', label: 'Organization' },
            ] as const
          ).map((item) => {
            const active = scope === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={active}
                onClick={() => setScope(item.value)}
                className={
                  active
                    ? 'rounded-md bg-surface px-3 py-1.5 text-xs font-medium text-foreground shadow-[var(--shadow-xs)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'
                    : 'rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'
                }
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch('')}
          placeholder="Search categories or slugs…"
          aria-label="Search templates and categories"
          containerClassName="w-full sm:max-w-xs"
        />
      </div>

      {isReal && categoriesQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full rounded-xl" />
          ))}
        </div>
      ) : isReal && categoriesQuery.isError ? (
        <ErrorState
          title="Unable to load categories"
          message={
            (categoriesQuery.error as any)?.message ||
            'Failed to load agreement categories from the server.'
          }
          onRetry={() => categoriesQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={search || scope !== 'ALL' ? 'No matching categories' : 'No categories yet'}
          description={
            search || scope !== 'ALL'
              ? 'Try clearing your search or switching the category scope filter.'
              : permissions.canManage
                ? 'Create your first organization category to organize starter clauses.'
                : 'Your workspace does not have any agreement categories configured yet.'
          }
          action={
            search || scope !== 'ALL' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setScope('ALL');
                }}
              >
                Clear filters
              </Button>
            ) : permissions.canManage ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setFormError('');
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                New category
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((category) => (
            <TemplateCard
              key={category.id}
              category={category}
              canManage={permissions.canManage}
              canWrite={permissions.canWrite}
              onPreview={(cat) => setPreviewTarget(cat)}
              onUse={handleUseCategory}
              onEdit={(cat) => {
                setEditing(cat);
                setFormError('');
                setFormOpen(true);
              }}
              onDelete={(cat) => setDeleteTarget(cat)}
            />
          ))}
        </div>
      )}

      <TemplatePreviewDialog
        open={Boolean(previewTarget)}
        onOpenChange={(open) => {
          if (!open) setPreviewTarget(null);
        }}
        category={previewTarget}
        userId={userId}
        orgId={orgId}
        canManage={permissions.canManage}
        canWrite={permissions.canWrite}
        isReal={isReal}
        onUseCategory={handleUseCategory}
        onNotify={(msg) => toast(msg)}
      />

      <CategoryFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        busy={createMutation.isPending || updateMutation.isPending}
        error={formError}
        onSubmit={handleFormSubmit}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete category?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? This fails safely if any active agreements still reference this category.`
            : ''
        }
        confirmLabel="Delete category"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={handleDeleteConfirm}
      />
    </main>
  );
}
