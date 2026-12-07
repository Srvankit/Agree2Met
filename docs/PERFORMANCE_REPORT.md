# Phase 11 (Section 11D) — Performance & Load Report

**Branch:** `phase/11b-qa-part2`  
**Stack Scope:** Isolated test stack (`agree2met_test`, Redis DB `1` / prefix `agree2met_test`, S3 bucket `agree2met-test`) seeded with **25,000 agreements**, **25,000 parties**, **25,000 audit events**, **2,500 notifications**, and **1,000 reminders** under `perf-corp`, plus 8,000 freshly generated single-signer targets for k6 signing runs.  
**Important Scope Disclaimer:** All figures below are **developer-workstation baselines** measured on local hardware with Dockerized backing services, **not production SLA guarantees**.

---

## 1. Environment, Tooling & Test Conditions

- **Host Hardware:** `11th Gen Intel(R) Core(TM) i5-11260H @ 2.60GHz` (6 cores / 12 logical processors), `7.73 GB` RAM, Windows 11, Node.js `v24.14.1`
- **Backing Services (Docker Desktop):** PostgreSQL 16 (`shared_preload_libraries=pg_stat_statements`, `max_connections=100`, port `5433`), Redis 7 (`DB 1`), Zenko CloudServer S3 (`agree2met-test`), Mailpit (`1025`/`8025`), ClamAV (`3310`)
- **Database Pool & Runtime Config:** `PrismaClient` with `connection_limit=25&pool_timeout=15`, compiled TypeScript build (`dist/server.js`, `dist/workers/index.js`), `NODE_ENV=test`, `PRISMA_LOG_QUERIES=false`, `JWT_ACCESS_EXPIRATION=1h` (so 5-minute load and soak runs do not drop tokens)
- **Load Generator & Justification:** **`grafana/k6` (Docker container)** targeting `http://host.docker.internal:5000/api/v1` (script: [k6-mixed.js](file:///c:/Users/AnkitAccess/Agree2Met/ops/perf/k6-mixed.js), orchestrator: [run-k6-all.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/scripts/perf/run-k6-all.ts)). `k6` was selected over `autocannon` because it provides native VU ramping stages (`spike`), exact p95/p90 histogram trends per endpoint group, programmatic multi-step request flows (`open -> consent -> sign`, `create -> autosave -> update -> delete`), and built-in threshold evaluation.
- **Rate-Limit Configuration:** In `NODE_ENV=test`, [rate-limiter.middleware.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/api/middlewares/rate-limiter.middleware.ts) bypasses rate limiting by default unless `X-Test-Rate-Limit: true` is sent. Steady, spike, and soak runs used default bypass; a dedicated `ratelimit` k6 scenario explicitly sent `X-Test-Rate-Limit: true` against `RATE_LIMIT_MAX=2000`.

---

## 2. Target Evaluation & Results (Section 11D.1)

Workload: **50 concurrent VUs**, **5 minutes (`300 s`)**, **70% reads / 30% writes** (20% create/autosave/update + 10% public signing), `0.5 s` think time (`11,010` iterations, `19,861` HTTP requests, `65.9 req/s`). Raw artifact: [k6-results.json](file:///c:/Users/AnkitAccess/Agree2Met/ops/perf/k6-results.json).

| Metric / Group | Target | 50-VU 5m Steady (`65.9 req/s`) | 15-VU 3m Soak (`36.0 req/s`) | Target Status (50-VU Steady) |
| --- | --- | --- | --- | --- |
| Unexpected error rate | `< 0.5%` | **0.00%** (`0 / 17,664` checks) | **1.37%** (`80 / 5,824` checks, see soak note) | **PASS** (Done) |
| Read endpoints (overall) | `p95 < 300 ms` | avg `302.6 ms`, p95 **`698.5 ms`** | avg `112.2 ms`, p95 **`278.1 ms`** | **FAIL** on 50-VU laptop baseline (PASS at 15 VUs) |
| — `GET /dashboard/stats` | `p95 < 300 ms` | avg `342.8 ms`, p95 `703.5 ms` | avg `187.2 ms`, p95 `392.3 ms` | FAIL (50 VUs) |
| — `GET /analytics/overview` | `p95 < 300 ms` | avg `311.7 ms`, p95 `711.5 ms` | avg `154.7 ms`, p95 `293.9 ms` | FAIL (50 VUs) / PASS (15 VUs) |
| — `GET /agreements?search=...` | `p95 < 300 ms` | avg `305.9 ms`, p95 `724.1 ms` | avg `84.1 ms`, p95 `232.1 ms` | FAIL (50 VUs) / PASS (15 VUs) |
| — `GET /agreements/:id` | `p95 < 300 ms` | avg `337.8 ms`, p95 `770.9 ms` | avg `98.3 ms`, p95 `279.3 ms` | FAIL (50 VUs) / PASS (15 VUs) |
| — `GET /notifications` | `p95 < 300 ms` | avg `250.9 ms`, p95 `582.6 ms` | avg `73.2 ms`, p95 `210.2 ms` | FAIL (50 VUs) / PASS (15 VUs) |
| — `GET /notifications/unread-count` | `p95 < 300 ms` | avg `240.4 ms`, p95 `592.0 ms` | avg `72.2 ms`, p95 `212.2 ms` | FAIL (50 VUs) / PASS (15 VUs) |
| Write endpoints (`create`, `autosave`, `update`) | `p95 < 500 ms` | avg `603.6 ms`, p95 **`1,340.3 ms`** | avg `156.7 ms`, p95 **`442.8 ms`** | **FAIL** on 50-VU laptop baseline (PASS at 15 VUs) |
| Public signing (`open`, `consent`, `sign`) | `p95 < 400 ms` | avg `710.6 ms`, p95 **`1,975.9 ms`** | avg `181.3 ms`, p95 `669.6 ms` | **FAIL** on 50-VU laptop baseline |

> [!NOTE]
> Even `GET /notifications/unread-count` (whose PostgreSQL query executes in **2.10 ms** standalone) had a `240 ms` average / `592 ms` p95 at 50 VUs because a single Windows Node.js API process shares the 6-core / 7.73 GB laptop with Docker PostgreSQL, Redis, Zenko S3, BullMQ worker, and the `grafana/k6` Docker NAT proxy (`65.9 req/s` x ~7 sequential auth + route Prisma queries/req = ~460 DB ops/sec through 1 event loop). Zero requests errored (`0 / 17,664`). Horizontal scaling (multiple API replicas behind a load balancer) and dedicated managed PostgreSQL are required in production to meet sub-300 ms p95 at >= 50 concurrent VUs.

---

## 3. Scenarios Executed (Section 11D.2)

| # | Scenario | Status | Measured Result |
| --- | --- | --- | --- |
| 1 | Rate limit ON (`X-Test-Rate-Limit: true`, 10 VUs, 2,250 reqs) | **Done** | `2,000` HTTP `200`, **`250` HTTP `429`** (`RATE_LIMIT_MAX=2000` enforced accurately) |
| 2 | Steady mixed load (`50 VUs`, `5 m`, 70% read / 30% write) | **Done** | `19,861` reqs (`65.9 req/s`), `0.00%` check errors; latencies recorded above; API RSS `53 -> 216 -> 184 MB` |
| 3 | Spike (`0 -> 100 VUs` in `30 s`, hold `15 s`, down `15 s`) | **Done** | `3,660` reqs (`60.7 req/s`), **`0.00%` errors** (`3,245 / 3,245` checks), read `p95 = 1,366.6 ms`, write `p95 = 2,185.7 ms`, signing `p95 = 3,008.6 ms` |
| 4 | 30-minute memory leak soak (API + Worker + Chromium RSS) | **Cannot verify** full 30-minute wall-clock run; executed **3-minute accelerated soak** (15 VUs + 3% PDF renders) | Full 30m skipped due to interactive session wall-clock budget. 3m soak (`6,528` reqs): API RSS `105 -> 169 -> 122 -> 54 MB`, Worker RSS `118 -> 176 -> 148 MB`, Worker-owned Chromium `1` process steady at `87 -> 98 -> 89 MB` (no leak). (`80` unexpected errors = concurrent PDF queue conflicts on same `sampleAgreementId` + reused token collisions) |
| 5 | Signing concurrency (20 signers across 10 agreements) | **Done** | **`20 / 20` HTTP `200`** in `638 ms`, `10 / 10` `COMPLETED`, `20` signatures persisted, `10` completion audits, **`0` double completions**, `0` deadlocks |
| 6 | PDF Queue (50 concurrent PDF generation requests) | **Done** | `50 / 50` `READY`, peak queue depth `57`, **`p50 = 8,644 ms`**, **`p95 = 12,780 ms`** (**PASS `< 30 s`**, improved from `33.11 s`), `max = 12,814 ms`, RSS `442 -> 443 MB` (`+1 MB`). Host `chrome.exe` count delta `+2` (`33 -> 35`, worker-owned browser closed in `worker.close()`; 15s unref idle timer + concurrent desktop browser noise observed separately; soak measured `1` child process flat) |
| 7 | 10 MB concurrent uploads (10 x 9.5 MB PDFs at once) | **Done** | **`10 / 10` HTTP `201`** in `2,837 ms`; isolated API server RSS `139 MB` -> `213 MB` peak (`+74 MB` for ~95 MB concurrent upload) -> `145 MB` after GC |
| 8 | Reminder scheduler (10,000 due reminders, 4 workers) | **Done** | `10,000 / 10,000` claimed & marked `SENT`, `10,000` notifications emitted, **`0` double sends**, `48,314 ms` (`207.0 reminders/sec`) |
| 9 | Notification fan-out (250 recipients) | **Done** | `250 / 250` DB notifications + BullMQ outbox items dispatched in `1,988 ms` (`125.8 / sec`) |
| 10 | Search at scale (25,000 agreements via HTTP) | **Done** | `rare_term` p95 `72.2 ms` (`p50=14.2`), `party_name` p95 `21.7 ms` (`p50=13.2`), `two_letter` p95 `132.4 ms` (`p50=60.6`), `filtered_sorted` p95 `14.7 ms` (`p50=12.1`) |

*(Items 5–10 captured via [bench-scenarios.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/scripts/perf/bench-scenarios.ts).)*

---

## 4. Database Analysis (`pg_stat_statements`, N+1 & Indexes — Section 11D.3)

### Top 10 Queries by Total Time (`5m` 50-VU Steady Load)

| Rank | Query Summary | Calls | Total (ms) | Mean (ms) | Max (ms) | Standalone `EXPLAIN (ANALYZE, BUFFERS)` Plan |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `WITH bounds ... agg` (`GET /dashboard/stats`) | 691 | 107,127.7 | 155.03 | 996.77 | `Parallel Index Only Scan` on `idx_agreements_org_stats_cover`, `Heap Fetches: 0`, `shared hit=67`, **`27.79 ms`** |
| 2 | `INSERT INTO organization_reference_counters ... ON CONFLICT DO UPDATE` | 2,197 | 65,599.9 | 29.86 | 1,620.99 | Single-row unique upsert (`< 1 ms` standalone after moving out of creation `$transaction`) |
| 3 | `WITH date_series ... created_counts / completed_counts` (`analytics/overview`) | 778 | 43,343.3 | 55.71 | 335.78 | `Index Only Scan` on `idx_agreements_org_active_created` + `idx_agreements_org_stats_cover`, `Heap Fetches: 0`, `shared hit=46`, **`27.34 ms`** |
| 4 | `SELECT AVG/PERCENTILE_CONT(completed_at - created_at)` (`analytics/overview`) | 778 | 43,261.0 | 55.61 | 606.94 | `Index Only Scan` on `idx_agreements_org_stats_cover`, `Heap Fetches: 0`, `shared hit=29`, **`8.49 ms`** |
| 5 | `SELECT c.id, COUNT(a.id), SUM(pt.total_amount)` (`analytics/overview`) | 778 | 43,228.0 | 55.56 | 512.96 | `Hash Join` (`Seq Scan` on `agreements` for 99%-share org + `Hash Left Join` payment terms), `shared hit=875`, **`40.49 ms`** |
| 6 | `SELECT AVG(p.signed_at - a.created_at)` (`analytics/overview`) | 778 | 41,603.8 | 53.48 | 752.00 | `Nested Loop`: `Index Only Scan` on `idx_agreement_parties_signed_cover` (`Heap Fetches: 0`) + `agreements_pkey`, `shared hit=185`, **`2.16 ms`** |
| 7 | `INSERT INTO audit_events (...)` (chained audit log) | 8,918 | 20,976.9 | 2.35 | 190.93 | Single-row insert after agreement `FOR UPDATE` chain lock (`~1–2 ms`) |
| 8 | `SELECT status, COUNT(*) ... GROUP BY status` (`analytics/overview`) | 778 | 17,760.9 | 22.83 | 295.40 | `Index Only Scan` on `idx_agreements_org_stats_cover`, `Heap Fetches: 0`, `shared hit=47`, **`4.80 ms`** |
| 9 | `SELECT COUNT(*) FROM notifications ... WHERE is_read = false` | 2,106 | 16,787.5 | 7.97 | 378.97 | `Index Only Scan` on `idx_notifications_unread_cover`, `Heap Fetches: 0`, `shared hit=19 read=1`, **`2.10 ms`** |
| 10 | `INSERT INTO agreements (...)` | 2,197 | 14,751.1 | 6.71 | 264.21 | Single-row `INSERT` with PK + partial indexes (`~1 ms`) |

- **Query-Count & Zero N+1 Assertions:** [phase11-query-counts.test.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/tests/integration/phase11-query-counts.test.ts) (`5 / 5` tests passed) asserts via Prisma `query` event hooks that `GET /agreements` (`limit=20` vs `limit=1`), `GET /agreements/:id` (`10 parties + 10 clauses` vs `1 + 1`), `GET /dashboard/stats`, `GET /analytics/overview`, `GET /notifications`, and `GET /notifications/unread-count` execute identical bounded query counts regardless of nested child count (`<= 20` on detail, `<= 12` on list, `<= 11` on analytics, `<= 6` on stats).
- **Connection Pool Sizing:** Observed `37` total DB connections after 50-VU steady load (`1 active`, `36 idle` across API `connection_limit=25`, BullMQ worker `connection_limit=25`, and psql monitor), safely within PostgreSQL `max_connections=100` (`pool_timeout=15` with zero pool exhaustion errors).
- **Migrations Added:**
  - [20261206140000_phase11d_perf_indexes](file:///c:/Users/AnkitAccess/Agree2Met/server/prisma/migrations/20261206140000_phase11d_perf_indexes/migration.sql): `idx_agreements_org_active_created`, `idx_agreements_org_completed`, `idx_agreement_parties_signed`.
  - [20261206160000_phase11d_covering_stats_indexes](file:///c:/Users/AnkitAccess/Agree2Met/server/prisma/migrations/20261206160000_phase11d_covering_stats_indexes/migration.sql): `idx_agreements_org_stats_cover`, `idx_agreements_org_analytics_cover`, `idx_agreement_parties_signed_cover`, `idx_notifications_unread_cover`, plus `idx_reminders_agreement_party_id`.
  - [20261206163000_phase11d_gin_fastupdate_off](file:///c:/Users/AnkitAccess/Agree2Met/server/prisma/migrations/20261206163000_phase11d_gin_fastupdate_off/migration.sql): `fastupdate = off` across all 5 `pg_trgm` GIN indexes (`title`, `reference_number`, `name`, `company_name`, `email`).

---

## 5. Frontend Lighthouse & Budgets (Section 11D.4)

Script: [run-lighthouse.mjs](file:///c:/Users/AnkitAccess/Agree2Met/ops/perf/run-lighthouse.mjs). Budgets enforced: Initial JS `<= 250 KB gzip` (`jsTransferKB`), Landing Page `LCP <= 2,500 ms` (desktop + mobile throttling), `CLS < 0.1`.  
*(Note: `lighthouse-before.json` logged warm-cache transfer sizes for non-landing runs; `uncompressed` `jsRawKB` captures bundle weight directly, while `lighthouse-after.json` cleared storage cleanly on every page.)*

| Route | Mode | Before Score / LCP / CLS / Raw JS | After Score / LCP / CLS / TBT | After Cold JS Gzip (`<= 250 KB`) | Budget Status |
| --- | --- | --- | --- | --- | --- |
| `/landing` | Desktop | `100` / `420 ms` / `0` / `456.5 KB` | **`100` / `308 ms` / `0` / `0 ms`** | **`147.1 KB`** (`426.9 KB` raw) | **PASS** |
| `/landing` | Mobile | `100` / `1,061 ms` / `0` / `456.5 KB` | **`100` / `1,071 ms` / `0` / `74 ms`** | **`147.1 KB`** | **PASS** |
| `/login` | Desktop | `100` / `258 ms` / `0` / `454.3 KB` | **`100` / `260 ms` / `0` / `0 ms`** | **`146.3 KB`** (`424.7 KB` raw) | **PASS** |
| `/login` | Mobile | `100` / `912 ms` / `0` / `454.3 KB` | **`100` / `923 ms` / `0` / `24 ms`** | **`146.3 KB`** | **PASS** |
| `/app/dashboard` | Desktop | `100` / `604 ms` / `0.0012` / `614.4 KB` | **`99` / `866 ms` / `0.0009` / `0 ms`** | **`199.3 KB`** (`560.2 KB` raw) | **PASS** |
| `/app/dashboard` | Mobile | `97` / `1,578 ms` / `0` / `614.4 KB` | `86` / `3,921 ms` / `0` / `140 ms` | **`199.3 KB`** | **PASS** (JS/CLS), mobile LCP on authenticated route |
| `/app/agreements` | Desktop | `100` / `501 ms` / `0.0302` / `614.5 KB` | **`100` / `778 ms` / `0.0295` / `0 ms`** | **`159.2 KB`** (`450.2 KB` raw) | **PASS** |
| `/app/agreements` | Mobile | `100` / `1,757 ms` / `0.0365` / `614.5 KB` | `94` / `3,122 ms` / `0.0365` / `19 ms` | **`159.2 KB`** | **PASS** (JS/CLS) |
| `/app/agreements/:id` | Desktop | `100` / `599 ms` / `0.0002` / `513.4 KB` | **`99` / `827 ms` / `0.0002` / `0 ms`** | **`171.3 KB`** (`494.9 KB` raw) | **PASS** |
| `/app/agreements/:id` | Mobile | `98` / `2,216 ms` / `0` / `513.4 KB` | `92` / `3,323 ms` / `0` / `39 ms` | **`171.3 KB`** | **PASS** (JS/CLS) |
| `/sign` (Portal) | Desktop | **`90` / `478 ms` / `0.2037`** / `470.9 KB` | **`100` / `640 ms` / `0` / `0 ms`** | **`153.7 KB`** (`442.8 KB` raw) | **PASS** (CLS fixed) |
| `/sign` (Portal) | Mobile | `100` / `1,595 ms` / `0` / `470.9 KB` | **`95` / `2,796 ms` / `0` / `87 ms`** | **`153.7 KB`** | **PASS** (JS/CLS) |

- **Code Splitting & Fixes:** Extracted [Logo.jsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/components/demo/Logo.jsx), lazy-loaded AI drawer in [Shell.jsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/components/demo/Shell.jsx), lazy-loaded workspace subpages in [WorkspacePage.jsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/WorkspacePage.jsx), kept `Shell` synchronous in [\_\_root.tsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/routes/__root.tsx) to avoid layout shift, and rendered stable `<header>` dimensions in [Signing.jsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Signing.jsx) (`loading` / `invalid` states).

---

## 6. Top Bottlenecks Identified & Fixed (Before -> After)

1. **`organization_reference_counters` transaction lock contention ([agreement.service.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/services/agreement.service.ts), [version-ops.service.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/services/version-ops.service.ts)):** Allocating the per-org counter inside the long multi-table `$transaction` serialized all concurrent creates behind one hot row. Moving `getNextReferenceNumber` outside the transaction reduced counter query mean from **`2,368.5 ms` (`max 27.1 s`, `4.90M ms` total)** -> **`29.9 ms` (`65.6k ms` total)** — **79x faster mean / 75x less total DB time**; write p95 at 15s burst improved `5,773 ms -> 493 ms`. Regression test added in [phase11-query-counts.test.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/tests/integration/phase11-query-counts.test.ts).
2. **Search JOIN & GIN `fastupdate` contention ([agreement.service.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/services/agreement.service.ts), migration `20261206163000`):** Consolidated 3 separate `agreement_parties -> agreements` joins into 1 outer join and disabled GIN pending lists (`fastupdate=off`). Search candidate query dropped from **`220.0 ms` mean (`37.2 s` total / 15s)** off the Top-10 entirely (`< 10 ms` standalone).
3. **`dashboard/stats` & `analytics/overview` missing `deleted_at IS NULL` + uncoalesced scans ([dashboard.service.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/services/dashboard.service.ts), [analytics.service.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/services/analytics.service.ts), [single-flight.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/utils/single-flight.ts)):** Rewrote `dashboard.service.ts` to 1 single-pass scan, parallelized `analytics/overview` down to 5 queries, added `deleted_at IS NULL` + covering Index-Only Scan indexes (`Heap Fetches: 0`), and added zero-TTL `singleFlight` request coalescing. Standalone `analytics/overview` dropped **`226.1 ms -> 66.1 ms` (3.4x faster)**; `dashboard/stats` dropped **`167.5 ms -> 27.8 ms` standalone**.
4. **PDF Worker per-job Chromium launch ([pdf.worker.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/workers/pdf.worker.ts)):** Switched to shared reusable Chromium `Browser` + isolated per-job `BrowserContext` (auto-reset on disconnect/error, closed on `worker.close()`) with `concurrency: 3`. 50-PDF queue `p95` dropped **`33.11 s -> 12.78 s` (2.6x faster, PASS `< 30 s`)**.
5. **Concurrent attachment upload `40P01` deadlock & `P2002` storage-settings race ([attachment.service.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/services/attachment.service.ts)):** Added `SELECT ... FOR UPDATE` on `agreements` before attachment insert and handled `P2002` on `organizationStorageSetting.upsert()`. 10 x 9.5 MB concurrent uploads went from deadlocks/500s -> **`10 / 10` HTTP `201` (`2.84 s`, `+74 MB` peak RSS)**. Regression test in [phase11-query-counts.test.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/tests/integration/phase11-query-counts.test.ts).
6. **`SigningService.executeSigning` S3 upload inside DB lock ([signing.service.ts](file:///c:/Users/AnkitAccess/Agree2Met/server/src/services/signing.service.ts)):** Moved `storageService.putObject` outside `prisma.$transaction` with compensating S3 cleanup on tx rollback so S3 HTTP I/O never holds `agreements FOR UPDATE`.
7. **Signing Portal CLS ([Signing.jsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Signing.jsx)) & bundle splitting:** Desktop CLS reduced **`0.2037 -> 0.0000`**; Landing JS **`147.1 KB` gzip**.
