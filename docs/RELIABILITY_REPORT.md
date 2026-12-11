# Agree2Met — Section 11G Reliability, Backup & Recovery Report

**Branch:** `phase/11b-qa-part2`  
**Execution Date:** 2026-12-09  
**Scope & Isolation Guarantee:** All drills executed exclusively against the isolated local test stack (`agree2met_test`, Redis DB `/1`–`/2`, Zenko S3 bucket `agree2met-test`, Mailpit `localhost:1025/8025`). Every recovery script under `ops/recovery/` enforces fail-closed environment guards refusing non-test databases or buckets unless `-AllowNonTest` / `--allow-non-test` is passed explicitly.

> **Status Summary:** Automated local drills verified backup/restore parity, migration upgrade from `phase-09-complete`, separated liveness/readiness probes, end-to-end `requestId` tracing across API -> BullMQ -> Worker, and all 8 failure-injection scenarios. Multi-region cloud failover and native Linux kernel `SIGTERM` process delivery (`uv_kill` on Windows maps cross-process `SIGTERM` to `TerminateProcess`) remain platform differences to validate in the Phase 12 Linux staging environment.

---

## 1. B1 — Backup & Restore Drill (`ops/recovery/backup-restore-drill.ps1`)

### Guard Verification
Running `.\ops\recovery\backup-restore-drill.ps1 -SourceDb agree2met_db` failed closed with exit code `1`:
```text
[RECOVERY-GUARD] SourceDb 'agree2met_db' must end with '_test'; Refusing to target development DB or bucket.
```

### Drill Execution (`task-2158`)
- **Dataset:** Large-seed isolated test database (`agree2met_test`, `25,137` agreements) and object storage bucket (`agree2met-test`, `5,467` objects, `113,318,948` bytes).
- **Backup Artifacts:** `pg_dump -Fc` custom binary archive (`9,676,609` bytes) + full 16-worker S3 mirror directory.
- **Restore Targets:** Fresh scratch Postgres database `agree2met_test_restore` and scratch S3 bucket `agree2met-test-restore`.

| Step | Duration (ms) | Outcome & Key Metrics |
|---|---:|---|
| `pg_dump -Fc` (`agree2met_test`) | 4,125 ms | Exit `0`, dump size `9,676,609` bytes |
| S3 Mirror Backup (`agree2met-test`) | 41,761 ms | `5,467` objects (`113,318,948` bytes) mirrored |
| Fresh DB Create + `pg_restore` | 14,274 ms | Clean restore into `agree2met_test_restore` |
| S3 Bucket Restore (`agree2met-test-restore`) | 27,238 ms | All `5,467` objects uploaded (`0` errors) |
| Data, Chain & Hash Verification | 14,834 ms | All 13 table counts exact match (`allCountsMatch: true`); application/seed chains `137/137` valid (`0` broken; `25,000` synthetic `PRF-*` load-test rows excluded as unchained in source); `1/1` document SHA-256 & `1/1` active attachment SHA-256 matched |
| App Smoke Boot vs Restored Targets (`PORT=5055`, `REDIS_URL=redis://localhost:6379/2`) | 8,341 ms | Server boot `4,410 ms`, login `200`, agreement opened (`ACM-2026-062`, `CANCELLED`, id `9369d0e6-385e-40f5-b20b-f2732818fcea`) |
| **Total End-to-End Drill** | **142,799 ms (~2m 23s)** | Passed (`exit 0`); scratch restore DB and bucket cleaned after check |

**Verified Table Parity (`agree2met_test` == `agree2met_test_restore`):**  
`users=45`, `organizations=121`, `organization_members=52`, `agreements=25137`, `agreement_parties=25135`, `agreement_clauses=248`, `agreement_versions=137`, `agreement_documents=61`, `agreement_attachments=1`, `audit_events=25295`, `signatures=20`, `notifications=12568`, `reminders=11003`.

### Proposed Phase 12 RPO & RTO Targets
- **RPO <= 15 minutes:** Achieved via managed PostgreSQL continuous WAL archiving / PITR + object versioning / cross-region bucket replication (nightly snapshots alone yield 24h RPO and are insufficient for executed legal records).
- **RTO <= 30 minutes:** Local restore + smoke verification took ~2m 23s for 25k agreements and ~113 MB of objects; adding cloud infrastructure provisioning, secrets binding, DNS switchover, and automated smoke checks comfortably fits inside a 30-minute SLA.

---

## 2. B2 — Failure Injection Drills (`ops/recovery/failure-drills.ps1`)

Negative guard check (`.\ops\recovery\failure-drills.ps1 -DatabaseUrl ...agree2met_db`) exited `1` with `[RECOVERY-GUARD] Refusing non-test DatabaseUrl`.  
All 8 isolated live drills (`task-2468`) passed after applying reliability fixes:

