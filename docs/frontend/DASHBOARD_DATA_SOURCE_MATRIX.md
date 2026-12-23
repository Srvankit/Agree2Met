# Agree2Met — Dashboard & Analytics Data-Source Matrix (UI Phase 4)

Every widget on [`Dashboard.tsx`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Dashboard.tsx) and [`Analytics.tsx`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Analytics.tsx) maps directly to verified backend SQL/Prisma endpoints inspected under `server/src/services/` (zero backend code modified in Phase 4).

---

## 1. Dashboard Widgets (`/app`)

| Widget / Metric | Real-Mode Endpoint | Exact Source Fields | Query Key (`queryKeys.ts`) | Demo-Mode Source | Error Behavior |
|---|---|---|---|---|---|
| **Total agreements** KPI | `GET /dashboard/stats` | `total`, `deltas.total` (current vs prior month SQL) | `['dashboard', userId, orgId, 'stats']` *(shared with Sidebar badge!)* | `mockStats(demoAgreements).total` | Renders `—` + `Unavailable` (no fake `0`) |
| **Drafts** KPI | `GET /analytics/overview` | `statusDistribution[status='DRAFT'].count` | `['analytics', userId, orgId, 'overview', ...]` | `extractDraftCount(demoStatusDist)` | Renders `—` + `Unavailable` |
| **In progress** KPI | `GET /dashboard/stats` | `running` (`SENT`, `AWAITING_SIGNATURES`, `PARTIALLY_SIGNED`), `deltas.running` | Shared `dashboard.stats` | `mockStats.running` | Renders `—` + `Unavailable` |
| **Awaiting signature** KPI | `GET /dashboard/stats` | `pendingSignatures` (`AWAITING_SIGNATURES`), `deltas.pendingSignatures` | Shared `dashboard.stats` | `mockStats.pending` | Renders `—` + `Unavailable` |
| **Completed** KPI | `GET /dashboard/stats` | `completed`, `completionRate` = `completed / (completed + rejected + cancelled + expired)` | Shared `dashboard.stats` | `mockStats.completed`, `rate` | Renders `—` + `Unavailable` |
| **Expired** KPI | `GET /dashboard/stats` | `expired` | Shared `dashboard.stats` | `mockStats.expired` | Renders `—` + `Unavailable` |
| **Agreement activity** chart | `GET /analytics/overview?from&to&granularity&timezone` | `timeSeries[].{period, created, completed}` (zero-filled via `generate_series`) | `analytics.overview` | `buildDemoTimeSeries(demoAgreements, rangeKey)` | Widget-level `ErrorState` + Retry |
| **Lifecycle distribution** donut | `GET /analytics/overview` | `statusDistribution[].{status, count, percentage}` | `analytics.overview` | `buildDemoStatusDistribution(demoAgreements)` | Widget-level `ErrorState` + Retry |
| **Needs your attention** | `GET /dashboard/stats` + `GET /dashboard/deadlines?days=30` | `pendingSignatures`, `expired`, count of deadlines where `daysRemaining <= 7` | `dashboard.stats` + `dashboard.deadlines(30)` | Demo counts | If **either** source errors, shows *"Attention counts are temporarily unavailable"* (never false *"All caught up"*) |
| **Recent agreements** table | `GET /dashboard/recent?limit=6` | `id`, `referenceNumber`, `title`, `status`, `category.name`, `parties[]`, `totalSignersCount`, `completedSignersCount`, `createdAt`, `expirationDate` | `dashboard.recent(6)` | `demoAgreements.slice(0, 6)` | Widget-level `ErrorState` + Retry (NO `$25,000` / `'2026-12-31'` fakes) |
| **Upcoming deadlines** | `GET /dashboard/deadlines?days=30` | `id`, `referenceNumber`, `title`, `status`, `expirationDate`, `categoryName`, `daysRemaining` | `dashboard.deadlines(30)` | Demo active agreements | Widget-level `ErrorState` + Retry |
| **Latest activity** feed | `GET /dashboard/activity?page=1&limit=6` | `data[].{id, action, summary, actor, createdAt}` | `dashboard.activity(6)` | `data.notifications.slice(0, 5)` | Widget-level `ErrorState` + Retry |
| **Agreements by category** | `GET /analytics/overview` | `categoryDistribution[].{categoryId, categoryName, count, totalValue}` | `analytics.overview` | `buildDemoCategoryDistribution` | Widget-level `ErrorState` + Retry |
| **Export report** | `GET /analytics/export.csv?from&to` | CSV blob with formula-injection escaping (`=`, `+`, `-`, `@`) | Imperative action | Local summary CSV blob | Toast error notification |

