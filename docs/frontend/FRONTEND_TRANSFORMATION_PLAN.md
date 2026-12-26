# Agree2Met — Sequential Frontend Transformation Plan (UI Phase 0)

> **Guiding Principles:**
> - **Zero backend rewrites** — preserve all 13 API route groups, security policies, HttpOnly/CSRF auth, CSP headers, and `VITE_APP_MODE=real` enforcement.
> - **Fix real-mode correctness first** — no redesign ships on top of broken API bindings (`sendForSignature` crash, flat `0` charts, mock sidebar badge, mock Templates).
> - **Incremental `.jsx` → `.tsx` migration** — convert each touched page to strict TypeScript so CI catches contract errors immediately.
> - **Test every phase** — keep unit tests green, update `theme-contrast.test.ts`, and regenerate Playwright visual baselines only once at the end of visual phases (with owner approval).

---

## Phase Sequence Overview

```mermaid
flowchart LR
    P1["UI 1: Foundation\n& Critical Fixes"] --> P2["UI 2: Design System\n& App Shell"]
    P2 --> P3["UI 3: Landing,\nAuth & Onboarding"]
    P2 --> P4["UI 4: Dashboard\n& Analytics"]
    P4 --> P5["UI 5: Agreements\n& Documents"]
    P5 --> P6["UI 6: Wizard &\nAgreement Detail"]
    P5 --> P7["UI 7: Signing Portal\n& Templates"]
    P6 --> P8["UI 8: AI Workspace,\nDeadlines, Team, Settings"]
    P7 --> P8
    P8 --> P9["UI 9: A11y, Mobile\n& Performance"]
    P9 --> P10["UI 10: Cleanup, E2E\n& Visual Baselines"]
```

---

## UI Phase 1 — Design Foundation & Critical Bug Fixes *(Complexity: Medium)*

**Goal:** Unblock Tailwind v4, activate bundled fonts, expand semantic tokens, and fix the 5 P0 runtime/data bugs before restyling.
- **Tasks:**
  1. Unminify `client/src/styles.css`, add `@import "tailwindcss";` and `@theme inline` mappings to existing OKLCH tokens.
  2. Fix font families: `'Inter Variable'`, `'Source Serif 4'`, `'JetBrains Mono'`.
  3. Add missing semantic tokens (`--diff-added-*`, `--diff-removed-*`, `--toast-*`, `--chart-1..5`) and extend `theme-contrast.test.ts`.
  4. Fix **F-01** (`Wizard.jsx:588` `sendForSignature` → `sendAgreementForSignature`), **F-02** (`Detail.jsx:445,470` `data.update` → `update`), **F-03** (Wizard finalization checkbox enforcement), **F-04** (`Landing.jsx` `<Badge>` props), **F-05** (`Supporting.jsx` attachment preview/download props).
  5. Add missing CSS classes or stopgap utilities (`label`, `split`, `rowActions`, `centerActions`) and fix `Shell.jsx:364` theme toggle for `system` dark mode.
  6. Add root `<TooltipProvider>` in `__root.tsx` and remove 5 per-card wrappers.
  7. Create `hooks/usePermissions.ts` (decouple real RBAC from `data.demoRole`).
- **Affected Files:** `client/src/styles.css`, `client/src/routes/__root.tsx`, `client/src/pages/Wizard.jsx`, `Detail.jsx`, `Landing.jsx`, `Supporting.jsx`, `Shell.jsx`, `Dashboard.jsx`, `client/src/test/theme-contrast.test.ts`.
- **Dependencies:** Owner approval of UI Phase 0; branch `feat/frontend-transformation` cut from recommended baseline.
- **Acceptance Criteria:**
  - `Inter Variable`, `Source Serif 4`, and `JetBrains Mono` load and compute in DevTools.
  - Tailwind utility classes render on `tooltip.tsx`.
  - Wizard real-mode Send no longer throws `TypeError`; finalization checkbox blocks submission when unchecked.
  - `theme-contrast.test.ts` passes ≥ 4.5:1 including diff & toast tokens in light/dark.
- **Testing:** Focused Vitest unit tests for Wizard send, theme toggle from `system` dark, `usePermissions`, and `theme-contrast.test.ts`.