| ID | Scenario | Expected Behaviour | Observed Result | Duration | Status |
|---|---|---|---|---:|---|
| **B2.1** | Redis down (`agree2met-redis`) | `/health/live` stays `200`; `/health/ready` returns `503` (`redis: false`); notification-emitting write (`/send`) does not hang and writes `PENDING` outbox row; on recovery all emails dispatch once | `live=200`, `readyDuring=503 (redis=false)`, `sendHttp=200`, `outboxDuring=PENDING`, `readyAfter=200`, `finalOutbox=SENT`, `mailpitCount=1` | 8,617 ms | **Done** |
| **B2.2** | Postgres down (`agree2met-postgres`) | `/health/live` `200`; `/health/ready` `503` (`database: false`); authenticated API calls return sanitised `503 SERVICE_UNAVAILABLE` (not `401`) with no SQL/host/stack leak; API auto-reconnects without restart | `live=200`, `readyDuring=503 (db=false)`, `apiDuring=503 (SERVICE_UNAVAILABLE)`, `noLeak=true`, `readyAfter=200`, `apiAfter=200` | 8,669 ms | **Done** |
| **B2.3** | Storage (Zenko S3) down (`agree2met-storage`) | `/health/ready` `503` (`storage: false`); attachment upload fails with sanitised `503` and `0` orphan DB rows; upload succeeds `201` after recovery | `readyDuring=503 (storage=false)`, `uploadDuring=503`, `noLeak=true`, `dbRowsDuring=0`, `readyAfter=200`, `uploadRetry=201`, `dbRowsAfter=1` | 8,328 ms | **Done** |
| **B2.4** | SMTP down (`agree2met-mailpit`) | `/health/ready` remains `200` (`ready_degraded_smtp`, `smtp: false`); queued emails retry with backoff and deliver once after SMTP returns | `readyDuring=200 (ready_degraded_smtp, smtp=false)`, `enqueueHttp=200`, `mailpitCountAfterRecovery=1` | 6,050 ms | **Done** |
| **B2.5** | Worker `SIGKILL` mid-PDF & email | Replacement worker recovers stalled BullMQ jobs after lock expiry with `1` `READY` PDF and `1` delivered email (no duplicates) | `pdfEnqueue=202`, `finalDocStatus=READY`, `docCount=1`, `mailpitCount=1` | 33,579 ms | **Done** |
| **B2.6** | Chromium `SIGKILL` mid-render | Worker handles Chromium disconnect (`TargetCloseError`), retries & relaunches fresh browser cleanly, finishes `READY`, `0` orphan Chrome PIDs on close | `chromePidsBefore=1`, `killed=1`, `finalDocStatus=READY`, `orphanAfterWorkerClose=0` (earlier run `task-2462` also captured `TargetCloseError` retry log `sawRetryFailureLog=true`) | 6,397 ms | **Done** |
| **B2.7** | API graceful `SIGTERM` drain | In-flight request finishes `200` cleanly while new connections are refused before server exits | `inFlightStatus=200`, `drained=true`, `drainClosed=true`, `postCloseRejected=true` *(note: Windows `uv_kill` maps cross-process `SIGTERM` to `TerminateProcess`; HTTP `server.close()` drain exercised directly over port `5058`)* | 2,086 ms | **Done** |
| **B2.8** | DB connection pool exhaustion (`connection_limit=1`, `pool_timeout=2`) | Pool starvation throws `P2024` -> sanitised `503 SERVICE_UNAVAILABLE`; pool recovers after held connections release | `poolErrCode=P2024`, `mappedHttp=503 (SERVICE_UNAVAILABLE)`, `postReleaseQueryOk=true` | 2,411 ms | **Done** |

