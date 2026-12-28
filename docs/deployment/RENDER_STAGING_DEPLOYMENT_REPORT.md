# Agree2Met — Render Free Staging Deployment Readiness Report

**Repository:** `Srvankit/Agree2Met`  
**Worktree:** `Agree2Met-free-cloud-wt`  
**Local Branch:** `deploy/render-staging` (created from `a118a9b`, **local only — not pushed**)  
**Preserved Netlify Branch:** `feat/free-managed-cloud-deployment` (local `a118a9b`; remote `origin/feat/free-managed-cloud-deployment` at `02fbaf0` untouched)  
**Target Service:** `Agree2Met` (Render **Free**, **$0 / ₹0**, Region: **Singapore**)  
**Deployment Status:** **NOT READY for full API startup** on Render Free without resolving mandatory blockers. **No push, no PR, no deploy performed.**

---

## 1. Git & Baseline Verification

| Item | State |
| :--- | :--- |
| `deploy/render-staging` | Created locally at `a118a9b` (contains `29fb065`, `45bb15a`, `a118a9b` on top of `02fbaf0`) |
| `feat/free-managed-cloud-deployment` | Preserved locally at `a118a9b`; remote `origin` untouched at `02fbaf0` (live Netlify demo unaffected) |
| `main` | Untouched (`origin/main` unchanged) |
| Original checkout (`<primary-checkout>`) | Untouched (`release/rc4-acceptance`, unrelated roadmap modification preserved) |

---

## 2. Exact Render Dashboard Configuration

### Runtime Choice: Docker (`docker/Dockerfile.api`) vs Native Node

| Field | Recommended (Matches CI/GHCR Image) | Native Node Alternative |
| :--- | :--- | :--- |
| **Runtime** | **Docker** | Node (`24`) |
| **Service Name** | `Agree2Met` | `Agree2Met` |
| **Region** | **Singapore** | **Singapore** |
| **Instance Type** | **Free (`$0` / `512 MB` RAM / `0.1` CPU)** | **Free (`$0` / `512 MB` RAM / `0.1` CPU)** |
| **Branch** | `deploy/render-staging` (only **after** blockers clear & push approved) | `deploy/render-staging` |
| **Root Directory** | *(blank — repository root `.`)* | `server` |
| **Dockerfile Path** | `docker/Dockerfile.api` | *(N/A)* |
| **Docker Build Context** | `.` *(repository root; copies `server/` and `ops/`)* | *(N/A)* |
| **Build Command** | *(managed by Dockerfile)* | `npm ci --include=dev && ./node_modules/.bin/prisma generate && npm run build` *(uses locked `prisma@5.22.0` from `package-lock.json`; do **not** apply diagnostic-only `PUPPETEER_SKIP_DOWNLOAD` to the real PDF-processing worker, which runs hardened `chromium-headless-shell` via `docker/Dockerfile.worker`)* |
| **Start Command** | `node dist/server.js` *(image default)* | `node dist/server.js` |
| **Node Version** | `node:24-slim` *(hardcoded in Dockerfile)* | `24` *(matches `.nvmrc` = `24` and `engines.node >= 24.0.0`)* |
| **Health Check Path** | **`/health/live`** *(zero DB/Redis/S3/Brevo calls)* | **`/health/live`** |
| **Auto-Deploy** | **Off (`No`)** *(manual deploys only until staging is green & stable)* | **Off (`No`)** |

**Why Docker (`docker/Dockerfile.api`) is preferred:** matches the hardened, Trivy-scanned, rootless (`USER node`), package-manager-free production container verified in CI.  
**Port note:** `Dockerfile.api` exposes `5000`, and `server.ts` listens on `env.PORT`, so Render's injected `PORT` (typically `10000`) works automatically.  
**Startup note:** `server.ts` runs `assertScannerConfigurationSafe()` and `runProductionPreflight({ exitOnFailure: true })` **before** `app.listen()`. If any preflight check fails, the container exits with code `1`.  
**No startup migrations:** Do **not** run `prisma migrate deploy` in Render's Build or Start command with privileged credentials. Migrations remain a controlled manual step; runtime uses only `agree2met_app`.

> **BuildKit note:** `docker/Dockerfile.api` uses `# syntax=docker/dockerfile:1.7` and `--mount=type=cache`. Verify Render's Docker builder supports BuildKit cache mounts when eventually pushing, or use the already-published private GHCR image if deploying from registry.

