# Agree2Met — Phase 5: Brevo HTTPS Transactional Email Integration Report (Final Acceptance)

**Branch:** `feat/free-managed-cloud-deployment`  
**Worktree:** `Agree2Met-free-cloud-wt`  
**Budget:** Strictly ₹0  
**Status:** Final hardening, local Docker integration verification, and full 55-suite backend regression complete (**55/55 files, 375/375 tests PASS**). **Committed locally only — not pushed, not merged, not deployed.**

---

## 1. Verified Infrastructure Context

| Component | Status |
| :--- | :--- |
| Netlify public demo | Live at `https://agree-2-met.netlify.app/` (unchanged) |
| Supabase PostgreSQL staging | 15/15 migrations deployed, 37 tables verified, restricted runtime role configured (unchanged) |
| Upstash Redis staging | Native TLS (`rediss://`) connectivity and BullMQ 6 smoke test passed (`166` estimated commands, `0` leftover test keys) |
| Brevo Free transactional email | Verified sender configured via runtime env `SMTP_FROM` (placeholder: `Agree2Met <sender@example.com>`), restricted transactional email API key generated, direct HTTPS test email delivered |
| Object storage | Backblaze B2 setup postponed due to signup issue; unchanged |
| Local Docker Desktop | **Healthy** — all 5 isolated local containers running (`postgres:5433`, `redis:6379`, `storage:9000`, `mailpit:1025/8025`, `clamav:3310`) |

---

## 2. Existing Email Architecture Audit

All backend email paths dispatch through `emailService.sendEmail(...)` in `server/src/services/email.service.ts`:

- **Auth verification & password reset:** `auth.service.ts` → `notificationService.sendSecurityEmail(...)` → `enqueueTransactionalEmail(...)` → `email.worker.ts` → `emailService.sendEmail(...)`
- **Organization invitations & reminders:** `organization.service.ts` → `enqueueTransactionalEmail(...)` → `email.worker.ts` → `emailService.sendEmail(...)`
- **Account deletion confirmation:** `user.service.ts` → `enqueueTransactionalEmail(...)` → `email.worker.ts` → `emailService.sendEmail(...)`
- **Collaboration & signing notifications:** `collaboration.service.ts`, `signing.service.ts` → `notification.service.ts` outbox → `enqueueTransactionalEmail(...)` → `email.worker.ts` → `notificationService.executeDeliveryById(...)` → `emailService.sendEmail(...)`
- **Scheduled reminders & digests:** `reminder.service.ts` and `notification.service.ts` → `emailService.sendEmail(...)`
- **Health & preflight:** `health.controller.ts` calls `emailService.checkSmtpHealth()` (delegates to `checkEmailHealth()`); `server/src/ops/preflight.ts` validates check #12 (`email_configured`).
- **Attachments:** `EmailOptions` does not currently send email attachments; agreement PDFs and uploaded files are shared through authorized presigned links.

---

## 3. Final Acceptance Hardening Summary

**Zero new dependencies added.** Uses Node.js native `fetch` over HTTPS (`POST https://api.brevo.com/v3/smtp/email`).

