# Agree2Met — Agreement Template Library Architecture (UI Phase 7)

## 1. Domain Honesty

Agree2Met's backend models reusable starting points strictly as **`AgreementCategory`** and **`AgreementCategoryClause`** (`server/prisma/schema.prisma`), **not** a standalone multi-field `AgreementTemplate` model.

Accordingly, `/app/templates` is architected as an **Agreement Categories & Starter Clauses Library** with:
- Zero fake `localStorage` template persistence in real mode.
- Zero fabricated usage counts, popularity tags, template versions, or "legally reviewed" badges.
- Honest omission of starter-clause counts when `_count.templateClauses` is absent.
- Explicit inline disclosure that categories store starter clauses only (no default parties, payment schedules, or expiration rules).

---

## 2. Module Structure

| Component / File | Responsibility |
|---|---|
| `client/src/pages/Templates.tsx` | Extracted out of `Supporting.jsx`. Uses `PageHeader`, scope filter tabs (`All`, `System defaults`, `Organization`), `SearchInput`, responsive 3/2/1-col grid, loading skeletons, `EmptyState`, `ErrorState`, and `ConfirmDialog` for deletion. |
| `client/src/components/templates/TemplateCard.tsx` | Displays category title, description, slug, scope badge (`System default` vs `Organization`), optional real starter-clause count, `Preview` and `Use category` actions, and permission-aware `Edit`/`Delete` menu (`!isSystemDefault && canManage`). |
| `client/src/components/templates/TemplatePreviewDialog.tsx` | Loads real starter clauses via `GET /api/v1/categories/:id/template-clauses`, displays `Mandatory`/`Optional` badges and plain-text clause content, and enables `ADMIN`/`OWNER` to append starter clauses (`POST /api/v1/categories/:id/template-clauses`) to org-owned categories only. |
| `client/src/components/templates/CategoryFormDialog.tsx` | Accessible create/edit dialog matching backend Zod rules (`name` 2..100, `slug` regex `^[a-z0-9-]+$` locked on edit, `description` ≤ 500). |
| `client/src/components/templates/index.ts` | Clean barrel export. |
| `client/src/services/categoriesService.ts` | Extended with `createCategory`, `updateCategory`, `deleteCategory`, and `createTemplateClause` (throwing clearly if called outside real mode). |
| `client/src/lib/queryKeys.ts` | Scoped `queryKeys.templates.{all,categories,clauses}(userId, orgId, categoryId?)` keys for multi-tenant cache isolation. |

---

## 3. Template-to-Wizard Handoff

- Clicking **Use category** (or **Use in new agreement**) navigates to `/app/new?categoryId=<id>` (typed in `client/src/routes/app.new.tsx`).
- In `Wizard.jsx`:
  - If **no** unsaved draft content exists in `agree2met-wizard`, the requested category is preselected and its starter clauses are loaded automatically.
  - If an unsaved draft **does** exist (title, description, or entered counterparty), `Wizard.jsx` opens an accessible `ConfirmDialog` (**"Existing unsaved draft found"**) so existing user work is never silently overwritten.

---

## 4. Tracked Backend Security Blocker & Missing APIs

- **Release blocker (unmodified in backend):** `getCategoryTemplateClauses(categoryId)` (`server/src/services/agreement.service.ts:1738`) lacks caller `organizationId` verification. Must be remediated in a dedicated backend security PR before public deployment.
- **Append-only clauses:** Backend exposes `GET`/`POST /api/v1/categories/:id/template-clauses` with no `PUT`/`DELETE` endpoint for individual clauses. The UI discloses this clearly rather than exposing non-functional controls.