---

## 3. Complete Environment-Variable Matrix (Placeholders Only)

**Never commit real values.** Enter secrets exclusively in Render Dashboard → Environment.

### A. Core Runtime & Operations
| Variable | Value / Placeholder | Secret? | Notes |
| :--- | :--- | :---: | :--- |
| `NODE_ENV` | `production` | No | Required by preflight check #1 |
| `PORT` | *(leave unset — Render injects `10000`, or set `5000`)* | No | `server.ts` reads `env.PORT` |
| `TRUST_PROXY` | `1` | No | Required by preflight check #4 behind Render proxy |
| `OPS_TOKEN` | `<64-hex-random-ops-token>` | **Yes** | Protects detailed `/health/ready` diagnostics |
| `PUPPETEER_SKIP_DOWNLOAD` | *(diagnostic/API container only — do **not** apply to the PDF-processing worker)* | No | Prevents Chromium download only where PDF rendering is excluded |

### B. PostgreSQL (Supabase Staging — Restricted Role Only)
| Variable | Value / Placeholder | Secret? | Notes |
| :--- | :--- | :---: | :--- |
| `DATABASE_URL` | `postgresql://agree2met_app:<PASSWORD>@<POOLER_HOST>:5432/postgres?sslmode=require&connection_limit=5&pool_timeout=15` | **Yes** | Restricted `agree2met_app` role only (no superuser, no DDL). Overrides `db.ts` default `connection_limit=25` for Supabase Free Session Pooler. **Verify `agree2met_app` has `SELECT` on `public._prisma_migrations`**, or preflight check #9 (`database_migrations`) will fail. |

### C. Redis (Upstash Staging)
| Variable | Value / Placeholder | Secret? | Notes |
| :--- | :--- | :---: | :--- |
| `REDIS_URL` | `rediss://default:<UPSTASH_TOKEN>@<HOST>:6379` | **Yes** | TLS required (`rediss://`) |
| `REDIS_KEY_PREFIX` | `agree2met_staging` | No | BullMQ queue prefix (note: `lockout.service.ts` and `ai.service.ts` omit this prefix; safe only on dedicated staging DB) |

### D. Transactional Email (Brevo HTTPS API)
| Variable | Value / Placeholder | Secret? | Notes |
| :--- | :--- | :---: | :--- |
| `EMAIL_PROVIDER` | `brevo` | No | Bypasses blocked Render Free outbound SMTP |
| `BREVO_API_KEY` | `<RESTRICTED_BREVO_TRANSACTIONAL_KEY>` | **Yes** | Requires `Transactional email: All` permission |
| `BREVO_API_URL` | `https://api.brevo.com/v3/smtp/email` | No | Strictly allowlisted in `env.ts`, `email.service.ts`, and `preflight.ts` |
| `BREVO_TIMEOUT_MS` | `10000` | No | Bounded request timeout (`1000–60000` ms) |
| `SMTP_FROM` | `Agree2Met <sender@example.com>` | No | Replace with your verified Brevo sender address in Render env |

*(Existing `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` are ignored when `EMAIL_PROVIDER=brevo`.)*

### E. Authentication, Secrets & Signup Control
| Variable | Value / Placeholder | Secret? | Notes |
| :--- | :--- | :---: | :--- |
| `JWT_ACCESS_SECRET` | `<64+-char-high-entropy-random-secret-A>` | **Yes** | Must differ from refresh secret; no weak patterns |
| `JWT_ACCESS_EXPIRATION` | `15m` | No | Default |
| `JWT_REFRESH_SECRET` | `<64+-char-high-entropy-random-secret-B>` | **Yes** | Must differ from access secret; no weak patterns |
| `JWT_REFRESH_EXPIRATION` | `14d` | No | Default |
| `REGISTRATION_MODE` | `invite-only` | No | Recommended safe default (`open`\|`invite-only`\|`closed`) |
| `ALLOWED_SIGNUP_EMAILS` | `<optional-comma-separated-emails>` | No | Optional allowlist |
| `ALLOWED_SIGNUP_DOMAINS` | `<optional-comma-separated-domains>` | No | Optional allowlist |

