# Agree2Met — RC-4 CI & Linux Performance Benchmark Readiness

**Status:** **READY LOCALLY / BLOCKED ON REMOTE EXECUTION APPROVAL**  
**Source Revision:** `release/rc4-acceptance` (from `09a6d82`)

---

## 1. Existing CI Workflow Audit (`.github/workflows/`)

| Workflow | Trigger | Status & Findings |
| --- | --- | --- |
| `ci.yml` | `push: main`, `pull_request` | **Updated in RC-4:** added `node client/scripts/check-perf-budgets.mjs` to `client-unit-coverage` job right after `ops/verify-client-prod-bundle.mjs`. Uses `DOCKERHUB_USERNAME`/`DOCKERHUB_TOKEN` on all 4 services. All mandatory jobs preserved. |
| `prod-images.yml` | `push`, `pull_request` | Intact (`verify-images.sh`, Trivy, Gitleaks, OSV-Scanner, `prod-stack-smoke`). |
| `update-e2e-snapshots.yml` | `workflow_dispatch` | **Updated in RC-4:** added `credentials: { username: secrets.DOCKERHUB_USERNAME, password: secrets.DOCKERHUB_TOKEN }` to all 4 service containers (fixes Docker Hub `429` risk). |
| `linux-perf-benchmark.yml` | **`workflow_dispatch` ONLY** | **Created in RC-4:** runs [ops/perf/run-rc4-benchmark.mjs](../../ops/perf/run-rc4-benchmark.mjs) sequentially across all 8 primary routes (`5` mobile + `3` desktop runs default) with isolated `agree2met_test`, `AI_PROVIDER=fake`, dynamic `Inter` preload, Brotli/Gzip, raw JSON + HTML + `SUMMARY.md` artifacts (`retention-days: 30`). |

All 4 workflow files validated with `js-yaml` (`YAML_OK`) and `node --check ops/perf/run-rc4-benchmark.mjs` (`0`).

---

## 2. Deterministic vs Environment-Sensitive Budgets

- **Deterministic (enforced in `ci.yml`, PASS locally):**
  - `index-*.js`: raw `289.7 kB` (`<= 310`), br `85.5 kB` (`<= 95`)
  - `Shell-*.js`: raw `83.8 kB` (`<= 100`), br `23.0 kB` (`<= 30`)
  - `styles-*.css`: raw `117.3 kB` (`<= 130`), br `17.2 kB` (`<= 22`)
  - Zero legacy `.woff`, zero `Source Serif 4` in global CSS, zero eager `recharts`/`pdfjs-dist`/`CommandPalette`, `74` `.br` sidecars.
- **Environment-Sensitive (Lighthouse targets for Linux CI run):**
  - Desktop `>= 95` (already `98–100` on Windows dev host).
  - Mobile `>= 90`, LCP `<= 2.5s`, TBT `<= 200 ms`, CLS `<= 0.1` (temporary Windows dev-host exception active pending Linux run).

---

## 3. Remote Execution Approval Gate (Owner Required)

- **Proposed branch to push (only after approval):** `release/rc4-acceptance`
- **Workflow to trigger manually:** `.github/workflows/linux-perf-benchmark.yml` (`runs_mobile=5`, `runs_desktop=3`)
- **Required GitHub secrets:** Existing `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (no new secrets required; no secret values exposed in logs or artifacts).
- **Expected CI duration:** `~18–25 minutes` (`timeout-minutes: 30`, single `ubuntu-latest` runner).
- **Estimated cost:** Standard GitHub Actions `ubuntu-latest` minutes (free on public repos; standard quota on private repos).
- **Artifact retention:** `30 days` (`linux-lighthouse-rc4`, synthetic fixtures only — zero real credentials or signing tokens).
- **Command after push (owner-approved):**
  ```bash
  gh workflow run linux-perf-benchmark.yml --ref release/rc4-acceptance -f runs_mobile=5 -f runs_desktop=3
  ```
