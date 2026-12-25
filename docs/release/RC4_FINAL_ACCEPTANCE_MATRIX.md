# Agree2Met — RC-4 Final Acceptance Matrix

**Candidate Branch:** `release/rc4-acceptance` (from `09a6d82`)  
**Production Readiness Verdict:** **NOT YET DECLARED** (pending owner approvals & Phase 12 deployment gates below).

| Gate | Status | Evidence / Exact Blocker |
| --- | :---: | --- |
| Backend Typecheck, Build, SAST & Security Scan | **PASS** | `typecheck=0`, `build=0`, `lint:security=0` (`0` errors / `56` warnings), `security:scan=0` (`0` secrets / `0` copyleft) |
| Backend Regression & Tenant Isolation | **PASS** | `52/52` suites, `342/342` tests (`authorization-matrix` `604` assertions, `category-tenant-isolation` `19` tests) |
| Frontend Typecheck, Lint, Build & Bundle Security | **PASS** | `FE_TC=0`, `FE_LINT=0` (`0` errors / `6` warnings), real-mode build, `verify-client-prod-bundle`, `vite-security` |
| Frontend Vitest & Architecture Guards | **PASS** | `35/35` suites, `280/280` tests (`wave3-architecture`, `wave4-perf-budgets`, `server-prod-csp`, `server-prod-compression`) |
| Deterministic Performance Budgets | **PASS** | `index` `289.7 / 85.5 kB`, `Shell` `83.8 / 23.0 kB`, `styles` `117.3 / 17.2 kB`, `0` `.woff`, `74` `.br` sidecars |
| Consolidated Functional Playwright (Cross-Browser) | **PASS** | `91/91` tests (`0` fail / `0` skip / `0` retry; Chromium, Firefox, WebKit; hydration tests `65/66/71` PASS) |
| Automated Accessibility & Responsive Layout | **PASS** | `169` axe scans (`0` violations), `260` layout checks (`0` tinyTargets/overlaps/overflow) |
| Desktop Lighthouse (`>= 95`, all 8 routes) | **PASS** | **`98–100`** across all 8 routes; CLS **`0.0000–0.0018`** (`/app/documents` mobile `0.18 → 0.0004`) |
| Linux CI Mobile Lighthouse (`>= 90`, LCP `<= 2.5s`) | **PARTIAL (8/8 Desk `99–100`, 8/8 TBT `<=186ms`, 8/8 CLS `<=0.0079`, 6/8 Mob `>=90`)** | Run `51835530407`: `/` `100`, `/login` `100`, `/app` `97`, `/app/documents` `100`, `/sign` `93`, `/app/new` `91`; `/app/agreements` & `:id` `83` (proposed exception — see [RC4_LINUX_PERFORMANCE_RESULTS.md](./RC4_LINUX_PERFORMANCE_RESULTS.md)) |
| Linux Visual Regression Baselines | **CANDIDATES READY (Owner Review)** | Run `51833757475` (`10` PNGs verified incl. populated `03-dashboard-light.png`) — awaiting owner approval to commit (see [RC4_VISUAL_BASELINE_REVIEW.md](./RC4_VISUAL_BASELINE_REVIEW.md)) |
| Production Images & Trivy Scans | **PASS (Builds/Sizes/Trivy `0/0/0`) / BLOCKED (Gitleaks `14` fixtures)** | Run `51835530440`: `api 115.4 MB`, `client 89.5 MB`, `worker 331.1 MB`, Trivy `0/0/0`; `OSV`/`prod-stack-smoke` skipped due to Gitleaks (see [RC4_CONTAINER_CI_REPORT.md](./RC4_CONTAINER_CI_REPORT.md)) |
| Paid Live AI Provider Verification (Gemini) | **BLOCKED** | Safe default `AI_PROVIDER=off`; 3-call synthetic smoke test awaits owner approval (or launch with `AI_PROVIDER=off`) |
| Manual Screen-Reader & Physical Touch A11y | **BLOCKED** | NVDA / VoiceOver / physical mobile checklist ready; unavailable in headless runner |
| Legal Pages (`/privacy` & `/terms`) | **BLOCKED** | Clearly marked placeholders; requires owner legal details & qualified legal counsel review |
| Phase 12C Deploy Ops, Prod Images & Staging Drills | **BLOCKED** | PR #56 (`8` unique commits / `37` files) deferred cleanly until RC-4 merges into `main` |
| Coordinated Security Disclosure Status | **PASS** | Security remediation has been integrated and verified. The coordinated disclosure process remains pending. |
