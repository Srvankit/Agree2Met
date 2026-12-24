# Agree2Met — Frontend Performance Comparison (UI Phase 9)

> **Methodology:** Identical Vite v8.1.7 real-mode production build (`VITE_APP_MODE=real NODE_ENV=production`) on Windows 11, comparing baseline commit `a770431` (Phase 8) vs post-Phase 9 optimization. Lab Web Vitals collected via Chromium `PerformanceObserver` against live `:5173 → :5000` (not field INP / CrUX data).

---

## 1. Production Bundle & Build Comparison

| Metric | Baseline (`a770431`) | Post-Phase 9 | Delta | Explanation |
|---|---:|---:|---:|---|
| Total JS (all chunks incl. lazy) | `2,034.8 KB` | `2,036.7 KB` | `+1.9 KB` (`+0.09%`) | Typed extractions (`WizardConflictModal`, `DetailErrorState`, `wizardHelpers`) + styled root `ErrorComponent`. `Supporting.jsx` was already tree-shaken from real routes. |
| Total CSS | `170.4 KB` | `170.4 KB` | `0.0 KB` | Unchanged; zero duplicate token systems introduced. |
| Total WOFF2 Fonts | `583.0 KB` | `583.0 KB` | `0.0 KB` | Self-hosted `Inter Variable`, `Source Serif 4`, `JetBrains Mono` (zero external font CDNs). |
| Largest Lazy Chunks | `pdf` `434.5 KB`, `CategoryVolumeChart` `424.1 KB` | `pdf` `434.5 KB`, `CategoryVolumeChart` `424.1 KB` | `0.0 KB` | Confirmed properly route/dialog lazy-loaded (never in eager initial bundle). |
| Initial Bundle (`index-*.js`) | `416.0 KB` | `417.3 KB` | `+1.3 KB` | Styled root `ErrorComponent` & `NotFoundComponent`. |
| ESLint Warnings | **9** | **6** | **`-3` (`-33%`)** | Added `"coverage"` to `client/eslint.config.js` `ignores` (zero rules disabled). |
| Legacy `Supporting.jsx` LOC | `1,325` | `343` | **`-982` (`-74.1%`)** | Removed dead unreachable `templates`/`deadlines`/`notifications`/`team`/`analytics` legacy JSX + unused `Charts` demo imports. |

---

## 2. Live Lab Web Vitals (`:5173 → real Express :5000`)

| Route | TTFB | FCP | LCP | CLS | Resources | Transferred |
|---|---:|---:|---:|---:|---:|---:|
| `LIVE /` *(first cold Vite dev compile)* | `4,118 ms` | `5,600 ms` | `5,600 ms` | **`0.0266`** | `250` | `13,869.5 KB` *(unbundled dev)* |
| `LIVE /login` *(warm)* | **`167 ms`** | **`664 ms`** | **`664 ms`** | **`0.0139`** | `249` | `1,147.7 KB` *(unbundled dev)* |
| `LIVE /sign/invalid` *(warm, real 404)* | **`207 ms`** | **`260 ms`** | **`600 ms`** | **`0.0001`** | `250` | `337.3 KB` *(unbundled dev)* |

> **Honest note:** Measurements above ran against Vite **dev** server (`:5173`) to match backend `CLIENT_URL` CORS/CSRF policy directly; dev server serves unbundled ES modules (hence ~250 module requests & cold-compile TTFB on the very first route). Production bundle transfer sizes are substantially smaller. **Lighthouse CLI is not installed**, so Lighthouse numeric scores are **not fabricated**. Field INP is unavailable in lab runs.

---

## 3. Recommended Phase 10 Performance Budgets

- `index-*.js` (uncompressed): ≤ `450 KB`
- `styles-*.css` (uncompressed): ≤ `160 KB`
- Route-specific lazy chunks: ≤ `120 KB` (excl. `pdf.js` & `recharts`)
- Lab CLS (all routes): ≤ `0.10` (currently `0.0001`–`0.0266`)
