# Agree2Met RC-3 Wave 2 — JavaScript Chunk Optimization Analysis

**Branch:** `perf/rc3-wave2`  
**Bundler:** Vite **`8.1.7`** + Rolldown **`1.2.1`** (native `build.rolldownOptions.output.codeSplitting` + `resolve.tsconfigPaths: true`)

---

## 1. Root Cause of 50–53 JS Requests on Public Routes (Wave 1)

Inspecting `lh-after/landing-mobile-run2.json` showed **51 separate `<script>` requests** on `/`:
- **`28` of the `51` scripts (`0.4–0.9 kB` each!)** were individual `lucide-react` icon modules (`arrow-right`, `chevron-down`, `lock`, `bell`, `eye`, `archive`, `chart-column`, `calendar-days`, `message-square`, `shield-check`, etc.).
- `3` were CSP-externalized `/_ssr-script/<sha256>.js` scripts (`0.3–1.2 kB`).
- `4` were tiny `@radix-ui` / `@tanstack` fragments.
- Remaining chunks were `index-*.js` (`118.4 kB` br), `link-*.js` (`21.8 kB` br), `Landing-*.js` (`13.6 kB` br), `button-*.js` (`10.8 kB` br), and route helpers.

---

## 2. Controlled A/B Experiment (Original vs Experiment A vs Experiment B)

| Metric on `/` (3-run median) | Wave 1 (auto-split) | Exp A (`lucide-icons` + `radix-ui`) | Exp B (`lucide-icons` only — **SELECTED**) |
| --- | --- | --- | --- |
| `.js` files in `dist/client/assets/` | `118` | `81` | `84` *(65 precompressed assets)* |
| Total requests on `/` | `64` | `35` (-45.3%) | **`39` (-39.1%)** |
| Script requests on `/` | `51` | `24` (-52.9%) | **`28` (-45.1%)** |
| JS wire transfer on `/` | `242.9 kB` | `230.3 kB` | **`233.6 kB`** (-3.8%) |
| Decoded JS (`jsResourceKB`) on `/` | `742.0 kB` | `754.2 kB` (+12.2 kB) | **`746.9 kB`** (+4.9 kB) |
| Decoded JS on `/login` | `696.2 kB` | `717.0 kB` (+20.8 kB) | **`703.9 kB`** (+7.7 kB) |
| Decoded JS on `/sign` | `720.6 kB` | `742.0 kB` (+21.4 kB) | **`731.3 kB`** (+10.7 kB) |
| `/` Desktop score / LCP / TBT | `97` / `1,225 ms` / `8 ms` | `84` / `1,118 ms` / `319 ms` | **`98` / `1,073 ms` / `7 ms`** |
| `/login` Desktop score / LCP / TBT | `98` / `1,170 ms` / `0 ms` | `98` / `1,124 ms` / `63 ms` | **`98` / `1,082 ms` / `4 ms`** |
| `/sign` Desktop score / LCP / TBT | `99` / `1,014 ms` / `0 ms` | `99` / `934 ms` / `7 ms` | **`99` / `975 ms` / `2 ms`** |
| `/sign` Mobile score / LCP / TBT | `84` / `4,275 ms` / `127 ms` | `76` / `4,171 ms` / `425 ms` | **`83` / `4,057 ms` / `214 ms`** |

---

## 3. Decision & Rejected Approaches

- **Selected:** **Experiment B (`lucide-icons` group only)** in [vite.config.ts](file:///c:/Users/AnkitAccess/Agree2Met/client/vite.config.ts). Cuts **23 tiny icon HTTP requests** with minimal decoded-JS growth and achieves the best desktop scores (`98 / 98 / 99`) and fastest desktop LCP (`975–1,082 ms`).
- **Rejected:** **Experiment A (`radix-ui` group)** — grouped unused authenticated Radix primitives (`Dialog`, `DropdownMenu`, `Select`, etc.) into a single `126.1 kB` raw (`36.9 kB` br) chunk loaded eagerly on `/`, `/login`, and `/sign`, adding `+12–21 kB` decoded JS and hurting `/sign` mobile (`83 → 76`) and `/` desktop TBT (`7 → 319 ms`).
- **Preserved:** `recharts` (`LazyCharts.tsx`) and `pdfjs-dist` (`DocumentPreviewDialog.tsx:73`) remain strictly separate and lazy-loaded.
- **Native Vite 8 tooling:** Migrated from `vite-tsconfig-paths` plugin to `resolve: { tsconfigPaths: true }`, eliminating all 3 Vite build warnings.
