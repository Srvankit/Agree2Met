# Agree2Met — Frontend Performance Baseline (UI Phase 9)

> **Environment:** Windows 11, Vite v8.1.7 (`VITE_APP_MODE=real NODE_ENV=production`), baseline commit `a770431` (end of UI Phase 8).  
> **Build Duration (baseline):** `1.79s` (`2,548` transformed modules).  
> **Note:** Asset totals below are exact uncompressed on-disk build measurements from `client/dist/client/assets/`. No benchmark results are invented.

---

## 1. Bundle Totals (Baseline — `client/dist/client/assets/`)

| Category | Total Uncompressed Size | Notes |
|---|---:|---|
| JavaScript (all chunks incl. lazy) | **2,034.8 KB** | Includes lazy `pdf.js` (`434.5 KB`) + lazy Recharts (`424.1 KB`) |
| CSS (all stylesheets) | **170.4 KB** | Primary bundle `styles-Cu4yzHAH.css`: `145.3 KB` |
| WOFF2 Self-Hosted Fonts | **583.0 KB** | Inter Variable, Source Serif 4, JetBrains Mono (all subsets) |

---

## 2. Top 20 Largest Production Assets (Baseline)

| Asset | Uncompressed Size | Loading Strategy |
|---|---:|---|
| `pdf-73MM3r-P.js` | `434.5 KB` | Lazy (loaded only on PDF preview open) |
| `CategoryVolumeChart-S6PScUK-.js` | `424.1 KB` | Lazy (Recharts — Dashboard / Analytics only) |
| `index-CjHhnXhW.js` | `416.0 KB` | Eager initial app bundle |
| `styles-Cu4yzHAH.css` | `145.3 KB` | Eager global stylesheet |
| `inter-latin-ext-wght-normal-DO1Apj_S.woff2` | `83.1 KB` | Loaded only when latin-ext glyphs used |
| `app.agreements._id-CYXnqz8b.js` | `62.2 KB` | Route-split (`/app/agreements/:id`) |
| `link-Bxf6kQe4.js` | `62.0 KB` | Shared router/link bundle |
| `Landing-NlXhht7g.js` | `54.2 KB` | Route-split (`/`) |
| `inter-latin-wght-normal-Dx4kXJAl.woff2` | `47.1 KB` | Primary UI font (latin subset) |
| `Signing-BPzfw0IZ.js` | `43.2 KB` | Route-split (`/sign`, `/sign/$token`) |
| `app.new-BlhMq9n3.js` | `34.0 KB` | Route-split (`/app/new`) |
| `button-CK5_fmXF.js` | `33.7 KB` | Shared UI primitive chunk |
| `Agreements-DJ8HlHM4.js` | `33.0 KB` | Route-split (`/app/agreements`, `/app/archive`) |
| `Documents-B83A8unz.js` | `31.7 KB` | Route-split (`/app/documents`) |
| `Dashboard-PQomtsHz.js` | `30.6 KB` | Route-split (`/app`) |
| `jetbrains-mono-latin-500-normal-CJOVTJB7.woff` | `27.5 KB` | Legacy WOFF fallback |
| `jetbrains-mono-latin-400-normal-6-qcROiO.woff` | `26.9 KB` | Legacy WOFF fallback |
| `dist-OEQs346n.js` | `25.7 KB` | Shared dependency chunk |
| `inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2` | `25.4 KB` | Unused unless Cyrillic glyphs rendered |
| `source-serif-4-latin-700-normal-C30JPKlG.woff` | `25.2 KB` | Legacy WOFF fallback |

---

## 3. Initial Optimization Opportunities Identified

1. **Dead legacy code in `Supporting.jsx` (`1,325` lines):** Retains unreachable `templates`, `deadlines`, `notifications`, `team`, and `analytics` branches (incl. legacy demo `Charts` imports). Only `documents` is still referenced by `phase10-documents-integrity.test.tsx`.
2. **ESLint ignores gap:** `client/eslint.config.js` omitted `"coverage"`, producing 3 spurious warnings on Vitest Istanbul report JS files.
3. **Oversized page modules:** `Detail.jsx` (`2,306` lines) and `Wizard.jsx` (`1,487` lines) benefit from extracting pure helpers, error-state mapping, and conflict resolution modal into strict TypeScript modules.
4. **Unused UI primitives:** Only 7 of 46 shadcn/ui files under `client/src/components/ui/` are directly imported by application code (documented in `FRONTEND_DEPENDENCY_AUDIT.md`).
5. **Private route robots metadata:** `/app/*`, `/sign`, and `/sign/$token` lack explicit `noindex, nofollow` robots meta tags.
6. **Note on Lighthouse:** Lighthouse CLI is not installed in the workspace; browser lab Web Vitals (`FCP`, `LCP`, `CLS`, `TTFB`, `DOMContentLoaded`, resource counts, transferred bytes) are captured directly via Chromium `PerformanceObserver` against the real-mode dev/preview server. Field INP is unavailable in lab runs.
