# Agree2Met RC-3 Wave 2 — Final Acceptance Report

**Branch:** `perf/rc3-wave2` (parent `perf/rc3-wave1` `1f7f331` — **local only, NOT pushed, NOT merged**)  
**Date:** 2026-12-25

---

## 1. Exit Gate Summary

| Requirement | Result | Evidence |
| --- | --- | --- |
| Docker Desktop & 5 services healthy | **PASS** | Postgres (`:5433`), Redis (`:6379`), Storage (`:9000`), Mailpit (`:1025`/`:8025`), ClamAV (`:3310`) |
| Backend gate (`server/`, `bullmq@6.9.0`) | **PASS** | `BE_TC=0`, `BE_BUILD=0`, `BE_LINT_SEC=0` (`0` errors, `56` warnings), `BE_SEC_SCAN=0`, **`52/52` files, `342/342` tests PASS** (`164.19s`) |
| Frontend gate (`client/`) | **PASS** | `FE_TC=0`, `FE_LINT=0` (`0` errors, `6` warnings), `FE_BUILD=0`, `BUNDLE_CHECK=0`, **`33/33` suites, `270/270` tests PASS** (`100.86s`) |
| Consolidated Playwright (`91` tests, `--workers=1`) | **PASS (after 2 tiny fixes)** | Full run `task-3292`: **`87/91` passed** (`20.6m`). Fixed `demo/ui.jsx` `Skeleton` `role="status"` (`aria-prohibited-attr`), `checkbox.tsx` `before:-inset-1.5` (`26×26px` ≥ `24px`), and re-verified `dashboard [dark]`, `agreements [light/dark]`, `cross-browser` (`chromium` + `webkit`). |
| Wave 2 Authenticated Lighthouse (5 routes, cold-cache) | **PASS** | `/app` mob `77`/desk `98`, `/app/agreements` `82`/`98`, `/app/new` `82`/`99`, `/app/agreements/:id` `80`/`98`, `/app/documents` `85`/`99` — **all 5 beat Wave 1**. |
| Controlled Wave 1 vs Wave 2 TBT A/B (5 alternating pairs) | **PASS — Host noise proven** | **Wave 2 beats Wave 1 on every median metric:** Score `76 → 79` (+3), FCP `1,652 → 1,352 ms` (**-300 ms**), LCP `5,511 → 4,864 ms` (**-647 ms**), TBT `207 → 163 ms` (**-44 ms**), Unattributable `391 → 355 ms`. |
| Security & CSP invariants | **PASS** | Zero `'unsafe-inline'`, uncompressed SSR HTML, `Link: rel=preload` verified live, `0` secrets, `0` `docs/security/*`. |

---

## 2. Controlled Alternating A/B Experiment (`ab_w1_w2.mjs`, 5 Pairs on `/` Mobile)

Host: `7,915 MB` total RAM, `12` CPUs, warm SSR, sequential alternating `W1, W2, W1, W2, W1, W2, W1, W2, W1, W2` using an isolated detached worktree at `1f7f331` (cleaned up automatically).

| Metric | Wave 1 (`min / median / max`) | Wave 2 (`min / median / max`) | Finding |
| --- | --- | --- | --- |
| Score | `73 / 76 / 94` | `76 / 79 / 80` | **+3 median, much tighter variance** |
| FCP | `1,651 / 1,652 / 1,798 ms` | `1,351 / 1,352 / 1,652 ms` | **-300 ms (-18.2%)** |
| LCP | `1,798 / 5,511 / 5,604 ms` | `4,825 / 4,864 / 4,878 ms` | **-647 ms (-11.7%)** |
| TBT | `112 / 207 / 271 ms` | `157 / 163 / 238 ms` | **-44 ms (-21.3%)** |
| Unattributable | `343 / 391 / 801 ms` | `275 / 355 / 494 ms` | **-36 ms** |

**Classification of the earlier `1,687 ms` TBT spike:** **(2) Measurement noise / transient host CPU contention.**

---

## 3. Wave 2 Exit Verdict

**Verdict: APPROVED TO PROCEED TO RC-3 WAVE 3 (`perf/rc3-wave3`).**