---

## UI Phase 2 — Design System Primitives & New App Shell *(Complexity: High)*

**Goal:** Establish Agree2Met's signature UI kit and replace the legacy `Shell.jsx` / `demo/ui.jsx` chrome.
- **Tasks:**
  1. Build crisp Agree2Met SVG brand mark (`components/brand/Logo.tsx`).
  2. Standardize core shadcn/ui primitives (`button` with `loading`, `input`, `PasswordInput` with inline eye toggle, `card`, `badge` + typed status mapper, `dialog`, `alert-dialog`, `sheet`, `dropdown-menu`, `tabs`, `table`, `sonner` toast, `skeleton` variants, `avatar`, `EmptyState`, `command`).
  3. Build `components/layout/AppShell.tsx` fixing: sticky sidebar footer clipping `Settings` on 720px/tall screens, mobile slide-out drawer, clean breadcrumb truncation, single contextual primary CTA (hidden on `/app/new`), real `Agreements` count badge from API, real debounced `⌘K` Command Palette (`cmdk`), org switcher without `"Pro workspace"` hardcode, AI `NEW` badge shown only when enabled.
  4. Replace all 5 native `window.confirm()` calls with reusable `ConfirmDialog` (`AlertDialog`).
- **Affected Files:** `client/src/components/brand/Logo.tsx`, `client/src/components/ui/*`, `client/src/components/layout/AppShell.tsx`, `client/src/components/demo/Shell.jsx`, `AgreementTable.jsx`, `Detail.jsx`, `Supporting.jsx`.
- **Dependencies:** UI Phase 1.
- **Acceptance Criteria:**
  - Zero `window.confirm()` calls remain in `client/src/`.
  - `⌘K` finds real agreements with keyboard navigation.
  - Sidebar `Settings` link is always reachable with zero clipping at `1280×720`, `1440×900`, and `375×812`.
  - Toast never overlaps headings or mobile cards and passes AA contrast.
- **Testing:** Component tests for `AppShell`, `PasswordInput`, `ConfirmDialog`, `CommandPalette`, and `StatusBadge`.

---

## UI Phase 3 — Public Website, Auth & Onboarding *(Complexity: Medium)*

**Goal:** Elevate first-impression surfaces to Stripe/Linear/Vercel quality while preserving every route and registration mode.
- **Tasks:**
  1. Redesign `Landing.jsx` → `Landing.tsx` with refined hero, interactive **realistic** product preview mockup (no flat 0–1 lines or unlabelled grey icons), clear lifecycle walkthrough, security/integrity showcase (SHA-256 chain, redaction, virus scan), accessible FAQ (`Accordion`), cohesive dark/light polish, and consistent header/footer shared with `/privacy`, `/terms`, and `/status`.
  2. Clean up `StatusPage.tsx` (remove `"Phase 1 Infrastructure Verification"` and `localhost:5000` dev leak; fix `"Return to Workspace"` link).
  3. Redesign `Auth.jsx` → `Auth.tsx` (split-screen brand value panel + clean card form, inline `PasswordInput`, clear password strength rules, deduplicate `getRegistrationMode` vs `getRegistrationConfig` call).
  4. Fix `AcceptInvitation.jsx` → `.tsx` to preserve `redirect` query on `/register` link.
- **Affected Files:** `Landing.tsx`, `Auth.tsx`, `AcceptInvitation.tsx`, `StatusPage.tsx`, `routes/privacy.tsx`, `routes/terms.tsx`.
- **Dependencies:** UI Phase 2.
- **Acceptance Criteria:**
  - Zero broken `<Badge>` renders or fake flat charts on `/`.
  - All auth modes (`open`, `invite-only`, `closed`), login, forgot/reset password, verify email, and accept-invitation preserve safe redirects and pass existing `landing-auth-flow.test.tsx` & `registration-mode-ui.test.tsx`.
- **Testing:** Update `landing-auth-flow.test.tsx`, `registration-mode-ui.test.tsx`, add `StatusPage` test.

---

## UI Phase 4 — Dashboard, Analytics & TanStack Query Adoption *(Complexity: High)*

