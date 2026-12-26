import { ArrowRight, Eye, FileText, MoreHorizontal, PenLine, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { CategoryItem } from '@/services/categoriesService';

export interface TemplateCardProps {
  category: CategoryItem;
  canManage: boolean;
  canWrite: boolean;
  onPreview: (category: CategoryItem) => void;
  onUse: (category: CategoryItem) => void;
  onEdit?: (category: CategoryItem) => void;
  onDelete?: (category: CategoryItem) => void;
}

/**
 * Displays a verified AgreementCategory and its real starter-clause count
 * (omitted when the backend response does not include _count.templateClauses).
 * Never displays fabricated usage counts, popularity tags, or legal-review badges.
 */
export function TemplateCard({
  category,
  canManage,
  canWrite,
  onPreview,
  onUse,
  onEdit,
  onDelete,
}: TemplateCardProps) {
  const clauseCount =
    typeof category._count?.templateClauses === 'number'
      ? category._count.templateClauses
      : null;
  const isEditable = !category.isSystemDefault && canManage;

  return (
    <article className="group flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--primary)]/40">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-[var(--accent)] text-[var(--primary)]">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={
                category.isSystemDefault
                  ? 'rounded-md border border-border bg-subtle px-2 py-0.5 text-[11px] font-medium text-muted-foreground'
                  : 'rounded-md border border-[color-mix(in_oklch,var(--primary),transparent_78%)] bg-[var(--accent)] px-2 py-0.5 text-[11px] font-medium text-[var(--primary)]'
              }
            >
              {category.isSystemDefault ? 'System default' : 'Organization'}
            </span>

            {isEditable && (onEdit || onDelete) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    aria-label={`Actions for ${category.name}`}
                  >
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  {onEdit && (
                    <DropdownMenuItem onSelect={() => onEdit(category)}>
                      <PenLine className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                      Edit category
                    </DropdownMenuItem>
                  )}
                  {onEdit && onDelete && <DropdownMenuSeparator />}
                  {onDelete && (
                    <DropdownMenuItem
                      onSelect={() => onDelete(category)}
                      className="text-[var(--danger)] focus:text-[var(--danger)]"
                    >
                      <Trash2 className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                      Delete category
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-foreground leading-snug">
            {category.name}
          </h2>
          <p className="line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">
            {category.description?.trim() ||
              'Agreement category with reusable starter clauses for drafting.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-mono text-[11px]">{category.slug}</span>
          {clauseCount !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {clauseCount} starter {clauseCount === 1 ? 'clause' : 'clauses'}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => onPreview(category)}
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Preview
        </Button>
        {canWrite && (
          <Button
            type="button"
            size="sm"
            className="flex-1"
            onClick={() => onUse(category)}
          >
            Use category
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>
    </article>
  );
}