### 3.1 Strict `BREVO_API_URL` Allowlist
- `APPROVED_BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email'` enforced identically in:
  - `server/src/config/env.ts` (`envSchema.superRefine`)
  - `server/src/services/email.service.ts` (`isApprovedBrevoApiUrl()`, checked before every `fetch` and in health checks)
  - `server/src/ops/preflight.ts` (check #12 `email_configured`)
- Rejects `http://`, arbitrary HTTPS hosts, lookalike domains, non-default ports (other than empty/`443`), different paths, query strings, fragments, and embedded userinfo (`user:pass@`).
- Mocked unit tests inject `fetchImpl` against `APPROVED_BREVO_API_URL` — zero arbitrary credential-bearing external URLs permitted in production or staging.

### 3.2 Provider-Side Idempotency & Duplicate-Send Semantics
- **`X-Agree2Met-Delivery-Id`** is a **correlation header only** — Brevo does **not** deduplicate on it.
- Official Brevo docs specify **`headers.idempotencyKey`** (UUID format) in the `POST /v3/smtp/email` JSON body, with a **30-minute TTL** (returns HTTP `400` `duplicate_parameter` if repeated within 30 minutes).
- Implemented `deriveBrevoIdempotencyUuid(deliveryId)` (deterministic RFC 4122 v5-style UUID derived via SHA-256 of `agree2met:brevo:${deliveryId}`).
- When `options.deliveryId` is provided, `sendViaBrevo()` attaches **both** `X-Agree2Met-Delivery-Id` and `idempotencyKey`.
- Wired `deliveryId: delivery.id` in `notification.service.ts` (`executeDeliveryById`) and `deliveryId: delRow.id` in `reminder.service.ts` so retries reuse the exact same UUID.
- **Ambiguous failures (timeout / `5xx` / dropped TCP):** BullMQ retry reuses the same UUID. If Brevo already accepted the request within the 30-minute window and responds `400 duplicate_parameter`, `classifyBrevoHttpError()` classifies it as **`EMAIL_DUPLICATE_SUPPRESSED` (`retryable: false`)**, which `email.worker.ts` wraps in BullMQ `UnrecoverableError` to stop uncontrolled retries.
- **Outbox & reminder terminal handling:**
  - `notification.service.ts` (`executeDeliveryById`): treats `DUPLICATE_SUPPRESSED` as a terminal state alongside `SENT` and `SKIPPED`. When `EMAIL_DUPLICATE_SUPPRESSED` is caught, it writes `status: 'DUPLICATE_SUPPRESSED'` (fits `VARCHAR(20)`), increments `attemptCount`, records an honest `lastError`, logs a warning, and returns `{ delivered: false, skipped: true }` without throwing or marking the row `'FAILED'`. `sweepDueDeferredEmails()` only queries `DEFERRED` or `PENDING` (`attemptCount: 0`), so suppressed deliveries are **never** re-enqueued by outbox recovery. `purgeOldRecords()` includes `DUPLICATE_SUPPRESSED` in the 90-day retention purge.
  - `reminder.service.ts`: catches `EMAIL_DUPLICATE_SUPPRESSED`, marks `delRow.status = 'DUPLICATE_SUPPRESSED'` and `reminder.status = 'SENT'` (preventing false permanent failure or re-sends), and skips rotating `signatureRequest.invitationTokenHash` so the link in the originally accepted reminder email stays valid.
- **Critical expiry limitation:** Brevo's `idempotencyKey` expires after **30 minutes** (and is documented specifically for batch/idempotent requests; do **not** treat it as permanent dedupe). Agree2Met's primary duplicate-send protection remains PostgreSQL `NotificationDelivery` outbox state (`status === 'SENT' | 'SKIPPED'`) + BullMQ `jobId` deduplication.

### 3.3 Click & Open Tracking (Security-Sensitive Links)
- Brevo's `POST /v3/smtp/email` **does not provide a per-request header or JSON flag** to disable open or click tracking. By default, Brevo wraps HTML `<a href="...">` links with its tracking domain (`sendibt2.com`) and embeds an open-tracking pixel.
- **Mitigations & provider options:**
  1. Check Brevo Dashboard → **Transactional → Settings → Tracking** (or contact Brevo Support) for account-level deactivation or **Anonymous Email Tracking**.
  2. For security-sensitive verification, password-reset, and signing links, formatting URLs as raw **plain-text URLs** (rather than HTML `<a>` tags) avoids Brevo's HTML link-rewriting — note as an optional follow-up if account-level deactivation is unavailable on Brevo Free.
  3. Agree2Met retains short-lived, single-use, DB-hashed tokens (`tokenHash`) and full CSRF/auth verification.

### 3.4 Honest Email Health Reporting
- Added `emailService.getHealthStatus()` returning `{ healthy, provider, checkMode, connectivityVerified }`:
  - `smtp`: `checkMode: 'live_probe'`, `connectivityVerified: true|false` (via `transporter.verify()`).
  - `brevo`: `checkMode: 'config_only'`, `connectivityVerified: false` (never sends real emails and never fails restricted transactional-only keys on `/v3/account`).
- In `health.controller.ts` (OPS-authenticated `/health/ready` and `/health`), when `EMAIL_PROVIDER=brevo`, an explicit `email: { provider: 'brevo', checkMode: 'config_only', configValid, connectivityVerified: false }` object is included so configuration validity cannot be mistaken for live provider connectivity or delivery readiness.
- In `preflight.ts`, Brevo check #12 explicitly logs: `live connectivity/delivery NOT probed`.

---

## 4. Verification Results

All automated checks ran in `server/`. Integration tests loaded `<primary-checkout>/server/.env.test` into process env only (`EMAIL_PROVIDER=smtp`, `BREVO_API_KEY=""`, `DATABASE_URL=localhost:5433/agree2met_test`, `REDIS_URL=localhost:6379/1`, `STORAGE_BUCKET=agree2met-test`, `SMTP_HOST=localhost:1025`). **Zero tests touched Supabase, Upstash, or Brevo.**

| Check | Result |
| :--- | :--- |
| `npm run typecheck` (`tsc -p tsconfig.typecheck.json --noEmit`) | **PASS** (exit 0) |
| `npm run build` (`tsc -p tsconfig.build.json`) | **PASS** (exit 0) |
| Targeted local SMTP/Mailpit, auth, notification, reminder, health & preflight run (`--no-file-parallelism`) | **PASS** — **7/7 files, 75/75 tests** (`17.90s`): `email.test.ts` (2/2), `auth-full.test.ts` (17/17), `phase8-notifications-reminders.test.ts` (11/11), `health.test.ts` (5/5), `health-ready-ops-token.test.ts` (5/5), `preflight-prod.test.ts` (9/9), `email-brevo-transport.test.ts` (26/26) |
| Complete backend regression suite (`vitest run --no-file-parallelism`) | **PASS** — **55/55 files, 375/375 tests** (`107.84s`, zero failures, zero skips) |
| `npm run lint:security` | **PASS** — **0 errors**, 57 pre-existing warnings (**0 new warnings**) |
| `npm run security:scan` | **PASS** — 0 working-tree secrets, 0 Git-history secrets (257 commits), 0 tracked `.env` files, 0 copyleft-flagged runtime deps (276 server / 276 client packages unchanged) |

---

## 5. Exact Render Staging Environment Variables (Zero Secrets Committed)

```text
EMAIL_PROVIDER=brevo
BREVO_API_KEY=<set as Render Secret — restricted key with "All" on Transactional email>
BREVO_API_URL=https://api.brevo.com/v3/smtp/email
BREVO_TIMEOUT_MS=10000
SMTP_FROM=Agree2Met <sender@example.com>
```

- Existing `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` are ignored when `EMAIL_PROVIDER=brevo`.
- `EMAIL_PROVIDER` defaults to `'smtp'`; Docker, CI workflows, and local Mailpit development require zero changes and no `BREVO_API_KEY`.

---

## 6. Read-Only Render Free Compatibility Assessment

**Overall Verdict:** Render Free (`512 MB` RAM, `0.1` CPU, no free worker service, 15-min idle spin-down) **cannot run the full production Agree2Met architecture without weakening mandatory safeguards**. Do **not** disable preflight checks, malware scanning, PDF sandboxing, or cookie protections to force it to start.

| Area | Actual Codebase Requirement | Render Free Reality | Status |
| :--- | :--- | :--- | :--- |
| **API runtime** | Node.js 24, Express, Prisma Client, `sharp`, Argon2id (`~200–350 MB` idle/burst) | `512 MB` RAM, `0.1` CPU | Tight / borderline (bursts risk OOM under concurrent uploads or image decoding) |
| **Background workers** | 4 BullMQ roles (`pdf`, `email`, `cron-scheduler`, `integrity`) running continuously | No free persistent worker service; 24/7 workers also exhaust Upstash Free (`500k` cmds/mo) | **Blocker** |
| **ClamAV malware scanner** | Fail-closed `SCANNER_MODE=clamav` enforced by `preflight.ts` (`SCANNER_ALLOW_SKIPPED_IN_PROD=false`) | `clamd` signature DB alone requires `~1–1.5 GB` RAM | **Blocker** |
| **Chromium PDF sandbox** | Puppeteer/Chromium worker; `PDF_ALLOW_NO_SANDBOX_IN_PROD=false` enforced by `preflight.ts` | Heavy RAM (`>512 MB` combined) + container namespace limits may block Chrome sandbox | **Blocker** |
| **Cross-origin cookies & CSRF** | `sameSite: 'strict'` + `domain: env.COOKIE_DOMAIN` (`cookie.util.ts`), exact-origin `CORS` (`CLIENT_URL`), double-submit `X-CSRF-Token` + `X-Requested-With: XMLHttpRequest` (`csrf.middleware.ts`) | `agree-2-met.netlify.app` and `*.onrender.com` are **different eTLD+1 sites** — `SameSite=Strict` cookies and `COOKIE_DOMAIN` **cannot** be shared across them | **Blocker** (requires same-origin reverse proxy or shared custom domain) |
| **Object storage** | Mandatory private S3-compatible bucket + non-wildcard CORS verified by `verifyProductionBucketSecurity()` | Backblaze B2 signup postponed; no built-in Render free object storage | **Blocker** |
| **DB & Redis pooling** | `db.ts` defaults to `connection_limit=25`, `pool_timeout=15`; Redis uses single shared `ioredis` singleton; `lockout.service.ts` / `ai.service.ts` omit `REDIS_KEY_PREFIX` | Supabase Free Session Pooler has tight connection limits; override `connection_limit=5&pool_timeout=15` in `DATABASE_URL` | **Config required** |
| **Cold starts & state** | In-memory `express-rate-limit` (`MemoryStore`), fallback maps in `lockout.service.ts` & `ai.service.ts`, ephemeral `/tmp` | Spins down after 15 min idle (`30–60 s` cold start), wiping all in-memory rate-limit/lockout counters | **Staging limitation** |
| **Health probe** | `/health/ready` pings Redis & DB; Brevo health is `config_only` | Point Render health checks at **`/health/live`** (zero Redis commands) | **Config required** |

### Safe Staging-Only Boundaries
- **Safe today on ₹0:** Keep the live **synthetic public demo** on Netlify (`https://agree-2-met.netlify.app/`). Continue backend verification against **local Docker** (PostgreSQL, Redis, MinIO, Mailpit, ClamAV) once Docker Desktop is started.
- **Do NOT do:** Do not weaken `SCANNER_MODE=clamav`, `PDF_ALLOW_NO_SANDBOX_IN_PROD=false`, `sameSite: 'strict'`, `verifyProductionBucketSecurity()`, or `BREVO_API_URL` allowlisting; do not bypass BullMQ queues; do not deploy a Render Free web service claiming production readiness or real-user legal agreement support.
