# Agree2Met Operations Runbook

> [!IMPORTANT]
> Production `api` and `worker` containers intentionally strip `npm`, `npx`, `yarn`, and `corepack`. Every container CLI command below invokes **`node` directly** (`node ...`).

---

## 1. Standard Release & Expand/Contract Migration Rules (12C.2)

### How Deploys Work
Production and staging deployments run via GitHub Actions (`.github/workflows/deploy.yml`) calling `/opt/agree2met/app/ops/deploy.sh --env <env> --sha <40-hex-sha>`:
1. Acquires `/var/lock/agree2met-deploy.lock` (`flock`) to block concurrent deploys.
2. Pulls exact SHA-tagged images (`agree2met-api:<sha>`, `agree2met-worker:<sha>`, `agree2met-client:<sha>`).
3. Runs production preflight (`node dist/ops/preflight.js`) before starting/migrating.
4. Applies forward-only migrations (`docker compose ... run --rm migrate` -> `node node_modules/prisma/build/index.js migrate deploy`). **Never** run `prisma migrate dev` or seed scripts against staging or production.
5. Restarts services, gates on `/health/ready` (+ `OPS_TOKEN` dependency check), runs HTTPS smoke (`GET /login`, `X-API-Version` header, owner login + `/api/v1/auth/me`), and updates `/var/lib/agree2met/current-<env>.sha`.

### Expand / Contract Schema Migration Rule
Because automatic rollback reverts container images to the **previous commit SHA** without rolling back database data, **every database migration must remain backward compatible with the immediately prior deployed application version**:
- **Allowed in Release N (Expand):** Add nullable columns or columns with safe DB defaults; add new tables; add concurrent/non-blocking indexes; backfill data. Keep old columns readable/populated.
- **Forbidden in the same release as code removal:** Dropping columns/tables, renaming columns/enums in-place, or tightening `NOT NULL` before existing rows are backfilled and older app containers have stopped running.
- **Contract in Release N+1:** Once Release N has baked cleanly with zero rollback needed, drop deprecated columns/constraints in a subsequent release.

---

## 2. Rollback & Failed Migration Procedure

### Automatic Rollback
If container startup, `/health/ready`, or the post-deploy smoke test fails inside `ops/deploy.sh`, it automatically reads `/var/lib/agree2met/current-<env>.sha`, restarts the previous SHA images, waits up to `DEPLOY_READY_TIMEOUT_SEC` (default `120s`) for readiness, records `"rolled_back"` in `/var/lib/agree2met/deploy-history-<env>.jsonl`, and exits non-zero.

### Manual Rollback to a Known-Good SHA
1. Inspect recent deploy history on the server:
   ```bash
   cat /var/lib/agree2met/deploy-history-production.jsonl
   ```
2. Trigger **Deploy to Staging & Production** workflow manually with `environment: production` and `image_sha: <previous-40-char-sha>` (or run via SSH on the server):
   ```bash
   cd /opt/agree2met/app
   GHCR_OWNER=<github-owner> ops/deploy.sh --env production --sha <previous-40-char-sha>
   ```

### Failed Migration Recovery Procedure (Never Run `migrate dev`)
If `docker compose ... run --rm migrate` fails mid-deploy (no new traffic containers were started yet):
1. **Take an immediate snapshot before altering SQL state:**
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres \
     pg_dump -U agree2met -Fc -d agree2met_prod > /tmp/pre-fix-$(date +%Y%m%d-%H%M%S).dump
   ```
2. **Inspect migration status via plain `node`:**
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --entrypoint node \
     migrate node_modules/prisma/build/index.js migrate status
   ```
