# Agree2Met — Dashboard & Analytics Architecture (UI Phase 4)

## 1. Module Structure

- **Pages:**
  - [`client/src/pages/Dashboard.tsx`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Dashboard.tsx) — Authenticated workspace overview (replaces legacy `Dashboard.jsx`). Preserves `<h1>Good morning, {name}</h1>` and `Total agreements` E2E contracts.
  - [`client/src/pages/Analytics.tsx`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Analytics.tsx) — Dedicated agreement intelligence workspace routed directly by `WorkspacePage.jsx` for `page === 'analytics'` (decoupled from the legacy `Supporting.jsx` monolith).
- **Reusable Widgets (`client/src/components/dashboard/`):**
  - `MetricCard.tsx` — KPI card with tooltip definition, tabular numerals, optional server delta badge, skeleton loading, and `— Unavailable` error rendering.
  - `ActivityTrendChart.tsx` — Recharts `AreaChart` (`type="linear"`, `isAnimationActive={false}`) with zero-filled series, `<details>` accessible data table, and `inert` decorative SVG container.
  - `StatusDistributionChart.tsx` — Recharts `PieChart` donut with reconciled total, exact `StatusBadge` colors, accessible `<figcaption className="sr-only">` + text legend + `<details>` data table, and `inert` decorative SVG container.
  - `CategoryVolumeChart.tsx` — Horizontal volume bars with optional recorded payment-term totals.
  - `NeedsAttentionPanel.tsx` — Organization-level queues (awaiting signatures, expiring ≤ 7 days, expired); shows honest unavailable notice when either backing endpoint errors.
  - `RecentAgreementsPanel.tsx` — Responsive table (desktop) + cards (mobile) with `StatusBadge`, `AvatarGroup`, signer progress (`completed/total`), and `createdAt`.
  - `UpcomingDeadlinesPanel.tsx` — Relative/absolute deadline cards with overdue/urgent tone highlights.
  - `LatestActivityPanel.tsx` — Timeline feed with `UserAvatar` and permission-safe summaries.
  - `QuickActionsStrip.tsx` — Balanced `3×2` grid gated by `usePermissions()` (`canWrite`, `canManage`).
- **Query & Helper Layer:**
  - [`client/src/lib/queryKeys.ts`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/lib/queryKeys.ts) — All `dashboard` and `analytics` keys scoped strictly by `(userId, orgId)`.
  - [`client/src/hooks/useDashboardData.ts`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/hooks/useDashboardData.ts) — Independent per-widget TanStack Query hooks (no hardcoded `retry` override, letting `QueryClient` policy govern retries uniformly).
  - [`client/src/lib/analyticsHelpers.ts`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/lib/analyticsHelpers.ts) — Pure range-query builders, period/duration/currency/relative-day formatters, and demo-mode-only aggregators.

## 2. Cache Sharing & Tenant Isolation

- `useSidebarAgreementsCount` (`useShellData.ts`) and `useDashboardStatsQuery` (`useDashboardData.ts`) share the exact same authoritative query key: **`['dashboard', userId, orgId, 'stats']`** (with `select` on the sidebar hook). Opening the dashboard triggers **1** `/dashboard/stats` request instead of 2 duplicate requests.
- Switching organizations changes `orgId` in every key immediately, preventing stale responses from one organization from bleeding into another.
- Logout clears sensitive query caches via existing `Workspace.jsx` hygiene.

## 3. Accessibility Decisions

- Both Recharts decorative SVG containers wrap `<ResponsiveContainer>` inside `<div aria-hidden="true" inert>`, preventing Recharts v2's internal `role="img"` pie slices and focusable groups from triggering WCAG `svg-img-alt` or `aria-hidden-focus` violations while keeping complete screen-reader data in `<figcaption className="sr-only">`, visible text legends, and expandable `<details>` data tables.
- Fixed two Phase 2 `label-content-name-mismatch` violations inherited from `AppShell`:
  - `AccountMenu.tsx`: omitted redundant `aria-label="Account menu"` when expanded (`collapsed ? { 'aria-label': ... } : {}`).
  - `AppShell.tsx`: replaced `aria-label="Search workspace"` + `hidden sm:inline` with `sr-only sm:not-sr-only` so desktop accessible name matches visible text identically while mobile icon-only trigger stays labelled.
