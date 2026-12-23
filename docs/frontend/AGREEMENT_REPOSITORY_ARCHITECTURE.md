# Agree2Met — Agreement Repository & Archive Architecture (UI Phase 5)

## 1. Module Structure

- **Page:** [`client/src/pages/Agreements.tsx`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Agreements.tsx) — unified strict TypeScript page handling both `/app/agreements` (`archive={false}`) and `/app/archive` (`archive={true}`), replacing legacy `Agreements.jsx`.
- **Reusable Components (`client/src/components/repository/`):**
  - `StatusTabs.tsx` — Accessible `role="tablist"` lifecycle navigation (`All agreements`, `Needs action`, `Drafts`, `Completed`, `Expired`), preserving `e2e/a11y-responsive.spec.ts:646` `role="tab"` `"Drafts"`.
  - `ActiveFilterChips.tsx` — Removable active-filter pills + `Clear all` action.
  - `AgreementDataTable.tsx` — Enterprise desktop table + responsive mobile cards, checkbox bulk selection, `StatusBadge`, `AvatarGroup`, signer counts, real `value`/`deadline`/`createdAt`, zero hardcoded `$25,000`/`'2026-12-31'`.
  - `AgreementRowMenu` (exported from `AgreementDataTable.tsx`) — Radix `DropdownMenu` row action menu with `ConfirmDialog` guards for `Delete draft` and `Cancel agreement`.
- **Shared Primitives Improved:**
  - `SearchInput.tsx` — Suppressed duplicate WebKit native `×` cancel button (`[&::-webkit-search-cancel-button]:hidden`) while keeping the accessible React `Clear search` button.
- **Data Layer:**
  - `queryKeys.agreements` (`list`, `categories`, `all`) scoped strictly by `(userId, orgId)`.
  - `useAgreementsListQuery` & `useAgreementCategoriesQuery` (`placeholderData: keepPreviousData` for flicker-free pagination).
  - `invalidateAgreementCaches(queryClient, orgId)` invalidates `agreements`, `dashboard`, `analytics`, and `shell` counts after every mutation.

## 2. Archive Separation

- `/app/archive` queries `archived=true` exclusively and clearly communicates that cancelled, rejected, and expired agreements remain in the active repository.
- Exposes `Active agreements` back link, hides `New Agreement` and `Delete selected drafts`, and supports `Restore` / `Restore selected` for authorized roles (`usePermissions().canWrite`).

## 3. Honesty & Error Guards

- Unsupported `'Highest value'` (`totalAmount`) sort is **hidden in real mode** (available strictly in demo mode).
- Date filter (`All dates`, `Last 7 days`, `Last 30 days`, `Last 90 days`) now sends real ISO `from`/`to` bounds to `GET /agreements`.
- During API error/loading states, header subtitle shows *"Agreement count unavailable."* / *"Loading organization agreements…"* instead of a misleading `0`.
- All write controls are gated by `usePermissions().canWrite` (decoupled from `demoRole`).

## 4. Known E2E Selector Note (Deferred to UI Phase 10)

- Legacy `e2e/workflows-agreements-docs.spec.ts:180` targeted `tbody details[open]` for the row action menu; Phase 5 upgraded row actions to the accessible Radix `DropdownMenu` triggered by `Actions for {title}`. Record for E2E selector update in UI Phase 10.