**Goal:** Eliminate the `63` vs `0` data contradiction and wire proper server-state caching across Dashboard and Analytics.
- **Tasks:**
  1. Build reusable Recharts wrappers (`components/charts/ActivityTrendChart.tsx`, `StatusDonutChart.tsx`, `CategoryBarChart.tsx`) themed via `--chart-*` tokens with interactive tooltips AND accessible `<details>` data-table fallback.
  2. Migrate `Dashboard.jsx` → `Dashboard.tsx` to `useQuery` hooks (`dashboard/stats`, `analytics/overview`, `dashboard/recent`, `dashboard/deadlines`, `dashboard/activity`), wiring live date-range filters (`7d`, `30d`, `90d`, `1y`), real time-based greeting (`Good morning/afternoon/evening`), accurate status mapping, real party avatars/values/deadlines (no fake `25000` / `2026-12-31`), and lazy-loaded shell AI drawer (remove static `AI.jsx` import!).
  3. Migrate `Analytics` view out of `Supporting.jsx` into dedicated `pages/Analytics.tsx` bound 100% to `analyticsService.getOverview` + working range selector + CSV export feedback.
- **Affected Files:** `components/charts/*`, `pages/Dashboard.tsx`, `pages/Analytics.tsx`, `hooks/queries/useDashboard.ts`, `hooks/queries/useAnalytics.ts`.
- **Dependencies:** UI Phase 2.
- **Acceptance Criteria:**
  - Dashboard KPIs, line chart, donut, and sidebar count badge match 100% in real mode.
  - Changing date range refetches real backend data with smooth skeleton states.
  - Zero hardcoded `25000` / `2026-12-31` / `32.5h` fallbacks in real mode.
- **Testing:** Unit tests with mocked `analytics/overview` verifying non-zero chart points & range refetch; `dashboard-analytics-services.test.ts` stays green.

---

## UI Phase 5 — Agreements Repository, Archive & Unified Documents *(Complexity: Medium–High)*

**Goal:** High-density, Linear/Stripe-caliber list/table management and polished document library.
- **Tasks:**
  1. Migrate `Agreements.jsx` → `Agreements.tsx` + `AgreementTable.tsx` to `useQuery` / `useMutation`: fix `realCategories` stale closure, wire `from`/`to` period filter, confirm or remove `Highest value` sort with backend, populate real `Parties` avatar stack, sync `view` mode (`table`/`cards`) to URL, add crisp bulk-action floating bar, compact mobile filter `Sheet` (eliminate 5-row vertical stack).
  2. Dedicated empty states for `/app/archive`.
  3. Extract `Documents` out of `Supporting.jsx` into `pages/Documents.tsx`: padded Storage Usage `Card`, debounced search (300ms), inline aligned toolbar (`Type` select), accurate status badges (`Clean`, `Scanning`, `Ready`, `Failed` — never `Completed` for attachments!), fixed `AttachmentPreviewModal` props & PDF download detection when `docKind === 'ALL'`.
- **Affected Files:** `pages/Agreements.tsx`, `pages/Documents.tsx`, `components/agreements/AgreementTable.tsx`, `components/documents/AttachmentPreviewModal.tsx`, `hooks/queries/useAgreements.ts`.
- **Dependencies:** UI Phase 4.
- **Acceptance Criteria:**
  - Parties column renders real counterparty names/avatars.
  - Mobile 375px shows first agreement card above the fold after compact filter trigger.
  - Documents search debounces to 1 API request; Storage Usage card has proper `20px` padding; Preview modal displays real `sanitizedFilename` and `scanStatus`.
- **Testing:** Unit tests for debounced search, `AttachmentPreviewModal` contract, `view` URL sync, and bulk actions.

---

## UI Phase 6 — Agreement Wizard & Detail Refactor *(Complexity: Very High)*

