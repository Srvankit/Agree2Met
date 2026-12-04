import { prisma } from '../../config/db.js';
import { ChecklistItemSpec, DEFAULT_CATEGORY_CHECKLISTS } from '../../constants/ai-checklists.js';
import { stripHtmlToText } from './redactor.js';

export interface MissingChecklistItem {
  key: string;
  label: string;
  required: boolean;
  description: string;
}

export interface ChecklistEvaluationResult {
  hasChecklist: boolean;
  categorySlug: string | null;
  categoryName: string | null;
  expectedCount: number;
  presentCount: number;
  presentSections: string[];
  missingSections: MissingChecklistItem[];
}

function normalizeForMatch(value: string): string {
  return stripHtmlToText(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function clauseMatchesChecklistItem(
  normalizedClauseTexts: string[],
  item: ChecklistItemSpec,
): boolean {
  const candidates = [
    ...(Array.isArray(item.keywords) ? item.keywords : []),
  ]
    .map((kw) => normalizeForMatch(kw))
    .filter((kw) => kw.length >= 2);

  if (candidates.length === 0 && item.label) {
    candidates.push(normalizeForMatch(item.label));
  }

  return normalizedClauseTexts.some((clauseText) =>
    candidates.some((kw) => clauseText.includes(kw)),
  );
}

/**
 * Deterministic checklist evaluation against `category_checklists` (or seeded slug fallback).
 * Missing sections are computed strictly in application code — never delegated to the AI model.
 */
export async function evaluateCategoryChecklist(params: {
  categoryId: string;
  categorySlug?: string | null;
  categoryName?: string | null;
  clauses: Array<{ title: string; content: string }>;
}): Promise<ChecklistEvaluationResult> {
  const dbChecklist = await prisma.categoryChecklist.findUnique({
    where: { categoryId: params.categoryId },
  });

  let specs: ChecklistItemSpec[] | null = null;
  if (dbChecklist && Array.isArray(dbChecklist.expectedClauses)) {
    specs = dbChecklist.expectedClauses as unknown as ChecklistItemSpec[];
  } else if (params.categorySlug && DEFAULT_CATEGORY_CHECKLISTS[params.categorySlug]) {
    specs = DEFAULT_CATEGORY_CHECKLISTS[params.categorySlug];
  }

  if (!specs || specs.length === 0) {
    return {
      hasChecklist: false,
      categorySlug: params.categorySlug ?? null,
      categoryName: params.categoryName ?? null,
      expectedCount: 0,
      presentCount: 0,
      presentSections: [],
      missingSections: [],
    };
  }

  const normalizedClauses = (params.clauses || []).map((c) =>
    normalizeForMatch(`${c.title || ''} ${c.content || ''}`),
  );

  const presentSections: string[] = [];
  const missingSections: MissingChecklistItem[] = [];

  for (const item of specs) {
    if (clauseMatchesChecklistItem(normalizedClauses, item)) {
      presentSections.push(item.label);
    } else {
      missingSections.push({
        key: item.key,
        label: item.label,
        required: Boolean(item.required),
        description: item.description || '',
      });
    }
  }

  return {
    hasChecklist: true,
    categorySlug: params.categorySlug ?? null,
    categoryName: params.categoryName ?? null,
    expectedCount: specs.length,
    presentCount: presentSections.length,
    presentSections,
    missingSections,
  };
}