3. **Inspect the failed migration SQL & partial changes** (`psql`):
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production exec postgres \
     psql -U agree2met -d agree2met_prod -c "SELECT migration_name, started_at, finished_at, rolled_back_at, logs FROM _prisma_migrations ORDER BY started_at DESC LIMIT 5;"
   ```
4. **Resolve safely:**
   - **Case A — Partial migration failed early and was rolled back (or you manually reverted partial DDL cleanly):**
     ```bash
     docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --entrypoint node \
       migrate node_modules/prisma/build/index.js migrate resolve --rolled-back "<migration_folder_name>"
     ```
     Then either keep the previous SHA release running (`deploy.sh` untouched containers) or ship a fixed forward migration in a new PR.
   - **Case B — SQL changes were manually completed on DB cleanly:**
     `migrate resolve --applied "<migration_folder_name>"`, then re-run `migrate deploy`.
   - **Case C — Corrupted state / unrecoverable schema damage:** Perform full database restore using `ops/restore.sh` (Section 3).

---

## 3. Backups, RPO/RTO & Full Restore (12D)

### Honest RPO & RTO Disclosures
- **Nightly `pg_dump` schedule (`agree2met-backup.timer` at `02:15 UTC`):** Provides an honest **RPO (Recovery Point Objective) of up to 24 hours**. Between nightly backups, newly created agreements or signatures in Postgres could be lost on total primary disk loss unless continuous WAL archiving is enabled.
- **Target RTO (Recovery Time Objective):** **<= 30 minutes** (provision clean VM / DB, run `ops/restore.sh`, verify audit chains & S3 hashes, switch DNS/containers). Verified baseline drill in Phase 11G restored 25k agreements + 5,467 S3 objects in `2m 23s`.
- **Optional RPO <= 15 Minutes (Continuous WAL Archiving):** Configure PostgreSQL `archive_mode = on` + `wal_level = replica` streaming compressed WAL segments every <= 5–15 minutes to a separate R2 bucket via **WAL-G** or **pgBackRest**. Trade-offs: requires a custom Postgres image or sidecar binary, higher R2 PUT API volume (~8,640+ WAL pushes/month even at idle), and continuous restore testing of basebackups + PITR replay rather than single-file `pg_dump -Fc`.

### Running Backup / Restore Manually
```bash
# Manual encrypted backup to separate Restic bucket (+ 7d/4w/6m retention + restic check)
sudo /opt/agree2met/app/ops/backup.sh --env-file /etc/agree2met/backup.env

# Check whether last good backup is <= 26 hours old
sudo /opt/agree2met/app/ops/backup.sh --env-file /etc/agree2met/backup.env --check-age

# List available encrypted Restic snapshots
sudo env $(grep -v '^#' /etc/agree2met/backup.env | xargs) restic snapshots

# Restore latest encrypted snapshot (Postgres dump + S3 manifest/objects)
sudo /opt/agree2met/app/ops/restore.sh --env-file /etc/agree2met/backup.env --snapshot latest --yes
```

After restore, run `node dist/ops/preflight.js` inside `api` and start services cleanly.

---

## 4. Rotating Secrets

See [`docs/SECRET_ROTATION.md`](./SECRET_ROTATION.md) for the exact impact matrix per secret. Quick commands on host:

```bash
cd /opt/agree2met/app
node ops/generate-secrets.mjs --out .env.production --rotate --keys JWT_ACCESS_SECRET,JWT_REFRESH_SECRET
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --force-recreate api pdf-worker email-worker cron-worker
docker compose -f docker-compose.prod.yml --env-file .env.production exec api node dist/ops/preflight.js
```

---

## 5. Dead-Letter Queue Inspection & Requeuing (Zero `npm`)

All queue operations use plain `node ops/requeue-failed-jobs.mjs` inside the `api` container (failure reasons are automatically sanitized of emails, tokens, and JWTs):

```bash
cd /opt/agree2met/app

# View current waiting / active / delayed / failed counts per queue
docker compose -f docker-compose.prod.yml --env-file .env.production exec api \
  node ops/requeue-failed-jobs.mjs --counts --json

# List failed jobs (all queues or one queue)
docker compose -f docker-compose.prod.yml --env-file .env.production exec api \
  node ops/requeue-failed-jobs.mjs --list

# Requeue a single job explicitly
docker compose -f docker-compose.prod.yml --env-file .env.production exec api \
  node ops/requeue-failed-jobs.mjs --queue transactional-email-queue --requeue <jobId> --confirm

# Requeue ALL failed jobs after fixing e.g. SMTP or R2 outage
docker compose -f docker-compose.prod.yml --env-file .env.production exec api \
  node ops/requeue-failed-jobs.mjs --requeue-all --confirm
