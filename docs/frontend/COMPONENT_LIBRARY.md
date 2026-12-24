# Agree2Met — Unified Component Library (`UI Phase 2`)

> **Import Path:** `import { ... } from '@/components/shared';`
> **Token Contract:** Every component consumes Phase 1 OKLCH CSS variables from [`client/src/styles.css`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/styles.css) via Tailwind CSS v4 `@theme inline`. Zero duplicate token systems.

---

## 1. Brand & Application Shell (`client/src/components/brand/`, `client/src/components/layout/`)

| Component | Purpose | Key Props / Accessibility |
|---|---|---|
| `Logo` | Geometric Agree2Met SVG mark + optional wordmark | `size?: 'sm' \| 'md' \| 'lg'`, `showWordmark?: boolean` |
| `AppShell` | Root authenticated workspace layout (`Sidebar` + `Topbar` + mobile `Sheet` + `CommandPalette` + lazy AI `Sheet` + `TooltipProvider` + `Toaster`) | Mounts single root `TooltipProvider`; sticky `h-dvh` sidebar with independently scrolling `<nav>` so footer controls never clip at 720px |
| `SidebarContent` | Shared sidebar content used by desktop rail and mobile drawer | Groups: **Workspace**, **Management**, **Account** (strictly verified routes incl. `/account`) |
| `WorkspaceSelector` | Accessible org switcher card | Preserves native `<select aria-label="Workspace">` for keyboard, screen-reader, and Playwright `selectOption()` compatibility |
| `CommandPalette` | Global `Ctrl+K` / `⌘K` palette (`cmdk`) | Quick actions, debounced agreement search (real API in real mode; mock strictly in demo mode), navigation, appearance theme switch, loading/empty/error/retry states |
| `NotificationMenu` | Radix `Popover` bell menu | Preserves `aria-label="Open notifications"`, 45s visibility/focus-aware ETag polling, `aria-live="polite"` unread announcements, labelled mark-read buttons |
| `AccountMenu` | Radix `DropdownMenu` user menu | Profile (`/account`), Workspace settings (`/app/settings`), 3-way **Light / Dark / System** theme submenu, Sign out / Sign in |

*Compatibility:* [`client/src/components/demo/Shell.jsx`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/components/demo/Shell.jsx) re-exports `AppShell as Shell`, `AppLink`, `AgreementLink`, `Logo`, and `navItems` so all legacy page imports continue working cleanly.

---

## 2. Core Primitives (Adopted from `client/src/components/ui/`)

| Component | Key Enhancements in Phase 2 |
|---|---|
| `Button` / `buttonVariants` | Brand `--primary-solid` default CTA, refined `destructive`/`outline`/`secondary`/`ghost`/`link` variants, `loading` spinner prop (`aria-busy`), crisp focus ring, no color transition flash |
| `Input`, `Textarea`, `Label`, `Checkbox`, `RadioGroup`, `Switch`, `Select` | Available via `@/components/shared` using semantic `--border`, `--surface`, `--ring` tokens |
| `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` | Structured surface containers avoiding missing padding defects |
| `Dialog`, `Sheet`, `AlertDialog` | Unified `bg-black/45 backdrop-blur-[2px]` overlay preventing harsh dark flash & viewport clipping |
| `DropdownMenu`, `Popover`, `Tooltip`, `Tabs`, `Skeleton` | Consistent elevated `--popover` surface, Escape dismissal, roving keyboard focus |
| `Toaster` (`sonner`) | Wired to `--toast-bg`, `--toast-fg`, `--toast-border` with high-contrast close button (`bottom-right`) |

*(Unused shadcn/ui primitives remain untouched pending UI Phase 9 dependency cleanup — we intentionally did NOT adopt all 46.)*

---

## 3. Shared SaaS Patterns (`client/src/components/shared/`)