### F. URLs, CORS & Cookies — **Cross-Site Blocker**
| Variable | Value / Placeholder | Secret? | Notes |
| :--- | :--- | :---: | :--- |
| `CLIENT_URL` | `https://<SAME_SITE_FRONTEND_DOMAIN>` | No | Must be HTTPS. Currently `https://agree-2-met.netlify.app` is a **different eTLD+1** from `*.onrender.com` (see Section 4). |
| `COOKIE_DOMAIN` | `<.shared-domain.tld>` | No | Preflight #3 requires non-empty `COOKIE_DOMAIN` matching `CLIENT_URL` host — **cannot** cover both `netlify.app` and `onrender.com`. |

### G. Object Storage — **Postponed / Blocker**
| Variable | Value / Placeholder | Secret? | Notes |
| :--- | :--- | :---: | :--- |
| `STORAGE_ENDPOINT` | `<S3_COMPATIBLE_ENDPOINT>` | No | Do **not** configure fake values |
| `STORAGE_PORT` | `443` | No | HTTPS port |
| `STORAGE_USE_SSL` | `true` | No | TLS required |
| `STORAGE_ACCESS_KEY` | `<S3_ACCESS_KEY>` | **Yes** | Private bucket credentials |
| `STORAGE_SECRET_KEY` | `<S3_SECRET_KEY>` | **Yes** | Private bucket credentials |
| `STORAGE_BUCKET` | `<PRIVATE_BUCKET_NAME>` | No | Must be private with non-wildcard CORS matching `CLIENT_URL` |
| `STORAGE_REGION` | `<REGION_OR_auto>` | No | `auto` auto-disables S3 ACL headers (R2) |
| `STORAGE_FORCE_PATH_STYLE` | `true` | No | Set per provider (`true` for Supabase S3/MinIO, check R2/B2) |
| `STORAGE_PUBLIC_ENDPOINT` | *(optional)* | No | Only if public presign host differs from internal host |
| `STORAGE_SEND_ACL` | `false` | No | Required for providers without S3 ACLs |

### H. Malware Scanning & PDF Sandbox — **Blockers**
| Variable | Value / Placeholder | Secret? | Notes |
| :--- | :--- | :---: | :--- |
| `SCANNER_MODE` | `clamav` | No | Preflight #5 refuses `skipped` |
| `SCANNER_ALLOW_SKIPPED_IN_PROD` | `false` | No | Must stay `false` |
| `CLAMAV_HOST` | `<REACHABLE_CLAMAV_HOST>` | No | **Missing on Render Free** |
| `CLAMAV_PORT` | `3310` | No | Default `clamd` TCP port |
| `CLAMAV_TIMEOUT_MS` | `15000` | No | Bounded scan timeout |
| `PDF_ALLOW_NO_SANDBOX` | `false` | No | Preflight #6 enforces sandbox |
| `PDF_ALLOW_NO_SANDBOX_IN_PROD` | `false` | No | Must stay `false` |

### I. Rate Limiting & AI
| Variable | Value / Placeholder | Secret? | Notes |
| :--- | :--- | :---: | :--- |
| `RATE_LIMIT_MAX` | `100` | No | In-memory store (resets on Render Free sleep) |
| `RATE_LIMIT_WINDOW_MS` | `900000` | No | 15 minutes |
| `AI_PROVIDER` | `off` | No | Safe zero-cost default (`fake` is forbidden in production) |

### J. Strictly Forbidden Variables (Must NOT Be Set)
`ENABLE_TEST_HELPERS`, `E2E_TEST_HELPER`, `ENABLE_DEV_ROUTES`, `ALLOW_TEST_ENDPOINTS`, `ALLOW_NON_TEST_RECOVERY`, `VITE_ALLOW_DOCKER_HOST`, `BYPASS_AUTH_FOR_TESTS`, `VITEST`.

---

## 4. Mandatory Blockers Preventing Full Backend Startup

`server.ts` will **correctly refuse to start** (exit `1`) on Render Free until these 5 blockers are resolved without weakening security controls:

