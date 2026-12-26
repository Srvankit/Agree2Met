# Agree2Met RC-3 — Linux CI Performance Benchmark & Visual Baseline Plan

**Purpose:** Eliminate Windows development-machine CPU/RAM noise (`7.73 GB` RAM, `0.96 GB` free) when measuring Lighthouse mobile TBT/LCP and regenerate Linux-native Playwright visual baselines in RC-4.  
**Status:** Plan only — **no workflows pushed or triggered remotely without owner approval.**

---

## 1. Runner & Environment Specification

- **OS / Runner:** `ubuntu-latest` (2–4 vCPU, 7–16 GB RAM, zero interactive desktop contention).
- **Browser:** Exact Playwright Chromium revision pinned by `@playwright/test` (`npx playwright install --with-deps chromium`).
- **Node:** `24.x` (matching `package.json` `engines`).
- **Lighthouse CLI:** `13.7.0` (pinned in root `devDependencies`).

---

## 2. Service Dependencies & Isolated Fixtures

- Reuse existing CI service containers from `.github/workflows/ci.yml`:
  - `postgres:16-alpine` (`agree2met_test`)
  - `redis:7-alpine` (DB `/1`, prefix `agree2met_test`)
  - MinIO / object storage (`agree2met-test`)
  - Mailpit (`1025/8025`)
- Run `npm --prefix server run test:prepare` to seed deterministic synthetic fixtures (`acme-corp`, `globex-corp`).
- Set `AI_PROVIDER=fake`, `AI_MODEL=fake-e2e-model`, `REGISTRATION_MODE=open` strictly inside CI test job.

---

## 3. Build & Benchmark Sequence (No Concurrent Jobs)

1. `VITE_APP_MODE=real VITE_API_BASE_URL=http://localhost:5000/api/v1 npm --prefix client run build`
2. `node client/scripts/check-perf-budgets.mjs` (deterministic gate — fails PR immediately on regression).
3. Start `node client/server-prod.mjs` (`PORT=3100`, Brotli/Gzip + dynamic `Inter` preload + SSR script preload) and Express API (`PORT=5000`).
4. Run **5 sequential mobile + 3 desktop Lighthouse runs** per route (`/`, `/login`, `/sign`, `/app`, `/app/agreements`, `/app/new`, `/app/agreements/:id`, `/app/documents`).
5. Compute median, min, max, IQR, and long-task attribution; upload raw JSON reports + summary markdown as downloadable GitHub Actions artifacts (`retention-days: 30`).

---

## 4. Visual Regression Baseline Strategy (RC-4)

- **Never regenerate Linux baselines from Windows screenshots** (font hinting and scrollbar metrics differ).
- Trigger a dedicated manual `workflow_dispatch` job on `ubuntu-latest` running `npx playwright test --update-snapshots --grep "Visual regression baselines"`.
- Upload updated PNGs as a PR artifact for visual human review before committing them to `e2e/a11y-responsive.spec.ts-snapshots/`.
