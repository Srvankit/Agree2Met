# Agree2Met — Quality Assurance & Test Plan (`docs/TEST_PLAN.md`)

> **Scope:** Covers **Phase 11 Part 1** (Test Foundations, Authorization & Isolation Matrix, Security Testing & SAST/DAST/Secret Hygiene, and GitHub Actions CI). Performance load testing (Section 11D), WCAG AA / multi-viewport visual sweeps (Section 11E), expanded multi-party E2E journeys (Section 11F), and reliability/DR fault drills (Section 11G) belong to **Phase 11 Part 2** and are tracked as deferred.

---

## 1. Test Pyramid & Execution Environments

| Layer | Runner & Location | Backing Dependencies | Isolation & Determinism Rules |
|---|---|---|---|
| **Unit Tests (Server)** | `npm --prefix server test` (`server/tests/unit/**`) | Pure JS/TS + Vitest mocks where unit-scoped | `retries: 0`; no network calls; validates crypto, redactor, lifecycle guards, file validation, Zod bounds, env/seed/test guardrails |
| **Integration Tests (Server)** | `npm --prefix server test` (`server/tests/integration/**`) | Isolated PostgreSQL (`agree2met_test`), Redis (`localhost:6379/1`, prefix `agree2met_test`), Zenko S3 (`agree2met-test`), Mailpit (`localhost:1025/8025`), local Puppeteer Chromium (`PDF_ALLOW_NO_SANDBOX=true` in CI) | Sequential file execution (`--no-file-parallelism`) over shared test DB; deterministic factories (`server/tests/helpers/factories.ts`); state reset without touching `agree2met_db` or `agree2met-dev` |
| **Authorization Matrix (11B)** | `server/tests/integration/authorization-matrix.test.ts` | Live Express router introspection (`extractExpressRoutes`) + isolated DB | Programmatically diffs Express `_router.stack` against `ROUTE_POLICY_TABLE`; tests 7 personas, IDOR cross-org/cross-user `404` masking, mass-assignment rejection, and public signing isolation |
| **Security & Abuse Suite (11C)** | `server/tests/security/security.test.ts` | Live Express app, Postgres, Redis, Zenko S3, Puppeteer SSRF trap server | Verifies HTTP security headers, cookie flags, HTTP `429` + `Retry-After` rate limiting, JWT algorithm/issuer/audience pinning, token revocation, login dummy-hash timing equality, injection/traversal/ReDoS defenses, file fuzzing, PDF SSRF isolation, and production error redaction |
| **Client Unit & Service Tests** | `npm --prefix client test` (`client/src/**/*.test.*`) | JSDOM + Vitest (`provider: 'v8'`) | `retry: 0`; component state, optimistic conflict handling, service API wiring, AbortSignal propagation, client-side SHA-256 verification |
| **Playwright Real-Browser E2E** | `npm run test:e2e` (`e2e/*.spec.ts`) | Isolated Express API + worker + SSR/Vite preview (`agree2met_test`, Redis `/1`, `agree2met-test`, Mailpit, `AI_PROVIDER=fake`) | `reuseExistingServer: false`; strict fail-closed `assertIsolatedTestEnvironment()`; Mailpit & UI polling without fixed sleeps (`workers: 1`) |

---

## 2. Fail-Closed Test Environment Isolation (`11A.1`)

Destructive test setup (`npm --prefix server run test:prepare`), Vitest setup (`server/tests/setup.ts`), Playwright global setup (`e2e/global-setup.ts`), and cleanup helpers (`server/tests/helpers/poll.ts`) call `assertIsolatedTestEnvironment()` (`server/src/utils/test-guard.ts`). Execution aborts immediately with an explicit error unless **all** invariants hold:

1. `NODE_ENV === 'test'` (never `'development'` or `'production'`).
2. `DATABASE_URL` targets a PostgreSQL database name ending in `_test` (e.g., `agree2met_test`, never `agree2met_db`).
3. `STORAGE_BUCKET` ends with `-test` or contains `.test` (e.g., `agree2met-test`, never `agree2met-dev`).
4. `REDIS_URL` uses DB index `>= 1` (`redis://localhost:6379/1`) and/or `REDIS_KEY_PREFIX` ends with `_test` (`agree2met_test`).
5. Destructive helpers also check an explicit `testOnlyConfirmed` flag and never silently fall back to development `.env` credentials (`server/src/config/env.ts` prioritizes `server/.env.test` in `test` mode).

---

## 3. Anti-Flakiness, Factories & Sleep-Ban Policy (`11A.2`, `11A.5`)