1. **Object Storage (Postponed):** Backblaze B2 signup is postponed. Preflight check #11 (`storage_bucket_security`) requires a real private S3-compatible bucket with non-wildcard exact-origin CORS matching `CLIENT_URL`. No fake configuration is permitted.
2. **ClamAV Malware Scanner:** Preflight check #5 requires `SCANNER_MODE=clamav` with `SCANNER_ALLOW_SKIPPED_IN_PROD=false`. `clamd` alone requires `~1–1.5 GB` RAM — impossible inside Render Free's `512 MB`.
3. **Hardened Chromium PDF Worker:** No free persistent worker service on Render Free, and Chromium sandbox + RAM exceeds `512 MB`. `PDF_ALLOW_NO_SANDBOX_IN_PROD` must remain `false`.
4. **Background Workers vs Upstash Free Quota:** Agree2Met requires 4 BullMQ roles (`pdf`, `email`, `cron-scheduler`, `integrity`). Continuous 24/7 idle polling + `95,940` monthly cron ticks exceed Upstash Free's `500,000` commands/month limit.
5. **Cross-Site Cookies (`netlify.app` vs `onrender.com`):** `cookie.util.ts` enforces `sameSite: 'strict'` + `domain: env.COOKIE_DOMAIN`, and preflight check #3 verifies `COOKIE_DOMAIN` matches `CLIENT_URL`. `agree-2-met.netlify.app` and `*.onrender.com` are different eTLD+1 sites, so auth cookies **cannot** be shared cross-site without a same-origin reverse proxy or shared custom domain.

Additional Render Free operational constraints:
- **15-minute idle spin-down** (`30–60 s` cold start), clearing in-memory `express-rate-limit` counters and `lockout.service.ts` / `ai.service.ts` fallback maps.
- **Database permission verification:** Confirm `agree2met_app` has `SELECT` on `public._prisma_migrations` (read-only) so preflight check #9 succeeds without granting DDL/migration privileges.

---

## 5. Isolated Connectivity-Diagnostic Staging Service (Implemented — Local Only)

**Status:** **Implemented and verified locally on `deploy/render-staging`** — **not pushed, not deployed.**  
**Label:** `agree2met-staging-diagnostics` (`mode: "infrastructure-diagnostics-only"`) — **NOT the live Agree2Met application API.**

### Files
- `server/ops/render-staging-diag.mjs` (standalone ESM service using Node.js built-ins + existing `@prisma/client` / `ioredis`; zero new dependencies, zero imports from `server/src/`, untouched by `docker/Dockerfile.api`)
- `server/ops/render-staging-diag.d.mts` (minimal type declarations for typecheck)
- `server/tests/unit/render-staging-diag.test.ts` (7 focused tests)

### Endpoints Exposed (Strictly 2)
1. `GET /health/live` — public, minimal `{ status: "alive", service: "agree2met-staging-diagnostics", mode: "infrastructure-diagnostics-only", timestamp }` (`200`, zero DB/Redis/email calls).
2. `GET /diag` — requires `Authorization: Bearer <OPS_TOKEN>` (SHA-256 + `crypto.timingSafeEqual`, fails closed `503` if `OPS_TOKEN < 32` chars, `401` if invalid/missing, in-memory rate-limited `10/min` per IP & `30/min` global):
   - **PostgreSQL:** bounded read-only `SELECT 1 AS ok, current_user AS db_user` + `_prisma_migrations` `COUNT(*)` (`connection_limit=2&pool_timeout=5&connect_timeout=5`), verifies `current_user === 'agree2met_app'`. Never logs or returns URLs, hostnames, SQL, or credentials.
   - **Redis:** single short-lived `rediss://` TLS `PING` (`rejectUnauthorized: true`, quits/disconnects immediately — **zero idle connections, zero polling, zero BullMQ workers**).
   - **Object storage:** reports `{ status: "pending", ready: false }` (postponed; no fake config).
   - **Brevo email:** reports `{ provider: "brevo", checkMode: "config_only", status: "not_yet_configured" | "invalid_config" | "configured_not_probed", connectivityVerified: false }` without requiring `BREVO_API_KEY` or sending mail.
- All other paths return `404`; non-`GET` methods on `/health/live` and `/diag` return `405`. Response headers enforce `cache-control: no-store`, `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`, `content-security-policy: default-src 'none'`.

### Exact Render Free Dashboard Configuration (Diagnostic Service)

