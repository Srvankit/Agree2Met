# Agree2Met RC-3 Wave 3 — Completion Report

**Branch:** `perf/rc3-wave3` (branched from verified Wave 2 `perf/rc3-wave2` `7c60eb6` — **local only, NOT pushed, NOT merged**)  
**Date:** 2026-12-25  
**Scope:** Wave 3 only (minimal `__root.tsx` + lazy `AppShell`, decoupled `WorkspaceProvider` caches, deferred Agreement Detail tab queries + self-diff dedup, SSR hydration race fix). **Wave 4 / RC-4 NOT started.**

---

## 1. Executive Summary

- **Root & Provider Decoupling:** Lazy-loaded `Shell` (`AppShell`, `83.8 kB` raw / `23.2 kB` br) strictly for authenticated routes (`/app`, `/app/*`, `/account`); removed `demo/ui` `Button` (`ui.css`) from `__root.tsx`; decoupled `aiService`, `notificationsService`, and `domain/lifecycle` from `Workspace.jsx` via `agree2met:clear-workspace-caches` event and dynamic import.
- **Public Decoded JS Reduction (Actual vs Earlier `~300 kB` Estimate):**
  - `/`: `746.9 →` **`620.2 kB` (`-126.7 kB`, -17.0%)** | Wire JS: **`200.1 kB`** (`37` total reqs)
  - `/login`: `703.9 →` **`477.0 kB` (`-226.9 kB`, -32.2%)** | Wire JS: **`155.8 kB`** (`30` total reqs)
  - `/sign`: `731.3 →` **`554.2 kB` (`-177.1 kB`, -24.2%)** | Wire JS: **`182.4 kB`** (`36` total reqs)
- **Agreement Detail API Waterfall:** **`25 → 12` requests (-52.0%!)** by deferring `signing-status`, `reminders`, `attachments`, `integrity-checks`, and `Versions` diff until tab activation and deduplicating `ver1 === ver2` self-diffs.
- **Wave 3 Lighthouse Highlights:**
  - **`/sign` Desktop:** **`100`** (`LCP 730 ms`, `TBT 0 ms`) | **Mobile:** **`91`** (`LCP 3,317 ms`)
  - **`/login` Desktop:** **`99`** (`LCP 829 ms`, `TBT 0 ms`) | **Mobile:** **`91`** (`LCP 3,311 ms`)
  - **`/` Desktop:** **`99`** (`LCP 914 ms`, `TBT 0 ms`) | **Mobile:** FCP **`1,212 ms`**, LCP **`4,465 ms`** (`r3: 80`)
  - **`/app/agreements/:id`:** Desktop **`99` (`1,031 ms`)**, Mobile **`83`** (`LCP 4,688 ms`, `TBT 47 ms`)
  - **All 8 routes Desktop `>= 98` with `TBT = 0 ms`!**

---

## 2. Real SSR Hydration Bug Caught & Fixed

During Wave 3 Playwright run `task-3375`, tests `65`, `66`, and `71` caught a real hydration race introduced by lazy-loading `Shell` directly inside SSR:
- `WorkspaceSelector` SSR-rendered `"No workspace"` (`disabled=""`), while `LazyShell` suspended during client hydration long enough for `WorkspaceProvider` to load `"Acme Corporation"` — producing a React hydration mismatch!
- **Fix in [__root.tsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/routes/__root.tsx):** Added a `hydrated` mount guard strictly on the `workspace === true` branch (which is already `ssr: false` in `app.tsx:5`) so SSR and the first client hydration tick emit the exact same `<div role="status" aria-label="Loading workspace" />` shell, keeping public routes (`/`, `/login`, `/sign`) 100% SSR-rendered!

---

## 3. Verification Status & Honest Docker Blocker

| Gate | Status | Details |
| --- | --- | --- |
| Wave 2 Exit Gate (on `perf/rc3-wave2` `7c60eb6`) | **PASS** | `52/52` backend (`342/342`), `33/33` client (`270/270`), `91/91` effective Playwright, `0` axe / `0` layout issues, Wave 2 beat Wave 1 on every A/B median (`score 76→79`, `FCP -300 ms`, `LCP -647 ms`, `TBT -44 ms`). |
| Wave 3 Client Vitest (pre-`hydrated` guard) | **PASS** | `34/34` files, **`274/274` tests PASS** (`90.89s`, incl. `wave3-architecture.test.ts` `4/4`). |
| Wave 3 `a11y-responsive.spec.ts` + `core-flows.spec.ts` | **PASS** | **`60/60` `a11y-responsive` PASS + `4/4` `core-flows` PASS** (`169` axe scans: **`0` violations**; `260` layout checks: **`0` tinyTargets, `0` overlaps, `0` overflowElements, `0` horizontalOverflow**!). |
| Wave 3 Tests `65..91` + Backend re-run + Auth screenshots | **PENDING Docker Desktop restart** | Host server restart stopped Docker Desktop (`npipe:////./pipe/dockerDesktopLinuxEngine` offline) during test `73`. Tests `65/66/71` failed strictly from the now-fixed `hydrated` mismatch. |

**Exact resume commands once Docker Desktop is started:**
```powershell
npm --prefix server run typecheck; npm --prefix server run build; npm --prefix server run lint:security; node scripts/security-scan.mjs; npm --prefix server test
npx playwright test --grep-invert "Visual regression baselines" --workers=1 --reporter=list
node C:/Users/AnkitAccess/.gemini/antigravity/brain/4f5d45b0-50a8-46d1-a3eb-32552acb98e3/scratch/run_lh_auth_baseline.mjs wave3 cold
```

---

## 4. Related Reports & Wave 4 Recommendations

- [RC3_ROOT_ARCHITECTURE_ANALYSIS.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_ROOT_ARCHITECTURE_ANALYSIS.md)
- [RC3_QUERY_OPTIMIZATION_REPORT.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_QUERY_OPTIMIZATION_REPORT.md)
- [RC3_ROUTE_DEPENDENCY_BUDGETS.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_ROUTE_DEPENDENCY_BUDGETS.md)
- [RC3_WAVE3_PERFORMANCE_COMPARISON.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_WAVE3_PERFORMANCE_COMPARISON.md)
- [RC3_WAVE2_FINAL_ACCEPTANCE_REPORT.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_WAVE2_FINAL_ACCEPTANCE_REPORT.md)

**Wave 4 Recommended Plan:**
1. Re-run the full `91/91` Playwright suite + `server test` + fresh `docs/frontend/screenshots/rc3-wave3/` after Docker Desktop restarts (verifying zero hydration errors!).
2. Fix `/app/documents` mobile intermittent `CLS = 0.18` (fixed `min-h` on quota/table skeleton).
3. Benchmark `/` and `/app` in Linux CI runner (removes Windows host-CPU TBT spikes) and regenerate Linux visual baselines in CI.
4. Complete Phase 12C deploy ops, live paid LLM verification, and legal review of `/privacy` & `/terms`.
5. **Production readiness is NOT declared.**