---

## 2. Analytics Intelligence Page (`/app/analytics`)

| Section | Real-Mode Endpoint | Exact Source Fields | Notes / Honesty Guard |
|---|---|---|---|
| **Total agreements** | `GET /analytics/overview` | `summary.totalCreated` | Non-archived created within selected range |
| **Completion rate** | `GET /analytics/overview` | `summary.completionRate` | `completed / (completed + rejected + cancelled + expired)` |
| **Completed** | `GET /analytics/overview` | `summary.totalCompleted` | Fully executed agreements in range |
| **Avg turnaround** | `GET /analytics/overview` | `turnaroundMetrics.avgTurnaroundHours` | Shows `—` in demo mode (removed fake `32.5h`) and when `completed === 0` |
| **Contract value** | `GET /analytics/overview` | `summary.totalValue` | Labelled *"Payment terms sum (USD)"* — **not** recognized revenue (removed fake `total * 15000`) |
| **Volume over time** | `GET /analytics/overview` | `timeSeries[]` | Linear `AreaChart` (no smoothing); supports `7d`/`30d`/`90d`/`12m` & `day`/`week`/`month` |
| **Lifecycle distribution** | `GET /analytics/overview` | `statusDistribution[]` | Reconciles total strictly with sum of non-zero slices + `<details>` data table |
| **Category breakdown** | `GET /analytics/overview` | `categoryDistribution[]` | Shows counts + recorded payment terms per category |
| **Turnaround timing** | `GET /analytics/overview` | `avg`, `median`, `min`, `max` (`turnaroundMetrics`) | PostgreSQL `PERCENTILE_CONT(0.5)`; demo mode omits synthetic figures |
| **Signer response time** | `GET /analytics/overview` | `signerMetrics.avgSignerResponseHours` | Mean hours from `agreement.created_at` to `party.signed_at` |
| **Export CSV** | `GET /analytics/export.csv?from&to` | Formula-escaped CSV | Passes selected `from`/`to` range |

---

## 3. Defects Discovered & Resolved from Legacy Code

1. **`Dashboard.jsx:199–200`:** Hardcoded `value: 25000` and `deadline: '2026-12-31'` in real mode → **removed**.
2. **`Dashboard.jsx:203`:** Fell back to demo `all.slice(0, 5)` when `realRecent.length === 0` → **removed**.
3. **`Dashboard.jsx:276, 290, 396`:** Passed demo `rows` into `ActivityChart`, `StatusDonut`, and `CategoryBars` even in real mode → **replaced with real `analyticsService.getOverview`**.
4. **`Dashboard.jsx:171`:** Single `Promise.all` caused one failed endpoint to break the entire dashboard → **replaced with per-widget independent TanStack Query hooks**.
5. **`Supporting.jsx:1046–1047`:** Hardcoded `32.5h` and `metric.total * 15000` fallbacks, ignored date filter in API calls, and swallowed fetch errors with `console.warn` → **replaced with dedicated `Analytics.tsx`**.
6. **`Dashboard.tsx` (caught visually in `15-dashboard-error-state.png`):** `NeedsAttentionPanel` error condition used `&&` instead of `||`, causing a false green *"All caught up"* when `/dashboard/stats` returned HTTP 500 → **fixed to `statsError || (isRealDashboard && deadlinesQuery.isError)`**.

---

## 4. Verified Backend Capability Gaps (No Backend Edits in Phase 4)

- `GET /dashboard/stats` does not return `draft`, `rejected`, or `cancelled` counts individually (Phase 4 reads `draft` strictly from `analyticsService.getOverview().statusDistribution`).
- `GET /dashboard/recent` does not include `updatedAt` or `totalAmount` fields (UI accurately labels the timestamp column **`Created`** instead of mislabelling it *Last updated*).
- `GET /dashboard/deadlines` filters strictly `>= CURRENT_DATE` (overdue active agreements are not returned separately by `/dashboard/deadlines`).
- **Existing Release Blocker (Unchanged):** Potential tenant-isolation gap in `getCategoryTemplateClauses(categoryId)` remains untouched in `server/`.
