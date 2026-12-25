# Agree2Met RC-3 — Final Route-Level Performance Budgets

**Enforced deterministically by:** [check-perf-budgets.mjs](file:///c:/Users/AnkitAccess/Agree2Met/client/scripts/check-perf-budgets.mjs) & [wave4-perf-budgets.test.ts](file:///c:/Users/AnkitAccess/Agree2Met/client/src/test/wave4-perf-budgets.test.ts) (no hardcoded asset hashes!).

---

## 1. Deterministic Build & Dependency Budgets (CI-Safe, Zero Flake)

| Budget Check | Threshold | Wave 4 Actual | Status |
| --- | --- | --- | --- |
| Eager `index-*.js` raw | `<= 310 kB` | **`289.7 kB`** | **PASS** |
| Eager `index-*.js` Brotli | `<= 95 kB` | **`85.5 kB`** | **PASS** |
| Split `Shell-*.js` raw | `<= 100 kB` | **`83.8 kB`** | **PASS** |
| Split `Shell-*.js` Brotli | `<= 30 kB` | **`23.0 kB`** | **PASS** |
| Global `styles-*.css` raw | `<= 130 kB` | **`117.3 kB`** | **PASS** |
| Global `styles-*.css` Brotli | `<= 22 kB` | **`17.2 kB`** | **PASS** |
| Legacy `.woff` files in `dist/assets` | `0` | **`0`** | **PASS** |
| `Source Serif 4` in global CSS | Forbidden | **Not present** | **PASS** |
| `recharts` / `pdfjs-dist` / `CommandPalette` in `index-*.js` | Forbidden | **Not present** | **PASS** |
| `recharts` / `pdfjs-dist` in `Landing` / `Auth` / `Signing` chunks | Forbidden | **Not present** | **PASS** |
| Primary `inter-latin-wght-normal-*.woff2` present | Required | **Present** | **PASS** |
| Precompressed `.br` sidecars | `>= 20` | **`74`** | **PASS** |

---

## 2. Environment-Sensitive Route Budgets (Benchmarked via Lighthouse)

| Route | Wire JS Budget | W4 Wire JS | Fonts Budget | W4 Fonts | API Reqs Budget | W4 API Reqs | CLS Budget | W4 CLS (Mob / Desk) | Desktop Score Budget | W4 Desktop Score |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | `<= 220 kB` | `200.2 kB` | `<= 75 kB` | `68.3 kB` | `<= 2` | `2` | `<= 0.05` | `0 / 0` | `>= 95` | **`99`** |
| `/login` | `<= 180 kB` | `155.8 kB` | `<= 55 kB` | `47.4 kB` | `<= 3` | `3` | `<= 0.05` | `0 / 0` | `>= 95` | **`99`** |
| `/sign` | `<= 200 kB` | `182.4 kB` | `<= 55 kB` | `47.4 kB` | `<= 1` | `1` | `<= 0.05` | `0.0002 / 0` | `>= 95` | **`100`** |
| `/app` | `<= 360 kB` | `349.1 kB` | `<= 95 kB` | `89.8 kB` | `<= 18` | `16` | `<= 0.05` | `0.0001 / 0.0007` | `>= 95` | **`98`** |
| `/app/agreements` | `<= 270 kB` | `255.9 kB` | `<= 95 kB` | `68.3–89.8 kB` | `<= 14` | `12` | `<= 0.05` | `0 / 0.0018` | `>= 95` | **`100`** |
| `/app/new` | `<= 260 kB` | `243.8 kB` | `<= 140 kB` | `131.1 kB` | `<= 12` | `10` | `<= 0.05` | `0.0001 / 0.0004` | `>= 95` | **`100`** |
| `/app/agreements/:id` | `<= 270 kB` | `253.6 kB` | `<= 95 kB` | `89.8 kB` | **`<= 14`** | **`12`** | `<= 0.05` | `0.0001 / 0` | `>= 95` | **`99`** |
| `/app/documents` | `<= 270 kB` | `253.5 kB` | `<= 95 kB` | `68.3–89.8 kB` | `<= 14` | `12` | **`<= 0.05`** | **`0.0004 / 0.0001`** | `>= 95` | **`98`** |