**Goal:** Decompose the two largest monoliths (`Wizard.jsx` 1,298 lines + `Detail.jsx` 2,277 lines) into maintainable, PandaDoc-caliber authoring & lifecycle views.
- **Tasks:**
  1. Split `Wizard.jsx` → `pages/Wizard.tsx` + `components/wizard/{StepDetails,StepParties,StepClauses,StepPayment,StepReview,StepFinalize,ConflictModal}.tsx`.
     - Align `paymentType` options strictly with backend enum (`LUMP_SUM`, `MILESTONE`, `MONTHLY`, `NET_30`, `NET_60`).
     - Enforce finalization checkbox before enabling `Send for signature`.
     - Add sticky bottom stepper bar, clear autosave status pill, responsive toggle for Live Preview (`Source Serif 4` paper) on mobile.
  2. Split `Detail.jsx` → `pages/Detail.tsx` + `components/detail/{OverviewTab,PreviewTab,GeneratedPdfsTab,PartiesTab,AuditIntegrityTab,VersionsDiffTab,FilesTab,RemindersTab,SendModal,CancelModal,InvitePartyModal}.tsx`.
     - Rename adjacent tabs clearly: **`Preview`** (HTML paper) vs **`PDFs & Certs`** (compiled/executed PDFs)!
     - Replace all hardcoded `#dcfce7`/`#fee2e2`/etc. hexes with semantic dark-mode-safe tokens (`--diff-added-*`, `--diff-removed-*`).
     - Fix `client` party selection (`COUNTERPARTY` first), standardize downloads via `triggerBrowserDownload`, remove dead legacy `upload()` handler, add role/order fields to `InvitePartyModal`.
- **Affected Files:** `pages/Wizard.tsx`, `pages/Detail.tsx`, `components/wizard/*`, `components/detail/*`, `components/agreements/DocumentPaper.tsx`.
- **Dependencies:** UI Phase 5.
- **Acceptance Criteria:**
  - Every extracted component < ~350 lines in strict TypeScript.
  - All 8 Detail tabs work cleanly in light and dark modes with zero contrast regressions.
  - Conflict resolution flow passes existing `conflict-handling.test.tsx`.
- **Testing:** `conflict-handling.test.tsx`, `phase10-documents-integrity.test.tsx`, `phase10-regressions.test.tsx`, `agreement-creation-services.test.ts`, new Wizard checkbox & Detail tab tests.

---

## UI Phase 7 — External Signing Portal & Real Templates *(Complexity: Medium)*

**Goal:** Deliver a trustworthy, distraction-free signing experience and connect Templates to the real backend.
- **Tasks:**
  1. Refactor `Signing.jsx` → `Signing.tsx` + `components/signing/{AccessCodeGate,SigningProgressBar,SignaturePad,DeclineModal,ReviewPanel,LinkUnavailableState}.tsx`.
     - Add progress indicator (`Review → Consent → Sign → Done`), crisp branded error/expired state card with clear guidance, sticky bottom action bar on mobile.
     - Fix post-sign state copy & conditionally show `Download Executed PDF` only when agreement status is `COMPLETED` (verify with `POST /signing/download`).
     - Fix route `<head>` copy (`sign.$token.tsx:4` removing `"demo agreement"`).
  2. Extract `Templates` out of `Supporting.jsx` into `pages/Templates.tsx`, **connected to real `categoriesService` + backend `/categories` CRUD & `/template-clauses` preview/edit** (with read-only view for non-admins and starter clause count badges).
- **Affected Files:** `pages/Signing.tsx`, `components/signing/*`, `pages/Templates.tsx`, `services/categoriesService.ts`, `routes/sign.$token.tsx`.
- **Dependencies:** UI Phase 6.
- **Acceptance Criteria:**
  - Templates created/edited by admins persist on backend across reload and workspace members.
  - Signing portal works seamlessly on `375px` mobile touch screens for draw/type/upload signatures.
- **Testing:** `collaboration-signing-services.test.ts` + new Templates real-mode CRUD tests + Signing partial vs completed button test.

---

## UI Phase 8 — AI Workspace, Deadlines, Notifications, Team & Unified Settings *(Complexity: High)*

