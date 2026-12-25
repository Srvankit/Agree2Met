# Agree2Met — RC-4 Remote CI Verification Report

**PR:** [#57](https://github.com/Srvankit/Agree2Met/pull/57) (`release/rc4-acceptance` → `main`)  
**Remote Tested Commits:** `0177719` → `e45a340` → `f41406e`  
**Date:** 2026-12-26

---

## 1. Latest Workflow Matrix (PR #57)

| Workflow | Run ID & URL | Tested SHA | Conclusion | Duration | Key Breakdown |
| --- | --- | --- | :---: | --- | --- |
| **Agree2Met CI** | [51839059805](https://github.com/Srvankit/Agree2Met/actions/runs/51839059805) | `e45a340` | **6/7 PASS** | `8m` | `Lint/Typecheck/Security` **`1m0s`**, `Client Unit/Coverage/Build/Budgets` **`40s`**, `Server Unit/Int/AuthZ/Security` **`2m15s`**, `Core Flows` **`3m13s`**, `Workflows` **`5m13s`**, `Cross-Browser` **`2m58s`**, `A11y & Responsive` **FAIL** (strictly `3` outdated pre-redesign Linux visual baseline comparisons; `60/60` a11y/responsive PASS). Re-run [51840295770](https://github.com/Srvankit/Agree2Met/actions/runs/51840295770) on `f41406e` **in progress**. |
| **Production Images & Stack Smoke** | [51839059906](https://github.com/Srvankit/Agree2Met/actions/runs/51839059906) / [51840295849](https://github.com/Srvankit/Agree2Met/actions/runs/51840295849) | `e45a340` / `f41406e` | **Builds/Trivy/Gitleaks/Expiry PASS; OSV FAIL (21 dev-only); Smoke SKIPPED** | — | `api 115.4 MB`, `worker 331.1 MB`, `client 89.5 MB`, `verify-images.sh` PASS, Trivy `0/0/0` PASS, **Gitleaks full-history PASS**, **OSV expiry check PASS** (`GHSA-mrhx-c7xc-m3w5` → `2027-02-14`); **OSV-Scanner** exited `1` on `21` verified dev-only advisories (`0` prod runtime vulns); **`Production Stack Smoke` SKIPPED**. |
| **Linux Lighthouse Performance Benchmark** | [51835530407](https://github.com/Srvankit/Agree2Met/actions/runs/51835530407) | `0177719`* | **PASS** | `12m27s` | `64/64` real measurements: `8/8` Desktop **`99–100`**, `8/8` Mobile TBT **`<= 186 ms`**, `8/8` CLS **`<= 0.0079`**, `6/8` Mobile Score **`>= 90`**. Follow-up run `51839059869` was auto-canceled on push of `f41406e`; [51840295807](https://github.com/Srvankit/Agree2Met/actions/runs/51840295807) **in progress**. |
| **Update Linux E2E Visual Baselines** | [51840309072](https://github.com/Srvankit/Agree2Met/actions/runs/51840309072) | `f41406e` | **PASS** | `2m35s` | Artifact-only (`e2e-linux-snapshots`, `10` PNGs). **Toast-free dashboards (`03`–`05`) & unmasked `ACM-2026-*` refs (`06`) visually verified.** Re-verified without `--update-snapshots`. |

*\*`client/src/` and `server/src/` are byte-identical across `0177719`, `e45a340`, and `f41406e`.*

---

## 2. CI Fixes Committed on `release/rc4-acceptance`

1. **`a7ac4fa` (`linux-perf-benchmark.yml`):** Set `NODE_ENV=production` on client build step (job-level `NODE_ENV: test` prevented `import.meta.env.PROD` tree-shaking).
2. **`a7ac4fa` (`ci.yml`):** Built client before running `test:coverage` so `wave4-perf-budgets.test.ts` inspects the real bundle.
3. **`a7ac4fa` / `0177719` (`docker/Dockerfile.client`):** Copied `client/scripts/precompress-assets.mjs` and `client/server-prod-utils.mjs` in the `build` stage only.
4. **`0177719` (`ops/perf/run-rc4-benchmark.mjs`):** Switched to `launchPersistentContext`, `Network.clearBrowserCache`, and a hard assertion rejecting `/login` redirects.
5. **`aae28a4` (`e2e/a11y-responsive.spec.ts`):** Narrowed `dateMask` to cols 7 & 8 (`DEADLINE` & `CREATED`) so `ACM-2026-*` references stay visible.
6. **`59fdbcf` (`.gitleaksignore`, `.github/workflows/prod-images.yml`):** Added exact 14-fingerprint `.gitleaksignore` for verified fixtures/placeholders + explicit `--gitleaks-ignore-path /code/.gitleaksignore`.
7. **`f41406e` (`e2e/a11y-responsive.spec.ts`):** Updated `dismissTransientToasts(page)` to dismiss the Workspace status toast (`role="status"` + `aria-label="Dismiss"`), eliminating `"Signed in to Agree2Met"` from `03`–`05`.
