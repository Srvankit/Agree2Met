# Agree2Met RC-3 Wave 4 — Mobile Performance Root-Cause Analysis

**Scope:** `/app/documents` CLS instability, `/` mobile TBT variability, and authenticated mobile LCP waterfall.

---

## 1. `/app/documents` Mobile CLS (`0.1800 → 0.0004`, RESOLVED)

Raw `layout-shifts` evidence across all 4 cold-cache Lighthouse runs proved **exact culprit**:
- `lh-auth-before-cold`: `section.overflow-hidden` shifted **`0.1800`** (`top: 522`, cause: `jetbrains-mono-latin-400-normal.woff2` loaded).
- `lh-auth-after-cold`: `0.0000` (font arrived prior to paint).
- `lh-auth-wave2-cold`: `div.flex` (toolbar) shifted **`0.0650`** (`top: 376`, cause: `jetbrains-mono-latin-400-normal.woff2` loaded).
- `lh-auth-wave3-cold`: `section.overflow-hidden` shifted **`0.1800`** (`top: 522`, cause: `jetbrains-mono-latin-400-normal.woff2` loaded).

**Root cause (double mechanism in `Documents.tsx`):**
1. `{isReal && usage && (...)}` omitted the Storage Quota Card while `storageQuery` loaded, popping `~92px` above the toolbar & list on arrival.
2. `flex-wrap` + `font-mono` quota text wrapped from 1 line to 2 lines on `375–412px` mobile viewports when `jetbrains-mono` swapped in over narrower system monospace.

**Fix (`e583223`):**
- Always reserve `<section aria-label="Organization storage usage" className="min-h-[92px] sm:min-h-[70px] ...">` with matching `Skeleton` while `storageQuery.isLoading`.
- Stack label & summary deterministically on mobile (`flex-col sm:flex-row`) with `min-h-[32px] leading-4 sm:min-h-[20px] sm:leading-5`.
- Result: **`0.1800 → 0.0004` (`-99.8%`)** on mobile and **`0.0045 → 0.0001`** on desktop!

---

## 2. Landing `/` Mobile TBT & LCP Variability

Cross-run analysis of Wave 2 (`lh-wave2`, `lh-wave2b`) and Wave 3 (`lh-wave3`) separated **two distinct causes**:

### A. Host Measurement Noise (Windows Dev Machine, `7.73 GB` RAM, `0.96 GB` Free)
- `other` / `Unattributable` long tasks swung between **`446 ms`** (Score `80`, TBT `247 ms`) and **`2,625 ms`** (Score `49`, TBT `2,503 ms`).

### B. Confirmed Real Application Overhead (Addressed in Wave 4 `6b2eff3`)
| Overhead | Wave 3 Evidence | Wave 4 Fix | Result |
| --- | --- | --- | --- |
| Extra `jetbrains-mono-latin-500-normal.woff2` (`21.8 kB`) | Loaded solely for 4 `font-mono font-medium` eyebrows | Changed to `font-normal` | **Fonts `3 / 89.8 → 2 / 68.3 kB` (`-21.5 kB`)** |
| Late `Inter Variable` discovery (`t = 105–153 ms`) | CSS discovered font after HTML parse | Dynamic `Link: <inter-...woff2>; rel=preload; as=font; crossorigin` header | Unlocked `r2: 902 ms` (`/login`), `r3: 1,097 ms` (`/sign`), `906 ms` (`/app/documents`) |
| Offscreen `styleLayout` (`418–1,003 ms`) | All 8 marketing sections laid out eagerly | `[content-visibility:auto] [contain-intrinsic-size:auto_*px]` on below-the-fold sections (100% SSR HTML preserved) | Median `/` TBT **`863 → 294 ms` (`-65.9%`!)**, `r3: 150 ms` |
| Redundant GPU blurs | `blur-2xl` on soft radial gradients + unscrolled `backdrop-blur-sm` | Removed `blur-2xl` & unscrolled blur | Cleaner initial hero paint on 4× CPU mobile |

---

## 3. Authenticated Mobile LCP (`2.9–5.3s` Under Cold-Cache 4× CPU + Slow 4G)

- **Why `FCP = 905–909 ms` while `LCP = 4.5–5.3s` on cold-cache:**
  - Authenticated routes are intentionally `ssr: false` (`app.tsx:5`) with the Wave 3 `hydrated` mount guard.
  - Sequence: HTML + `index-*.js` (`85.5 kB` br) → React mount → `hydrated=true` → lazy `Shell-*.js` (`23.0 kB` br) + route chunk (`Dashboard`, `Agreements`, `Detail`) → `/auth/me` + initial data GETs → LCP text paints.
- **Why Wave 4 stops here (risk vs reward):**
  - Moving further would require either removing `WorkspaceProvider` auth checks off the shell (security/UX risk) or introducing new backend aggregation endpoints (explicitly out of scope without owner approval) or server-side authenticated rendering (major architectural rewrite).
  - Recommended next verification step is **Linux CI runner benchmarking** ([RC3_LINUX_BENCHMARK_PLAN.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_LINUX_BENCHMARK_PLAN.md)) before approving any further optimization or performance exception.
