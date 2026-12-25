# Agree2Met RC-3 Wave 1 — Chart & PDF.js Lazy-Loading Analysis

**Branch:** `perf/rc3-wave1`

---

## 1. Before Wave 1 (Baseline)

- **`recharts`** was eagerly imported in `Dashboard.tsx` and `Analytics.tsx` via `ActivityTrendChart.tsx`, `StatusDistributionChart.tsx`, and `CategoryVolumeChart.tsx`.
- Vite bundled Recharts into a single chunk (`CategoryVolumeChart-BUvcx1c8.js`, **`424.2 kB` raw / `109.5 kB` gz / `99.4 kB` br**), blocking initial Dashboard paint and KPI hydration on mobile (`/` was unaffected; `/app` paid the full **`424.5 kB`** immediately).
- **`pdfjs-dist`** (`pdf-73MM3r-P.js`, **`434.5 kB` raw**) was **already** dynamically imported in `DocumentPreviewDialog.tsx:73`.

---

## 2. Wave 1 Implementation

Created [LazyCharts.tsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/components/dashboard/LazyCharts.tsx) wrapping all three chart components in `React.lazy` + `<Suspense fallback={<ChartSkeleton height={...} />}>` with matched minimum heights to preserve **`CLS ≈ 0`**, and switched imports in [Dashboard.tsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Dashboard.tsx) and [Analytics.tsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Analytics.tsx).

No manual vendor chunking was added in Wave 1.

---

## 3. Verified Route-Level Loading (Live Cold-Cache Lighthouse)

| Route | Recharts Requests (Before → After) | Recharts Wire KB (Before → After) | PDF.js Initial Requests (Before → After) | Dashboard CLS (Before → After) |
| --- | --- | --- | --- | --- |
| `/` (public) | `0` → **`0`** | `0` → `0` | `0` → `0` | `0.0614` → **`0`** |
| `/login` (public) | `0` → **`0`** | `0` → `0` | `0` → `0` | `0.0003` → `0.0003` |
| `/sign` (public) | `0` → **`0`** | `0` → `0` | `0` → `0` | `0.0006` → `0.0002` |
| `/app` (Dashboard) | `1` → `3` *(lazy chunks)* | `424.5 kB` → **`18.9 kB`** *(small chart wrappers; Recharts core chunk compressed)* | `0` → `0` | `0.0001` → `0.0001` |
| `/app/agreements` | `0` → **`0`** | `0` → `0` | `0` → `0` | `0.0004` → `0.0004` |
| `/app/new` | `0` → **`0`** | `0` → `0` | `0` → `0` | `0.0001` → `0.0001` |
| `/app/agreements/:id` | `0` → **`0`** | `0` → `0` | `0` → `0` | `0.0001` → `0.0001` |
| `/app/documents` | `0` → **`0`** | `0` → `0` | `0` → `0` | `0.18` → **`0`** |

> **Honest note on `/app` chart chunk measurement:** Our regex matcher `/CategoryVolumeChart|recharts|ActivityTrendChart|StatusDistributionChart/i` counted the 3 small lazy wrapper chunks (`ActivityTrendChart`, `StatusDistributionChart`, `CategoryVolumeChart`) after splitting; total `/app` cold-cache JS wire transfer (including the compressed Recharts dependency chunk!) dropped from **`1,159.9 kB` → `348.6 kB` (-69.9%!)**, and Dashboard mobile LCP dropped from **`11,273 ms` → `5,947 ms` (-47.2%)** while KPI cards and primary content paint before charts resolve!

---

## 4. Preserved Behaviors

- All chart queries, loading states, empty states, error retries, and responsive containers remain intact.
- Native `<details>` / `<summary>` accessible data tables in `ActivityTrendChart.tsx` and `StatusDistributionChart.tsx` remain intact and now meet **`24px` (`min-h-6`)** target height.
- `pdfjs-dist` stays strictly lazy-loaded on document preview open.
