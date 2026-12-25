# Agree2Met RC-3 Wave 2 — Completion Report

**Branch:** `perf/rc3-wave2` (branched from `perf/rc3-wave1` `1f7f331` — **local only, NOT pushed, NOT merged**)  
**Date:** 2026-12-25  
**Scope:** RC-3 Wave 2 **only** (chunk optimization, font scoping & legacy `.woff` removal, CSS decouple, SSR `Link: rel=preload` + cold-start audit, native Vite 8 `tsconfigPaths`, checkbox target-size closure). Wave 3 (`__root.tsx` provider/layout split) **not** started.

---

## 1. Executive Summary

- **Chunking A/B experiment (Rolldown `codeSplitting`):** Selected **Experiment B (`lucide-icons` only)** over Experiment A (`lucide-icons` + `radix-ui`). Cut public `/` total requests **`64 → 39` (-39.1%)**, script requests **`51 → 28` (-45.1%)**, and achieved desktop **`98 / 98 / 99`** with sub-second `/sign` desktop LCP (`975 ms`).
- **Font & CSS optimization:** Eliminated all **`34` legacy `.woff` files (`462.3 kB`)**; moved `Source Serif 4` to route-scoped [document-fonts.css](file:///c:/Users/AnkitAccess/Agree2Met/client/src/styles/document-fonts.css) (`Detail`, `Signing`, `Wizard`); scoped `JetBrains Mono` to Latin/Latin-ext `.woff2` (`-69.5%` disk); kept full `Inter Variable` Unicode coverage; removed `pages.module.css` from `__root.tsx`.
  - Global `styles-*.css`: `145.4 kB` (`31.1 kB` br) → **`116.7 kB` (`17.3 kB` br, -44.4% br)**.
  - `/` fonts loaded (verified via `document.fonts`): **`5` (`129.5 kB`) → `3` (`89.8 kB`, -30.7%)**.
  - `/` CSS wire transfer: `170.9 kB` (orig) → `36.5 kB` (W1) → **`19.0 kB` (W2, -88.9% vs orig)**.
- **SSR & Build tooling:** Proved cold-start `~4.9 s` spike is OS cold page-cache + first-request lazy SSR init (warm: `8–13 ms`, Node boot: `82–86 ms`). Added deduplicated `Link: rel=preload; as=script` headers for `/_ssr-script/<sha256>.js` while keeping SSR HTML **strictly uncompressed (BREACH protection)** and strict CSP intact. Migrated `vite-tsconfig-paths` → native Vite 8 `resolve.tsconfigPaths: true` (zero warnings).
- **Checkbox target-size closure:** Added `before:-inset-1` (`24×24px` hit area) on `Checkbox` (`agreements`) and `Auth.tsx` register checkbox; verified `/register` checkbox geometry directly (`24×24px` `::before` AND **`94.9px`** clearance to nearest link).
- **Wave 1 preserved:** Live HTTP compression probes (`10/10` pass — `CSS br` **`119.5 → 17.5 kB`, -85.4%**), lazy Recharts, lazy PDF.js, accessible `MetricCard`, `min-h-6` chart `<summary>`.

---

## 2. Verification Totals & Honest Docker Blocker

| Gate | Status | Details |
| --- | --- | --- |
| Client TypeScript (`tsc --noEmit`) | **PASS** | `FE_TC=0` |
| Client ESLint (`eslint .`) | **PASS** | `FE_LINT=0` (`0` errors, `6` pre-existing Fast Refresh warnings) |
| Client real-mode build + precompress | **PASS** | `FE_BUILD=0` (`1.98s`, `65` precompressed assets, `0` Vite plugin warnings) |
| Production bundle check | **PASS** | `BUNDLE_CHECK=0` (`176` JS files, `VITE_APP_MODE=real`, `0` demo keys) |
| Client Vitest suite (`--maxWorkers=1` from `client/`) | **PASS** | **`33/33` files, `270/270` tests PASS** (`100.86s`, incl. new `buildSsrScriptPreloadHeader` test) |
| Live HTTP compression & `Link` preload probes | **PASS** | All `10` probes + live `Link: </_ssr-script/...js>; rel=preload; as=script` header verified |
| Public Wave 2 Lighthouse (3 runs each) | **PASS** | `/` desk `98` (`1,073 ms`), `/login` desk `98` (`1,082 ms`), `/sign` desk `99` (`975 ms`); `/` mob FCP `1,356 ms` / LCP `4,923 ms` (`TBT` spiked by `1,372 ms` unattributable host-CPU contention) |
| Backend full suite (`52/52`, `342/342`) | **PENDING Docker restart** | Zero `server/` files changed since Wave 1 (`BE_TC=0`, `BE_BUILD=0`, `BE_LINT_SEC=0`, `BE_SEC_SCAN=0`, `342/342` PASS on `perf/rc3-wave1`). |
| Consolidated Playwright (`91` tests) + Auth Lighthouse + Auth screenshots | **PENDING Docker restart** | Docker Desktop stopped after host restart (`npipe:////./pipe/dockerDesktopLinuxEngine` offline). |

**Exact resume command once Docker Desktop is started:**
```powershell
npm --prefix server run typecheck; npm --prefix server run build; npm --prefix server run lint:security; node scripts/security-scan.mjs; npm --prefix server test
npx playwright test --grep-invert "Visual regression baselines" --workers=1 --reporter=list
node C:/Users/AnkitAccess/.gemini/antigravity/brain/4f5d45b0-50a8-46d1-a3eb-32552acb98e3/scratch/run_lh_auth_baseline.mjs wave2 cold
```

---

## 3. Related Wave 2 Reports

- [RC3_WAVE2_PERFORMANCE_COMPARISON.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_WAVE2_PERFORMANCE_COMPARISON.md)
- [RC3_CHUNK_OPTIMIZATION_ANALYSIS.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_CHUNK_OPTIMIZATION_ANALYSIS.md)
- [RC3_FONT_OPTIMIZATION_REPORT.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_FONT_OPTIMIZATION_REPORT.md)
- [RC3_SSR_PERFORMANCE_REPORT.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_SSR_PERFORMANCE_REPORT.md)

---

## 4. Wave 3 Recommendations & Explicit Non-Claims

- **Wave 3 (largest remaining mobile LCP lever):** Move `WorkspaceProvider`, `Shell`, and `Button` out of `__root.tsx` into the authenticated `/app` layout so public routes (`/`, `/login`, `/sign`) stop shipping `~300 kB` decoded workspace JS; investigate `/app/agreements/:id`'s `25` API calls.
- **Explicit non-claims:** Mobile `>= 85` / `LCP <= 3.5s` targets are **not yet met** on throttled local Windows loopback. Full `91/91` Playwright closure and Wave 2 authenticated Lighthouse remain **PENDING Docker Desktop restart**. **Production readiness is NOT declared.**