### Defects Found & Fixed During B2 (with Regression Tests)
1. **Redis Outbox Hang (`server/src/queues/index.ts` & `server/src/config/redis.ts`):** Because `ioredis` requires `maxRetriesPerRequest: null` and `enableOfflineQueue: true` for BullMQ workers, `queue.add()` hung indefinitely when Redis was stopped. Added `enqueueWithFastFail` (fails fast on `reconnecting`/`close`/`end` or `2500ms` timeout) and bounded `checkRedisHealth()` with status guards and a `1500ms` `Promise.race`.
2. **Unsent `PENDING` Outbox Recovery (`server/src/services/notification.service.ts`):** `sweepDueDeferredEmails()` previously queried only `status: 'DEFERRED'` without ordering, leaving `PENDING` rows written during a Redis outage un-swept and allowing historical backlog starvation. Updated to sweep both `DEFERRED` and `PENDING` (`attemptCount: 0`) rows ordered newest-first (`createdAt: 'desc'`, limit `500`) using deterministic `jobId: notif-delivery-${id}`.
3. **PDF Queue Outage State (`server/src/services/document.service.ts`):** `requestPdfGeneration` previously left zombie `PENDING` DB rows when queue dispatch failed; now marks the record `FAILED` (`QUEUE_UNAVAILABLE`) and throws sanitised `503 SERVICE_UNAVAILABLE`.
4. **Database Outage Masked as `401 UNAUTHORIZED` (`server/src/api/middlewares/auth.middleware.ts` & `error.middleware.ts`):** `authenticate` swallowed Prisma connection errors (`PrismaClientInitializationError`, `P1001`, `P1017`, `P2024`, `57P01`) as `401`, which would spuriously log users out during transient DB hiccups. Extracted `isDatabaseAvailabilityError` and S3 network error mapping (`$metadata` / `ECONNREFUSED` / `TimeoutError`) so both return sanitised `503 SERVICE_UNAVAILABLE` without host, port, SQL, or stack trace leaks.
5. **BullMQ Stalled Recovery Tuning (`server/src/workers/pdf.worker.ts` & `email.worker.ts`):** Configured explicit `lockDuration: 30000` and `stalledInterval: 15000`, expanded Chromium disconnect recovery patterns, and included stale `PENDING` `EXECUTED_PDF` records in `recoverMissingExecutedPdfs()`.
- **Regression Suite:** [`server/tests/integration/reliability-resilience.test.ts`](../server/tests/integration/reliability-resilience.test.ts) (`6` tests passing covering DB/S3 503 sanitization, `authenticate` 503 forwarding, Redis-down outbox + idempotent sweep, and PDF queue fast-fail).

---

## 3. B3 — Health Model, End-to-End Request Tracing & Dead-Letter Handling

### Health Endpoints (`server/src/api/controllers/health.controller.ts`)
| Endpoint | Purpose | Checks Performed | Response Codes |
|---|---|---|---|
| `GET /health/live` & `GET /api/v1/health/live` | Container/orchestrator liveness | Zero I/O (process loop responsive) | Always `200` `{ status: 'alive', pid, uptimeSeconds }` |
| `GET /health/ready` & `GET /api/v1/health/ready` | Load-balancer readiness | Critical: `database`, `redis`, `storage` (`2500ms` timeout); Non-critical: `smtp` | `200 ready`, `200 ready_degraded_smtp` (SMTP false only), `503 SERVICE_UNAVAILABLE not_ready` |
| `GET /health` & `GET /api/v1/health` | Full diagnostic check | `database`, `redis`, `storage`, `smtp` | `200 healthy` / `503 SERVICE_UNAVAILABLE` |

### End-to-End `requestId` Propagation Trace (`task-2280`)
`requestIdMiddleware` binds every request ID into `AsyncLocalStorage` (`server/src/utils/request-context.ts`). `logger.ts` mixes `{ requestId }` into every Pino JSON log, `server/src/queues/index.ts` attaches `requestId` into BullMQ job payloads (`enqueueTransactionalEmail`, `enqueuePdfGeneration`, `enqueueIntegrityCheck`), and all 4 workers wrap job handlers in `runWithRequestId(job.data.requestId, ...)`.

Captured live execution from [`server/scripts/recovery/trace-request-id.ts`](../server/scripts/recovery/trace-request-id.ts) with `X-Request-Id: trace-11g-1796833758186`:
```text
HTTP_STATUS: 200
HTTP_RESPONSE_REQUEST_ID_HEADER: trace-11g-1796833758186
BULLMQ_JOB: {"id":"63","name":"send-transactional-email","data":{...,"to":"b3-trace@example.com","requestId":"trace-11g-1796833758186"}}
[API] {"level":30,"time":1796833760003,"pid":29916,"requestId":"trace-11g-1796833758186","to":"b3-trace@example.com","msg":"Enqueuing transactional email"}
[API] {"level":30,"time":1796833760009,"pid":29916,"req":{"id":"trace-11g-1796833758186","method":"POST","url":"/api/v1/dev/test-email"},...,"requestId":"trace-11g-1796833758186","responseTime":7,"msg":"request completed"}
[WORKER] {"level":30,"time":1796833760233,"pid":11588,"requestId":"trace-11g-1796833758186","jobId":"63","to":"b3-trace@example.com","msg":"Processing email job"}
[WORKER] {"level":30,"time":1796833760295,"pid":11588,"requestId":"trace-11g-1796833758186","messageId":"<d18f4a5d-48ea-0bd3-35cc-c315863a1177@agree2met.local>","to":"b3-trace@example.com","msg":"Email dispatched successfully"}
[WORKER] {"level":30,"time":1796833760296,"pid":11588,"jobId":"63","requestId":"trace-11g-1796833758186","msg":"Email job completed successfully"}
```

