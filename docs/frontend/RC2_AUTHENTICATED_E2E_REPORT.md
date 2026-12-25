# Agree2Met RC-2 — Authenticated End-to-End Report

**Branch:** `test/rc2-integrated-acceptance` (base merge `95ba463` — **local only, unpushed, unmerged**)  
**Backend:** Express API (`localhost:5000`) connected to PostgreSQL `agree2met_test` (`:5433`), Redis DB `/1` (`:6379`), S3-compatible object storage bucket `agree2met-test` (`:9000`), Mailpit (`:1025` / `:8025`), ClamAV (`:3310`)  
**Frontend:** Vite real-mode client (`http://localhost:5173`, `VITE_APP_MODE=real`, `VITE_API_BASE_URL=http://localhost:5000/api/v1`)  
**AI Provider in Test Harness:** `AI_PROVIDER=fake` (`fake-e2e-model`) — **not** a live paid LLM provider  
**Concurrency:** `workers: 1` (sequential on 8.3 GB RAM host)

---

## 1. Real Authenticated Playwright E2E Suite Results

| Spec | Engine(s) | Result | Notes |
| --- | --- | --- | --- |
| `e2e/harness-canaries.spec.ts` | Chromium | **3/3 PASS** | Isolated DB, Redis `/1`, S3 bucket, Mailpit, and `assertIsolatedTestEnvironment` verified. |
| `e2e/landing-auth-flow.spec.ts` | Chromium | **3/3 PASS** (`10.4s`) | Landing page, auth navigation, login/re-login after hydration wait fix. |
| `e2e/core-flows.spec.ts` | Chromium | **4/4 PASS** | `(a)` `9.9s`, `(b+c)` `31.9s` (Mailpit → 2-signer canvas draw → BullMQ PDF worker → signed `%PDF-` → bell mark read), `(d)` `9.3s` (AI with `fake` provider), `(e)` `15.4s` (PDF.js preview + integrity + diff + restore). |
| `e2e/workflows-agreements-docs.spec.ts` | Chromium | **2/2 PASS** | `11F.3` (`29.3s`, 3-path conflict detection after `Wizard.jsx` autosave fix), `11F.6` (`15.7s`, documents upload/preview/lifecycle). |
| `e2e/workflows-signing-integrity.spec.ts` | Chromium | **PASS** | Signing portal integrity, token handling, and audit verification passed. |
| `e2e/workflows-notif-ai-resilience.spec.ts` | Chromium | **3/3 PASS** | `11F.5` (`14.9s`), `11F.7` (`20.4s`), `11F.8 & 11F.10` (SQL parity, 401 token refresh, offline banner). |
| `e2e/workflows-auth-team.spec.ts` | Chromium | **2/2 PASS** | `11F.1` (`47.7s`), `11F.2 & 11F.9` (`58.3s`) — signup, Mailpit email verification, profile update, session revoke, invite flow, role restrictions, agreement deletion. |
| `e2e/phase10-regressions.spec.ts` | Chromium | **1/1 PASS** (`12.9s`) | Phase 10 regression paths against real API. |
| `e2e/dead-control-audit.spec.ts` | Chromium | **1/1 PASS** (`54.6s`) | Interactive controls across workspace routes verified active. |
| `e2e/cross-browser.spec.ts` | **Chromium, Firefox, WebKit** | **3/3 PASS** (`1.3m`) | Chromium `14.1s`, Firefox `19.2s`, WebKit `12.9s` — auth login, notification popover Esc close, 6-step wizard, `<dialog>` send, Mailpit token extraction, isolated signer typed signing. |

---

## 2. Accessibility, Responsive & Keyboard Verification (`e2e/a11y-responsive.spec.ts`)

| Check Group | Result | Key Evidence |
| --- | --- | --- |
| `axe-core` WCAG 2.0/2.1/2.2 A/AA (26 routes × 2 themes × `375`/`768`/`1280`) | **0 critical / serious violations** | Zero `AXE` finding lines emitted across the full run (after fixing `ProductPreview.tsx` `button-name` & `MetricCard.tsx` `target-size`). Note: `e2e/artifacts/a11y-audit-summary.json` was overwritten by the final Playwright worker restart running tests 56–60; verification rests on the full stdout log from run `task-2842`. |
| Document-level horizontal overflow (`375`/`768`/`1024`/`1280`/`1440`) | **0 occurrences** | `horizontalOverflow:true count: 0` across all 26 routes × 2 themes × 5 viewports. |
| Zoom reflow (`200%` / `640px` & `400%` / `320px`) on `/`, `/login`, `/app`, `/app/agreements`, `/app/new` | **5/5 PASS** | `7.5s`, `3.3s`, `6.9s`, `6.0s`, `5.5s`. |
| Live Signing Portal states (`sign-consent`, `sign-capture-type`, `sign-completed` — light/dark × `375`/`768`/`1280` + keyboard-only typed sign) | **1/1 PASS** (`40.1s`) | Zero critical/serious axe violations; Escape returns focus to Send trigger; keyboard consent, review, and typed sign pass. |
| Keyboard login, theme contrast (`≥ 4.5:1`), landmarks, focus indicator, reduced motion, Esc/Ctrl+K | **1/1 PASS** (`12.0s`) | Re-run passed after updating focus indicator check to accept Tailwind `focus-visible:ring-2` (`box-shadow`) alongside CSS `outline`. |
| Agreements mobile drawer, card collapse, Detail tabs `ArrowRight`, wizard keyboard validation | **1/1 PASS** (`24.3s`) | Passed **after** fixing the real `DetailTabs.tsx` missing WAI-ARIA `ArrowRight`/`ArrowLeft`/`Home`/`End` keyboard handler and waiting for Sheet slide-in animation. |
| Layout/target-size heuristics on full 26-route sweep | **Partial (non-blocking findings)** | `24/60` passed on initial run (`task-2842`); remaining failures were: (a) intentional password eye-toggle overlay inside right-padded `<input>` (`login`/`register`/`reset-password`), (b) `16×16` checkbox targets (`register`/`agreements`), (c) `summary("View chart data table")` `< 24px`, (d) sidebar `<select>` `147×20` (**fixed** in `WorkspaceSelector.tsx` via `min-h-6`), (e) horizontally scrollable tablists/tables flagged by selector heuristic. |
| Visual regression snapshots (`e2e/a11y-responsive.spec.ts-snapshots/`) | **Deferred (expected diffs)** | Existing Linux CI baselines (`-chromium-linux.png`) predate the intentional UI Phases 1–10 redesign and were **not** blindly regenerated on Windows. |

---

## 3. Known Environmental & Scope Limitations

- **AI provider:** Exercised with `AI_PROVIDER=fake` (`fake-e2e-model`). Live paid LLM provider integration (latency, quota, prompt refusal, billing) is **not** verified here.
- **Visual baselines:** Platform-locked Linux CI snapshots were intentionally left untouched.
- **Legal pages:** `/privacy` and `/terms` remain beta placeholder content (outside RC-2 scope).
- **Production deployment:** Phase 12C (`phase/12c-deploy-ops`) was **not** integrated; no container production builds or remote pushes were executed.