**Goal:** Retire the last of `Supporting.jsx` and unify fragmented account/workspace settings.
- **Tasks:**
  1. Refactor `AI.jsx` → `pages/AI.tsx` (single unified contextual composer instead of double textarea, agreement context chip bar, single persistent legal disclaimer, conversation list with mode icon + relative timestamp + mobile `Sheet` history drawer, crisp markdown/clause cards with copy/insert/feedback).
  2. Extract `Deadlines.tsx` (responsive agenda list default on mobile + clean desktop calendar grid + day detail popover + reminder status pills) and `Notifications.tsx` (clean feed cards, cursor pagination, event chips, read/unread polish).
  3. Extract `Team.tsx`: remove unused `Full name` input in real invite modal, **add Resend & Revoke actions on pending invitations**, add clear role badge matrix.
  4. Consolidate `Settings.jsx` + `Account.jsx` into cohesive `pages/Settings.tsx` (keep `/account` route rendering same Account section inside `AppShell` so bookmarks stay valid!):
     - Real Profile & Avatar upload, Password change, Active Sessions list/revoke, Data Export, Account Deletion.
     - Visual Theme picker cards (`Light` / `Dark` / `System`).
     - Org Reminder Defaults, AI Privacy Opt-in, Storage Quota/Retention.
     - **Note:** Confirm with owner whether to add backend `PATCH /organizations/:id` for org name rename or display org name read-only in real mode until backend route exists.
- **Affected Files:** `pages/AI.tsx`, `pages/Deadlines.tsx`, `pages/Notifications.tsx`, `pages/Team.tsx`, `pages/Settings.tsx`, `pages/Account.jsx` (redirect/wrapper), `routes/_authenticated/account.tsx`.
- **Dependencies:** UI Phase 6 & 7.
- **Acceptance Criteria:**
  - `Supporting.jsx` fully retired (deleted cleanly).
  - `/app/settings` never edits demo `localStorage` while in a real session.
  - Pending team invitations can be resent and revoked from `/app/team`.
  - AI history accessible via drawer on `375px` mobile.
- **Testing:** `ai-not-configured.test.tsx`, `phase9-ai.test.tsx`, `phase8-ui.test.tsx`, `phase8-services.test.ts`.

---

## UI Phase 9 — Accessibility, Responsive & Performance Polish *(Complexity: Medium)*

**Goal:** Guarantee WCAG 2.1 AA compliance, silky responsive behavior, and lean bundle size.
- **Tasks:**
  1. Full keyboard navigation audit (focus rings, skip link, roving tabs, Escape-to-close on all modals/drawers, focus return).
  2. Audit remaining hardcoded hex colors and inline `style={{` objects down to near zero.
  3. Verify `375px`, `768px`, `1024px`, `1280px`, `1440px`, `1920px` layouts + print stylesheet for agreements.
  4. Route-level lazy loading (`React.lazy` for `AI`, `Wizard`, `Detail`, `Analytics`, `AttachmentPreviewModal`/`pdfjs-dist`).
  5. Remove unused `components/ui/*` files and prune genuinely unused npm packages (`embla-carousel-react`, `react-resizable-panels`, `vaul`, etc.) after `git grep` verification.
- **Dependencies:** UI Phase 8.
- **Acceptance Criteria:**
  - Zero critical/serious axe violations across all tested routes.
  - Clean `tsc --noEmit`, ESLint, and production build with improved JS chunk sizes.

---

## UI Phase 10 — Functional Regression, E2E Verification & Visual Baselines *(Complexity: Medium)*

**Goal:** Prove nothing regressed and lock in the new visual standard.
- **Tasks:**
  1. Retire legacy `components/demo/ui.jsx`, `ui.module.css`, `Shell.module.css`, and `pages.module.css` once unused.
  2. Run full Vitest unit/coverage suite + `server-prod-csp.test.ts` + `vite-security.test.ts`.
  3. Run Playwright E2E suites (`core-flows`, `landing-auth-flow`, `workflows-agreements-docs`, `workflows-auth-team`, `phase10-regressions`, `dead-control-audit`, `a11y-responsive`, `cross-browser`).
  4. Regenerate Playwright visual baselines **only after owner visual sign-off** (both Linux & Windows).
  5. Final bundle/CSP/security check with `VITE_APP_MODE=real`.
- **Dependencies:** UI Phase 9 + live local/CI Postgres & Redis for full E2E.
- **Acceptance Criteria:** 100% passing unit, lint, typecheck, a11y, dead-control, and E2E suites; owner approves visual screenshots for merge.