```

Valid BullMQ queues: `pdf-generation-queue`, `transactional-email-queue`, `cron-scheduler-queue`, `integrity-check-queue`.

---

## 6. Log Retention & End-to-End Request Tracing (`requestId`) (12E.4)

### Log Format & Retention
- **Application (`api`, `pdf-worker`, `email-worker`, `cron-worker`):** Emit structured **JSON** logs (`pino`) to `stdout` with automatic redaction (`password`, `passwordHash`, `token`, `signingToken`, `rawToken`, `accessCode`, `refreshToken`, `secret`, cookies, authorization headers).
- **Host Rotation:** `ops/hardening/harden-ubuntu.sh` configures `/etc/docker/daemon.json` (`log-driver: json-file`, `max-size: 20m`, `max-file: 5`) and `docker-compose.prod.yml` configures per-service `json-file` limits, bounding local log disk growth per container to 100 MB (typically ~7–30 days depending on traffic). For 90+ day compliance retention, forward host Docker/journald logs to a dedicated log sink (e.g., Grafana Loki / Vector / S3 log archive).

### Tracing a Request Across API and Worker Logs
Every incoming HTTP request is assigned a UUID (or echoes inbound `X-Request-Id`) via `AsyncLocalStorage` (`request-context.ts`). That `requestId` is automatically returned in the `X-Request-Id` response header, injected into API JSON logs, embedded into enqueued BullMQ job payloads (`transactional-email-queue`, `pdf-generation-queue`, `integrity-check-queue`), and restored inside the worker's `AsyncLocalStorage` logger mixin.

```bash
# Trace a specific requestId across API and all 3 worker containers:
REQ_ID="<paste-X-Request-Id-here>"
cd /opt/agree2met/app
docker compose -f docker-compose.prod.yml --env-file .env.production logs --since 24h api email-worker pdf-worker cron-worker | grep -F "$REQ_ID"
```

---

## 7. Common Operational Errors & Incident Checklist

| Symptom | Likely Cause | Immediate Resolution |
|---|---|---|
| `api` refuses startup (`Preflight failed`) | Placeholder secret, `NODE_ENV!=production`, `SCANNER_MODE=skipped` without override, missing `TRUST_PROXY`, or unreachable Postgres/Redis/R2 | Run `docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --no-deps --entrypoint node api dist/ops/preflight.js` and fix `[FAIL]` line. |
| `503` on `/health/ready` | Postgres, Redis, or R2 connectivity failure | Query authenticated status (`curl -H "Authorization: Bearer $OPS_TOKEN" https://api.<domain>/health/ready`) to identify `false` dependency; inspect container health & R2 status. |
| `200 ready_degraded_smtp` in authenticated `/health/ready` | External SMTP provider credentials or outage | User API requests stay up; verify `SMTP_*` credentials, then `--requeue-all --confirm` failed `transactional-email-queue` jobs once SMTP recovers. |
| `pdf-worker` fails under strict kernel userns restriction | Host Linux kernel disables unprivileged user namespaces (AppArmor `kernel.apparmor_restrict_unprivileged_userns=1`) | Inspect `pdf-worker` logs. Only if host kernel blocks Chromium sandbox cleanly, evaluate temporary compensating-controlled fallback documented in `ADR-046`. |
| Monitoring alert: backup age > 26h | `agree2met-backup.timer` failed or separate R2 backup bucket unreachable | `journalctl -u agree2met-backup.service -n 100 --no-pager`, resolve error, re-run `ops/backup.sh`. |

### Incident Response Quick Checklist
1. Check `ops/monitor.sh` output and authenticated `GET https://api.<domain>/health/ready`.
2. Capture failing HTTP `X-Request-Id` and inspect logs (`docker compose ... logs --tail 200`).
3. If caused by a recent release, immediately trigger rollback via `deploy.yml` (previous SHA) or `ops/deploy.sh`.
4. If credential compromise is suspected, follow Section 4 + revoke active DB sessions (`UPDATE "user_sessions" SET is_revoked = true WHERE is_revoked = false;`).
5. Document timeline, root cause, affected scope, and preventive action before closing incident.