| Component | File | Purpose & Accessibility |
|---|---|---|
| `PageHeader` | `PageHeader.tsx` | Responsive page heading, optional eyebrow, badge, description, and action slot |
| `ConfirmDialog` | `ConfirmDialog.tsx` | Accessible Radix `AlertDialog` replacing blocking `window.confirm()`; supports `variant="destructive"`, `loading`, focus trap/restore, Escape cancel, optional exact typed `confirmText` guard |
| `StatusBadge` | `StatusBadge.tsx` | Typed agreement, document, and scan status badge (`DRAFT`, `COMPLETED`, `READY`, `CLEAN`, `INFECTED`, `PROCESSING`, etc.) — prevents misleading labels like `Completed` on scanned attachments |
| `UserAvatar` / `AvatarGroup` | `AvatarGroup.tsx` | Image + initials fallback avatars, stacked overlap group with `+N` overflow tooltip |
| `SearchInput` | `SearchInput.tsx` | Search input with icon, loading spinner, clear button, optional `⌘K`/`Ctrl K` hint |
| `FilterBar` | `FilterBar.tsx` | Responsive layout aligning search, filter controls, and trailing actions |
| `PaginationBar` | `PaginationBar.tsx` | `<nav aria-label="Pagination">` with tabular numerals and accessible prev/next buttons |
| `Breadcrumbs` | `Breadcrumbs.tsx` | `<nav aria-label="Breadcrumb">` with `aria-current="page"` and mobile truncation |
| `EmptyState` / `ErrorState` | `StateViews.tsx` | Branded empty and `role="alert"` error cards with optional error code & retry callback |
| `DataTable` | `DataTable.tsx` | Typed sortable table foundation with skeleton rows, empty state, and row-click support |

---

## 4. Shell Server-State & Permission Helpers

- **[`queryKeys.ts`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/lib/queryKeys.ts):** User- and org-scoped TanStack Query keys (`['shell', userId, orgId, ...]`) preventing cross-tenant and cross-user cache leaks on workspace switch or logout.
- **[`useShellData.ts`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/hooks/useShellData.ts):**
  - `useSidebarAgreementsCount`: Queries `dashboardService.getStats(orgId)` in real mode; returns `null` when unavailable/errored so the badge is **omitted instead of showing a fake `0`**.
  - `useCommandAgreementSearch`: 220ms debounced real API search via `agreementsService.getAgreements` in real mode.
  - `useOrgAiEnabled`: Shows subtle green AI dot only when org AI is genuinely enabled.
- **[`usePermissions.ts`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/hooks/usePermissions.ts):** Single RBAC helper deriving permissions strictly from `user.role` in real mode (decoupled from `demoRole`).
- **[`theme.ts`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/lib/theme.ts):** `resolveTheme`, `getNextToggledTheme` (fixes `system` + OS dark toggle bug), `readStoredThemePreference`, `applyThemeToDocument`, `persistThemePreference`.

---

## 5. Migration Guidance (UI Phases 3–8)

1. Import shared primitives from `@/components/shared` instead of `@/components/demo/ui` on newly migrated screens.
2. Replace remaining `window.confirm()` calls with `ConfirmDialog` (note: `Detail.jsx` `Delete draft` was intentionally left intact for `e2e/workflows-agreements-docs.spec.ts:202` until UI Phase 6 updates both together).
3. Use `StatusBadge` for both agreement lifecycle and document/attachment scan states.
4. Keep shell/server-state query keys scoped by `userId` and `orgId` via `queryKeys`.
5. Never introduce inline `<script>` tags in `__root.tsx` (strict SSR CSP verified by `server-prod-csp.test.ts`).

---

## 6. Public Website, Auth & Onboarding Components (`UI Phase 3`)

