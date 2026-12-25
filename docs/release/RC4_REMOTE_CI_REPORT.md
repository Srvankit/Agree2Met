# Agree2Met — RC-4 Remote CI Verification Report

**PR:** [#57](https://github.com/Srvankit/Agree2Met/pull/57) (`release/rc4-acceptance` → `main`)  
**Remote Tested SHA:** `01777192d205445c66fc22b94c2c5f984ecb0fae` (preceded by `ce19de1`, `a7ac4fa`)  
**Date:** 2026-12-26

---

## 1. Final Workflow Matrix (PR #57)

| Workflow | Run ID & URL | Tested SHA | Conclusion | Duration | Key Breakdown |
| --- | --- | --- | :---: | --- | --- |
| **Agree2Met CI** | [51835530383](https://github.com/Srvankit/Agree2Met/actions/runs/51835530383) | `0177719` | **6/7 PASS** | `8m6s` | `Lint/Typecheck/Security` **`1m7s`**, `Client Unit/Coverage/Build/Budgets` **`44s`**, `Server Unit/Int/AuthZ/Security` **`2m27s`**, `Core Flows` **`3m7s`**, `Workflows` **`5m39s`**, `Cross-Browser` **`2m25s`**, `A11y & Responsive` **FAIL** (`60/60` a11y/responsive PASS; strictly `3` outdated pre-redesign Linux visual baseline tests) |
| **Production Images & Stack Smoke** | [51835530440](https://github.com/Srvankit/Agree2Met/actions/runs/51835530440) | `0177719` | **Partial (Gitleaks only)** | `2m50s` | `api`/`worker`/`client` builds **PASS**, Size gates **PASS**, `verify-images.sh` **PASS**, **Trivy (`CRITICAL,HIGH`, `--ignore-unfixed`) `0/0/0` PASS**; **Gitleaks** failed on `14` redacted fixture/example placeholders (`0` real secrets); `OSV-Scanner` & `prod-stack-smoke` skipped because Gitleaks exited `1` |
| **Linux Lighthouse Performance Benchmark** | [51835530407](https://github.com/Srvankit/Agree2Met/actions/runs/51835530407) | `0177719` | **PASS** | `12m27s` | `8/8` Desktop **`99–100`**, `8/8` Mobile TBT **`<= 200 ms`**, `8/8` CLS **`<= 0.0079`**, `6/8` Mobile Score **`>= 90`**; all `finalDisplayedUrl` & LCP elements verified genuine |
| **Update Linux E2E Visual Baselines** | [51833757475](https://github.com/Srvankit/Agree2Met/actions/runs/51833757475) | `a7ac4fa`* | **PASS** | `2m18s` | Artifact-only (`e2e-linux-snapshots`, `10` PNGs); regenerated **and** verified without `--update-snapshots` |

*\*`e2e/a11y-responsive.spec.ts` and `client/src/` are byte-identical between `a7ac4fa` and `0177719`.*

---

## 2. Remote CI Defects Discovered & Fixed on `release/rc4-acceptance`

1. **`ce19de1` → `a7ac4fa` (`linux-perf-benchmark.yml`):** Job-level `NODE_ENV: test` caused Vite to compile `import.meta.env.PROD = false`, keeping `mockStore.ts` literals in the bundle (caught by `verify-client-prod-bundle.mjs`). Fixed with `NODE_ENV=production` on the client build step.
2. **`ce19de1` → `a7ac4fa` (`ci.yml`):** `client-unit-coverage` ran `wave4-perf-budgets.test.ts` before `npm --prefix client run build`. Fixed by running the production build step before `test:coverage`.
3. **`ce19de1` → `a7ac4fa` (`e2e/a11y-responsive.spec.ts`):** `03-dashboard-light.png` captured a blank skeleton right after login. Fixed by waiting for `Total agreements` + `networkidle`.
4. **`ce19de1` → `a7ac4fa` → `0177719` (`docker/Dockerfile.client`):** Build stage needed `client/scripts/precompress-assets.mjs` and `client/server-prod-utils.mjs` (`COPY` in build stage only).
5. **`a7ac4fa` → `0177719` (`ops/perf/run-rc4-benchmark.mjs`):** First benchmark run's `/app/*` redirected to `/login?reason=auth_required` because Playwright logged in inside a separate context from CDP Lighthouse. Fixed with `launchPersistentContext`, `Network.clearBrowserCache`, and a hard assertion rejecting any `/login` redirect.