### Dead-Letter & Failed-Job Visibility and Requeue Procedure
| Queue | Max Attempts & Backoff | Failed-Job Retention in Redis | Mirror DB Failure State |
|---|---|---|---|
| `pdf-generation-queue` | `3` attempts, exp `2000 ms` | Last `500` failed jobs (`removeOnFail: 500`) | `agreement_documents` (`status='FAILED'`, `error_code`, `error_message`) |
| `transactional-email-queue` | `5` attempts, exp `3000 ms` | Last `1000` failed jobs (`removeOnFail: 1000`) | `notification_deliveries` (`status='FAILED'` after 3+ attempts, `last_error`) |
| `cron-scheduler-queue` | `2` attempts, fixed `5000 ms` | Default BullMQ retention | Pino error logs + `failed` job records |
| `integrity-check-queue` | `3` attempts, exp `2000 ms` | Last `200` failed jobs (`removeOnFail: 200`) | `integrity_checks` (`status='ERROR'`) |

**How to inspect and requeue today:**
1. **Database automatic sweepers:** `cron.worker.ts` runs `recoverMissingExecutedPdfs()` every 5 minutes (re-enqueuing `FAILED` or stale `PENDING` `EXECUTED_PDF` records) and `sweepDueDeferredEmails()` every minute (re-enqueuing `DEFERRED` or stale unsent `PENDING` outbox rows).
2. **Manual operator inspection/requeue (BullMQ):** Connect via Node/BullMQ (`Queue.getFailed()` on prefix `REDIS_KEY_PREFIX` and `job.retry()`), or reset DB `notification_deliveries.status='PENDING'` (`attempt_count=0`) / `agreement_documents.status='PENDING'` cleanly within a transaction.
3. **Phase 12 Gap Logged:** There is currently **no admin HTTP endpoint or UI dead-letter dashboard** (`bull-board` / admin ops route) to inspect or retry Redis `failed` jobs without shell/Redis access.

---

## 4. B4 — Migration Upgrade Path (`ops/recovery/migration-upgrade-drill.ps1`)

### Guard & Execution Result (`task-2516`, `127,930 ms`)
- **Negative Guard:** `-TargetDb agree2met_db` exited `1` (`[RECOVERY-GUARD] TargetDb 'agree2met_db' must end with '_test'`).
- **Source Baseline:** Temporary detached git worktree at tag `phase-09-complete` (`10c9367`) deployed all **9** Phase 0–8 migrations into scratch DB `agree2met_mig_test` and executed the Phase 9 seed (`67` agreements across `acme-corp` & `globex-corp`, `225` hash-chained audit events).
- **Upgrade:** Applied all **6** `HEAD` migrations (`20261204060049_phase9_ai_assistant` through `20261206163000_phase11d_gin_fastupdate_off`) onto `agree2met_mig_test` using `npx prisma migrate deploy`.
- **Verification Output (`migration-upgrade-verify.ts`):**
  - `prisma migrate status`: `15 migrations found in prisma/migrations — Database schema is up to date!`
  - Preserved Row Counts: `users=2`, `organizations=2`, `agreements=67`, `parties=111`, `clauses=248`, `versions=67`, `auditEvents=225`, `notifications=5`, `aiConversations=0`, `attachments=0`.
  - Cryptographic Chain Parity: **`67 / 67` agreements passed `auditService.verifyChain()` (`0` broken)**.
  - Live `HEAD` Server Smoke (`PORT=5059`): `loginStatus: 200`, `listStatus: 200 (10 items)`, `detailStatus: 200` (`ACM-2026-062`, `CANCELLED`).

### Failed-Migration Rollback & Forward-Fix Procedure (Phase 12 Runbook)
1. **Pre-deploy invariant:** Take a verified `pg_dump -Fc` snapshot (or managed RDS/CloudSQL pre-migration snapshot) immediately before running `prisma migrate deploy` in a pre-start job while write traffic is drained.
2. **Additive vs. Destructive Rule:** Keep production migrations additive (`CREATE INDEX CONCURRENTLY`, nullable columns first, two-phase backfills). Never drop columns or triggers in the same deploy as application code expecting them.
3. **If `prisma migrate deploy` fails mid-migration:**
   - Do **not** manually delete `_prisma_migrations` rows blindly.
   - Check failed status via `npx prisma migrate status`.
   - If the failed SQL statement was partially applied inside a DDL error (or partially succeeded): either restore cleanly from the pre-deploy DB snapshot (preferable when downtime < RTO) **or** apply a tested forward-fix SQL migration cleanly, mark the failed migration resolved (`npx prisma migrate resolve --rolled-back <migration_name>` or `--applied <migration_name>`), and re-run `npx prisma migrate deploy`.
   - Confirm `verifyChain` and `GET /health/ready` (`200`) before shifting traffic back.