Full architecture and route matrix: [`PUBLIC_WEBSITE_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/PUBLIC_WEBSITE_ARCHITECTURE.md).

- **`client/src/components/marketing/`:** `MarketingHeader`, `MarketingFooter`, `SectionHeading`, `ProductPreview`, `FeatureShowcase`, `WorkflowSection`, `AiWorkspaceSection`, `SecuritySection`, `SolutionsSection`, `FAQSection`, `FinalCTA`.
- **`client/src/components/auth/`:** `AuthLayout` (split-screen editorial desktop + single-column mobile with theme toggle), `AuthFormField`, `PasswordField` (inline visibility toggle inside input border).

---

## 7. Dashboard & Analytics Components (`UI Phase 4`)

Full architecture and data-source matrix: [`DASHBOARD_ANALYTICS_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/DASHBOARD_ANALYTICS_ARCHITECTURE.md), [`DASHBOARD_DATA_SOURCE_MATRIX.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/DASHBOARD_DATA_SOURCE_MATRIX.md).

- **`client/src/components/dashboard/`:** `MetricCard`, `ActivityTrendChart` (Recharts linear `AreaChart`), `StatusDistributionChart` (Recharts `PieChart` donut), `CategoryVolumeChart`, `NeedsAttentionPanel`, `RecentAgreementsPanel`, `UpcomingDeadlinesPanel`, `LatestActivityPanel`, `QuickActionsStrip`.
- **Shared hooks/helpers:** `useDashboardData.ts`, `analyticsHelpers.ts`, and unified user+org scoped `queryKeys.dashboard.stats` shared with `useSidebarAgreementsCount`.

---

## 8. Agreement Repository & Document Management (`UI Phase 5`)

Full docs: [`AGREEMENT_REPOSITORY_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/AGREEMENT_REPOSITORY_ARCHITECTURE.md), [`DOCUMENT_MANAGEMENT_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/DOCUMENT_MANAGEMENT_ARCHITECTURE.md), [`AGREEMENT_DOCUMENT_DATA_SOURCE_MATRIX.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/AGREEMENT_DOCUMENT_DATA_SOURCE_MATRIX.md).

- **`client/src/components/repository/`:** `StatusTabs`, `ActiveFilterChips`, `AgreementDataTable` + `AgreementRowMenu`, `FileTypeIcon`, `DocumentUploadDialog` (real XHR progress + cancel), `DocumentPreviewDialog` (safe `pdfjs-dist` canvas / `<pre>` / `<img>`, zero iframe/object/embed).
- **Shared hooks:** `useRepositoryData.ts` (`useAgreementsListQuery`, `useAgreementCategoriesQuery`, `useDocumentsLibraryQuery`, `useStorageUsageQuery`, `invalidateAgreementCaches`, `invalidateDocumentCaches`).
- **`SearchInput.tsx` update:** Added `[&::-webkit-search-cancel-button]:hidden` to avoid duplicate clear `×` buttons in WebKit/Chromium.

---

## 9. Agreement Workflow & Detail Components (`UI Phase 6`)