| Field | Value |
| :--- | :--- |
| **Service Name** | `Agree2Met` *(or `agree2met-staging-diag` to distinguish clearly from the future real API)* |
| **Runtime** | **Node** (`24`) |
| **Region** | **Singapore** |
| **Instance Type** | **Free (`$0` / `512 MB` RAM / `0.1` CPU)** |
| **Branch** | `deploy/render-staging` *(only after explicit push approval)* |
| **Root Directory** | `server` |
| **Build Command** | `PUPPETEER_SKIP_DOWNLOAD=true npm ci --include=dev && ./node_modules/.bin/prisma generate` |
| **Start Command** | `node ops/render-staging-diag.mjs` |
| **Health Check Path** | `/health/live` |
| **Auto-Deploy** | **Off (`No`)** |

### Diagnostic Service Environment Variables (Placeholders Only)

```text
NODE_ENV=production
NODE_VERSION=24
PUPPETEER_SKIP_DOWNLOAD=true
TRUST_PROXY=1
OPS_TOKEN=<64-hex-random-ops-token-min-32-chars>
DATABASE_URL=postgresql://agree2met_app:<PASSWORD>@<POOLER_HOST>:5432/postgres?sslmode=require&connection_limit=2&pool_timeout=5&connect_timeout=5
DIAG_EXPECTED_DB_ROLE=agree2met_app
REDIS_URL=rediss://default:<UPSTASH_TOKEN>@<HOST>:6379
DIAG_TIMEOUT_MS=4000
DIAG_RATE_LIMIT_MAX=10
DIAG_RATE_LIMIT_GLOBAL_MAX=30
DIAG_RATE_LIMIT_WINDOW_MS=60000

# Optional for config-only Brevo status (NOT required to run diagnostics):
BREVO_API_KEY=<optional-restricted-brevo-key>
BREVO_API_URL=https://api.brevo.com/v3/smtp/email
SMTP_FROM=Agree2Met <sender@example.com>
```

### Verification Results

| Check | Result |
| :--- | :--- |
| `node --check ops/render-staging-diag.mjs` | **PASS** (exit 0) |
| `vitest run tests/unit/render-staging-diag.test.ts` | **PASS** — **7/7 tests** (auth fail-closed, constant-time token check, rate limit, secret redaction, timeout/failure `503`, `404`/`405` isolation, Brevo config-only status, bounded pool params) |
| Local Docker end-to-end smoke check (`agree2met_test:5433`, Redis DB `/1:6379`) | **PASS** — `LIVE: 200`, `UNAUTH: 401`, `DIAG: 200` (`appliedMigrations: 15`, `redis.ok: true`, `storage.status: "pending"`, `email.status: "not_yet_configured"`) |
| `npm run typecheck` | **PASS** (exit 0) |
| `npm run build` | **PASS** (exit 0) |
| `npm run lint:security` | **PASS** — 0 errors, 57 pre-existing warnings (**0 new warnings**) |
| `npm run security:scan` | **PASS** — 0 working-tree secrets, 0 Git-history secrets (260 commits), 0 tracked `.env` files, 0 new/copyleft deps |

---

## 6. Recommended Safe Deployment Sequence

1. **Today (₹0):** Keep the synthetic public demo live on Netlify (`https://agree-2-met.netlify.app/`). Continue full backend/E2E verification on local Docker.
2. **Optional immediate staging check (only if you approve Section 5):** Implement and deploy the **read-only, `OPS_TOKEN`-protected connectivity-diagnostic service** on Render Free (`Singapore`, `agree2met_app`, Upstash TLS, Brevo config check) to verify Render → Supabase Pooler + Render → Upstash TLS end-to-end without weakening Agree2Met.
3. **Before deploying the real Agree2Met API:**
   - Provision private S3-compatible object storage (Cloudflare R2 Free allowance if card acceptable, or retry Backblaze B2 `10 GB` Free) and confirm `verifyProductionBucketSecurity()` passes.
   - Verify `agree2met_app` has read-only `SELECT` on `public._prisma_migrations`.
   - Solve **same-origin cookies** (Netlify proxy/redirects under one site origin or a shared custom domain when budget allows).
   - Provide **real hosting** for **ClamAV**, **Chromium PDF worker**, and **4 BullMQ workers** (with higher Redis command allowance than `500k`/mo).
4. **Only then:** Push `deploy/render-staging`, set Render dashboard fields from Section 2 & 3 (with `Auto-Deploy: Off`), verify `runProductionPreflight()` passes completely, and run a controlled staging smoke test.