- **No Arbitrary Sleeps in Tests:** ESLint enforces `no-restricted-syntax` rules in `server/.eslintrc.json`, `server/.eslintrc.e2e.json` (`npm --prefix server run lint:e2e`), and `client/eslint.config.js` banning `setTimeout(...)` and Playwright `page.waitForTimeout(...)` inside test suites (`server/tests/**`, `client/src/test/**`, `e2e/**`).
- **Condition-Driven Polling:** Async background jobs, Mailpit deliveries, worker completions, and UI state transitions use `pollUntil(...)` (`server/tests/helpers/poll.ts`) or `e2e/helpers/mailpit.ts` with bounded timeouts and clear last-error diagnostics.
- **Deterministic Factories:** `server/tests/helpers/factories.ts` creates isolated orgs, multi-role users, categories, agreements, parties, attachments, and signed tokens using monotonic sequence counters instead of ad-hoc inline SQL or shared mutable seed rows.
- **Zero Retries Locally & Consistent Pass Policy:** Both `server/vitest.config.ts` and `client/vitest.config.ts` enforce `retry: 0` (`retries: 0` in `playwright.config.ts`). Part 1 verification requires **3 consecutive local runs** of `npm --prefix server test` without clearing/ignoring intermittent failures, and zero `.skip` or `.only` markers (`git grep -nE "\.(skip|only)\(" -- server/tests client/src e2e`).

---

## 4. V8 Coverage Targets (`11A.3`)

- Coverage instrumentation uses `@vitest/coverage-v8` (`npm --prefix server run test:coverage` and `npm --prefix client run test:coverage`).
- **Target thresholds:**
  - **>= 90% lines and branches** on security-critical server modules (`auth.middleware.ts`, `auth.service.ts`, `csrf.middleware.ts`, `permissions.ts`, `lifecycle.ts`, `signing.service.ts`, `audit.service.ts`, `redactor.ts`, `file-validator.ts`, `crypto.util.ts`, `password.util.ts`).
  - **>= 80% lines** across overall service modules (`server/src/services/**` and `client/src/services/**`).
- Current measured numbers and any remaining module gaps are tracked honestly per run in [`DEVELOPMENT_PROGRESS.md`](../DEVELOPMENT_PROGRESS.md).

---

## 5. Static Security, Secret Scanning & CI Gates (`11C`, `11H`)

- **SAST:** `npm --prefix server run lint:security` runs `eslint-plugin-security` rules across `server/src` (`server/.eslintrc.security.json`), failing CI on critical ReDoS (`security/detect-unsafe-regex`) or eval/child-process injection errors.
- **Repository Secret & License Hygiene:** `npm --prefix server run security:scan` (`server/scripts/security-checks.ts`) scans both the working tree and full git commit history for leaked private keys/provider tokens/connection credentials, flags any tracked non-example `.env` files, and audits runtime dependencies in `server/` and `client/` against restricted copyleft licenses (`GPL`, `AGPL`, `SSPL`, `CPL`, `EUPL`).
- **Runtime Vulnerability Audits:** `npm --prefix client audit --omit=dev --audit-level=high` and `npm --prefix server audit --omit=dev` (see [`docs/SECURITY_TEST_REPORT.md`](./SECURITY_TEST_REPORT.md) for active `zod` major-upgrade tracking).
- **CI Workflow & PR Controls (`.github/`):** `.github/workflows/ci.yml` executes lint/typecheck/SAST/secret checks, client coverage + build, server coverage + build against ephemeral Docker services (`postgres:16-alpine`, `redis:7-alpine`, `zenko/cloudserver:latest`, `axllent/mailpit:latest`), and Playwright E2E, paired with `.github/dependabot.yml`, `.github/PULL_REQUEST_TEMPLATE.md`, and `.github/CODEOWNERS`.
- **Reliability, Failure Injection & Recovery (`11G`):** Guarded scripts under [`ops/recovery/`](../ops/recovery/) verify full `pg_dump -Fc` + S3 bucket mirror backup/restore parity (`25,137` agreements, `5,467` objects), live outage recovery across Redis/Postgres/Storage/SMTP/Worker `SIGKILL`/Chromium kill/HTTP drain/pool exhaustion, separated `/health/live` and `/health/ready` probes, end-to-end `requestId` tracing from Express through BullMQ to worker logs, and clean `prisma migrate deploy` upgrades from `phase-09-complete`, backed by [`server/tests/integration/reliability-resilience.test.ts`](../server/tests/integration/reliability-resilience.test.ts) and [`docs/RELIABILITY_REPORT.md`](./RELIABILITY_REPORT.md).