Full docs: [`AGREEMENT_WIZARD_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/AGREEMENT_WIZARD_ARCHITECTURE.md), [`AGREEMENT_DETAIL_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/AGREEMENT_DETAIL_ARCHITECTURE.md), [`AGREEMENT_WORKFLOW_DATA_SOURCE_MATRIX.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/AGREEMENT_WORKFLOW_DATA_SOURCE_MATRIX.md).

- **`client/src/components/workflow/`:** `WizardStepper` (responsive desktop stepper + mobile progress bar with jump-back), `DraftSaveIndicator` (`aria-live="polite"` save status pill), `AgreementDetailHeader`, `AgreementOverviewStrip`, `DetailTabs` (icon-backed scrollable `role="tablist"`).
- **Scoped query keys added:** `queryKeys.agreements.{detail,attachments,versions,integrity}(userId, orgId, agreementId)`.

---

## 10. External Signing Portal & Template Library (`UI Phase 7`)

Full docs: [`SIGNING_PORTAL_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/SIGNING_PORTAL_ARCHITECTURE.md), [`SIGNING_PORTAL_SECURITY_REVIEW.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/SIGNING_PORTAL_SECURITY_REVIEW.md), [`TEMPLATE_LIBRARY_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/TEMPLATE_LIBRARY_ARCHITECTURE.md), [`SIGNING_TEMPLATE_DATA_SOURCE_MATRIX.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/SIGNING_TEMPLATE_DATA_SOURCE_MATRIX.md).

- **`client/src/components/signing/`:** `SigningPortalLayout` (focused external shell with zero `/app/*` navigation), `SigningProgress`, `SigningSessionState` (`loading`, `access_code`, `waiting`, `expired`, `declined`, `rate_limited`, `network_error`, `invalid`), `ConsentConfirmation`, `SignatureCapture` (`Draw`, `Type`, `Upload`), `SigningCompletion` (strict executed-PDF gate).
- **`client/src/components/templates/`:** `TemplateCard`, `TemplatePreviewDialog` (real starter clauses + admin append-only clause form), `CategoryFormDialog`.
- **Scoped query keys added:** `queryKeys.templates.{all,categories,clauses}(userId, orgId, categoryId?)` (public signing session data intentionally stays component-local and never enters QueryClient or `localStorage`).

---

## 11. AI Workspace, Deadlines, Notifications, Team, Settings & Account (`UI Phase 8`)

Full docs: [`REMAINING_FEATURES_DATA_SOURCE_MATRIX.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/REMAINING_FEATURES_DATA_SOURCE_MATRIX.md), [`AI_WORKSPACE_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/AI_WORKSPACE_ARCHITECTURE.md), [`DEADLINES_NOTIFICATIONS_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/DEADLINES_NOTIFICATIONS_ARCHITECTURE.md), [`TEAM_SETTINGS_ACCOUNT_ARCHITECTURE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/TEAM_SETTINGS_ACCOUNT_ARCHITECTURE.md).

- **Dedicated pages:** `AI.jsx`, `Deadlines.tsx`, `Notifications.tsx`, `Team.tsx`, `Settings.jsx`, `Account.jsx`.
- **Detail error-state fix:** `Detail.jsx` now maps HTTP `404` (`Agreement not found`), `403` (`Access restricted`), `500+` (`Temporary server error`), and `0` (`Connection error`).
- **Scoped query keys added:** `queryKeys.ai`, `queryKeys.deadlines`, `queryKeys.notifications`, `queryKeys.team`, `queryKeys.account`.

---

## 12. Phase 9 Optimization, Refactoring & Hardening (`UI Phase 9`)

Full docs: [`FRONTEND_PERFORMANCE_BASELINE.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/FRONTEND_PERFORMANCE_BASELINE.md), [`FRONTEND_PERFORMANCE_COMPARISON.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/FRONTEND_PERFORMANCE_COMPARISON.md), [`FRONTEND_ARCHITECTURE_COMPLEXITY_AUDIT.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/FRONTEND_ARCHITECTURE_COMPLEXITY_AUDIT.md), [`FRONTEND_REFACTORING_REPORT.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/FRONTEND_REFACTORING_REPORT.md), [`FRONTEND_ACCESSIBILITY_AUDIT.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/FRONTEND_ACCESSIBILITY_AUDIT.md), [`FRONTEND_DEPENDENCY_AUDIT.md`](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/FRONTEND_DEPENDENCY_AUDIT.md).

- **New workflow modules:** `WizardConflictModal.tsx`, `DetailErrorState.tsx`, `wizardHelpers.ts`.
- **Legacy cleanup:** `Supporting.jsx` reduced `1,325` → `343` lines (`-74.1%`).
- **Hardening:** `noindex, nofollow` robots meta on private routes; defensive `Array.isArray(data)` guard in `StatusDistributionChart.tsx`; styled root `ErrorComponent` & `NotFoundComponent`; ESLint ignores `coverage/` (`9` → `6` warnings).
