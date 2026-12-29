/**
 * Pure validation & serialization helpers extracted from Wizard.jsx
 * for testability, strict typing, and maintainability.
 */

export interface WizardParty {
  name: string;
  email: string;
  role?: string;
  signOrder?: number;
  signed?: boolean;
}

export interface WizardClause {
  sectionNumber?: string;
  title: string;
  text: string;
  isMandatory?: boolean;
}

export interface WizardMilestone {
  title: string;
  amount: number | string;
}

export interface WizardDraft {
  id?: string;
  title: string;
  categoryId?: string;
  category: string;
  description?: string;
  deadline: string;
  signingOrder?: string;
  parties: WizardParty[];
  clauses: WizardClause[];
  paymentType?: string;
  milestones: WizardMilestone[];
  value?: number;
  rowVersion?: number;
}

export function getDefaultDeadline(daysFromNow = 30, now: Date = new Date()): string {
  const target = new Date(now.getTime() + daysFromNow * 24 * 60 * 60 * 1000);
  return target.toISOString().slice(0, 10);
}

export function isPastDeadline(dateStr: string, now: Date = new Date()): boolean {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const todayUtc = now.toISOString().slice(0, 10);
  return dateStr < todayUtc;
}

export function validateWizardStep(draft: WizardDraft, index: number): string {
  if (index === 0) {
    if (!String(draft.title || '').trim() || !draft.deadline) {
      return 'Add an agreement name and deadline.';
    }
    if (isPastDeadline(draft.deadline)) {
      return 'Deadline must be today or a future date.';
    }
  }
  if (
    index === 1 &&
    (draft.parties.length < 2 ||
      draft.parties.some((p) => !String(p.name || '').trim() || !/^\S+@\S+\.\S+$/.test(p.email || '')))
  ) {
    return 'Add at least two parties with a name and valid email.';
  }
  if (
    index === 2 &&
    (!draft.clauses.length ||
      draft.clauses.some((c) => !String(c.title || '').trim() || !String(c.text || '').trim()))
  ) {
    return 'Each clause needs a heading and text.';
  }
  if (
    index === 3 &&
    draft.milestones.some(
      (m) =>
        !String(m.title || '').trim() ||
        !Number.isFinite(Number(m.amount)) ||
        Number(m.amount) < 0,
    )
  ) {
    return 'Add a milestone name and a non-negative amount.';
  }
  return '';
}

export function calculateDraftTotal(milestones: WizardMilestone[] = []): number {
  return milestones.reduce((sum, m) => sum + Number(m.amount || 0), 0);
}

export function hasUnsavedDraftContent(rawJson: string | null): boolean {
  if (!rawJson) return false;
  try {
    const parsed = JSON.parse(rawJson);
    return Boolean(
      String(parsed?.title || '').trim() ||
        String(parsed?.description || '').trim() ||
        (Array.isArray(parsed?.parties) &&
          parsed.parties.some(
            (p: any, idx: number) => idx > 0 && String(p?.name || p?.email || '').trim(),
          )),
    );
  } catch {
    return false;
  }
}
