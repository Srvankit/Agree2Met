# Agree2Met — Public Beta v1.0 Implementation Report

**Branch:** `feat/public-beta-v1` (created from `deploy/render-staging` at `1d29eeb`)  
**Budget:** Strictly ₹0 / month  
**Status:** **Local implementation and full verification complete (57/57 suites, 389/389 tests PASS).**  
**NOT pushed, NOT merged, NOT deployed, NO remote migrations applied, NO remote emails sent.**

---

## 1. Summary of Changes

### Database (Additive Migration — Applied Locally to `agree2met_test` Only)
- `server/prisma/schema.prisma`
- `server/prisma/migrations/20261228124500_public_beta_v1/migration.sql` (4 new tables, zero changes to existing 37 tables, CHECK constraints, unique constraints, indexes, and idempotent `LOCAL` backfill):
  1. `user_auth_identities` (`LOCAL` / `GOOGLE` multi-provider identities with `UNIQUE(provider, provider_subject)` and `UNIQUE(user_id, provider)`)
  2. `security_email_outbox` (durable write-ahead outbox for `VERIFY_EMAIL`, `PASSWORD_RESET`, `ACCOUNT_DELETED` with terminal payload scrubbing)
  3. `vault_documents` (personal document vault with `PENDING_SCAN` | `CLEAN` | `INFECTED` | `SCAN_ERROR` CHECK constraint)
  4. `storage_deletion_outbox` (reliable retry tracking for deleted Tigris objects)
- `ops/sql/grant-beta-runtime-role.sql` (least-privilege `SELECT, INSERT, UPDATE, DELETE` grants for `agree2met_app`, read-only `SELECT` on `_prisma_migrations`, zero DDL/TRUNCATE).

### Backend (Isolated Beta Profile — Zero Changes to `src/server.ts`, `src/app.ts`, or `src/ops/preflight.ts`)
- `server/src/config/env.ts` — added `BETA_PROFILE` (`false`), `BETA_ENROLLMENT_ENABLED` (`false`), `BETA_MAX_USERS` (`50`), `BETA_MAX_SIGNUPS_PER_HOUR` (`5`), `BETA_MAX_UPLOAD_BYTES` (`10 MiB`), `BETA_MAX_STORAGE_BYTES_PER_USER` (`25 MiB`), `BETA_GLOBAL_STORAGE_BYTES` (`2.5 GiB`), `EMAIL_DISPATCH_MODE` (`queue`|`outbox_inline`), `GOOGLE_OAUTH_ENABLED` (`false`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `SCANNER_WORKER_TOKEN`, `CLIENT_DIST_DIR`. Preserved `REGISTRATION_MODE=invite-only` default.
- `server/src/services/beta-enrollment.service.ts` — atomic PostgreSQL advisory-locked (`pg_advisory_xact_lock`) enrollment cap & hourly signup cap.
- `server/src/services/security-email-outbox.service.ts` — durable write-ahead outbox + bounded inline Brevo HTTPS attempt + payload scrubbing on `SENT`/`DUPLICATE_SUPPRESSED`/`PERMANENT_FAILED` + exponential backoff + resend cooldown (`60 s`, `3/hr`) + bounded ops drain (`max 25`).
- `server/src/services/google-oauth.service.ts` — uses official **`google-auth-library` `10.9.1`** (`Apache-2.0`, already locked in `package-lock.json`). Authorization Code + PKCE `S256`, CSPRNG `state` & `nonce`, HMAC-SHA256-signed short-lived `HttpOnly; Secure; SameSite=Lax` `oauth_tx` cookie (survives Render restarts), strict `iss`/`aud`/`exp`/`nonce`/`email_verified` validation, **no auto-linking on matching email (`link_required`)**, explicit account linking, `409` duplicate `sub` conflict check, and last-login-method unlink protection.
- `server/src/services/vault.service.ts` — streamed `busboy` upload → `file-validator.ts` magic-byte/PDF/ZIP/EXIF validation → atomic per-user (`25 MiB`) & global (`2.5 GiB`) quota check (including `PENDING_SCAN`, `CLEAN`, `SCAN_ERROR`, and pending `storage_deletion_outbox`!) → private Tigris `quarantine/` prefix. Hard fail-closed `403` download/preview gating unless `scanStatus === 'CLEAN' && scannedAt !== null`. Zero `storageKey`/`quarantineKey` leakage.
- `server/ops/vault-scan-worker.mjs` (+ `.d.mts`) — owner-operated **local Docker ClamAV** (`127.0.0.1:3310`) worker (SHA-256 verification before scan, `CLEAN` promotion to `beta-clean/` + delete quarantine, `INFECTED` immediate quarantine delete, `SCAN_ERROR` left blocked). Never runs on scheduled GitHub Actions runners.
- `server/src/api/controllers/beta-auth.controller.ts`, `server/src/api/routes/beta-auth.routes.ts`, `server/src/api/routes/vault.routes.ts`, `server/src/api/routes/beta-ops.routes.ts`.
- `server/src/beta-app.ts` & `server/src/beta-server.ts` — isolated same-origin beta server explicitly requiring `BETA_PROFILE=true`; mounts **only** health, beta auth/OAuth, user profile, vault, ops, and optional static SPA files (**zero** signing, execution, PDF, AI, reminders, or team-invite routes!).

### Real-Mode Zero-Mock Frontend
- `client/vite.beta.config.ts` (`npm run build:beta` → `client/dist-beta/`, **`243.05 kB` JS / `74.00 kB` gzipped**, **`15.77 kB` CSS / `4.05 kB` gzipped**, built in `465ms`).
- `client/beta/{index.html,styles.css,main.tsx,betaApi.ts,BetaApp.tsx}` — strict same-origin `/api/v1/*`, `credentials: 'include'`, `X-Requested-With: XMLHttpRequest`, double-submit `X-CSRF-Token`, zero mock data, honest unavailable/loading state with Retry, empty personal workspace, vault status badges (`Pending Security Scan`, `Clean — Available`, `Blocked — Malware Detected`, `Scan Error — Blocked`), Google sign-in & link/unlink, password set/change, session list/revoke, and account deletion.
- Netlify synthetic demo (`vite.demo.config.ts` & `netlify.toml`) and full production SSR app (`vite.config.ts`) remain **completely untouched**.

---

## 2. Verification Results

| Check | Result |
| :--- | :--- |
| Prisma `migrate deploy` + `migrate status` (local `agree2met_test:5433`) | **PASS** — 16/16 migrations, up to date |
| `npm run typecheck` (server) | **PASS** (exit 0) |
| `npm run build` (server) | **PASS** (exit 0) |
| `npm run build:beta` (client real-mode SPA) | **PASS** (`465ms`, zero demo/mock strings verified) |
| `node --check ops/vault-scan-worker.mjs` | **PASS** (exit 0) |
| `tests/integration/public-beta-v1.test.ts` (two-account isolation, fail-closed `403`, real local Docker ClamAV CLEAN & EICAR `INFECTED`, unreachable `SCAN_ERROR`, OAuth PKCE/state/nonce/no-auto-link/`409`/last-login-method, `SecurityEmailOutbox` scrubbing, atomic `BETA_MAX_USERS` concurrency, zero-mock bundle audit) | **PASS** — **6/6 tests** |
| **Complete backend regression suite (`vitest run --no-file-parallelism`)** | **PASS** — **57/57 files, 389/389 tests** (`110.52s`, zero failures, zero skips) |
| `npm run lint:security` | **PASS** — 0 errors, 64 warnings (7 expected `fs`/object-injection heuristics in new beta files) |
| `npm run security:scan` | **PASS** — 0 working-tree secrets, 0 Git-history secrets (263 commits), 0 tracked `.env` files, 0 new/copyleft deps |

### Measured Same-Origin Beta Memory Footprint (vs Render Free `512 MB`)
- **Idle RSS (`node dist/beta-server.js` serving `client/dist-beta/`):** **`116.9 MB`** (`22.8%` of `512 MB`)
- **Peak RSS across 10 Argon2id login attempts:** **`120.9 MB`** (`23.6%` of `512 MB` — **`~391 MB` headroom**)
- Verified HTTP responses: `/health/live` → `200`, `/` (SPA) → `200`, `/api/v1/auth/registration-config` → `200`.

---

## 3. Google Cloud Console Setup Instructions (₹0)

1. Create a Google Cloud project (no billing required for OAuth).
2. Configure **OAuth consent screen** → External, scopes strictly **`openid`, `email`, `profile`** (non-sensitive scopes).
3. Create **OAuth 2.0 Client ID** (type: **Web application**):
   - Authorized JavaScript origin: `https://agree2met.onrender.com`
   - Authorized redirect URI: `https://agree2met.onrender.com/api/v1/auth/oauth/google/callback`
4. Store `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` **only** as Render secret environment variables.

---

## 4. Sanitized Render Environment Template (Same-Origin Public Beta — Placeholders Only)

```text
NODE_ENV=production
NODE_VERSION=24
BETA_PROFILE=true
REGISTRATION_MODE=open
BETA_ENROLLMENT_ENABLED=true
BETA_MAX_USERS=50
BETA_MAX_SIGNUPS_PER_HOUR=5
BETA_MAX_UPLOAD_BYTES=10485760
BETA_MAX_STORAGE_BYTES_PER_USER=26214400
BETA_GLOBAL_STORAGE_BYTES=2684354560

TRUST_PROXY=1
CLIENT_URL=https://agree2met.onrender.com
COOKIE_DOMAIN=agree2met.onrender.com
CLIENT_DIST_DIR=/opt/render/project/src/client/dist-beta

DATABASE_URL=postgresql://agree2met_app:<PASSWORD>@<POOLER_HOST>:5432/postgres?sslmode=require&connection_limit=3&pool_timeout=15
REDIS_URL=rediss://default:<UPSTASH_TOKEN>@<HOST>:6379
REDIS_KEY_PREFIX=agree2met_beta

EMAIL_PROVIDER=brevo
EMAIL_DISPATCH_MODE=outbox_inline
BREVO_API_KEY=<RESTRICTED_BREVO_TRANSACTIONAL_KEY>
BREVO_API_URL=https://api.brevo.com/v3/smtp/email
BREVO_TIMEOUT_MS=8000
SMTP_FROM=Agree2Met <sender@example.com>

GOOGLE_OAUTH_ENABLED=true
GOOGLE_CLIENT_ID=<GOOGLE_OAUTH_CLIENT_ID>
GOOGLE_CLIENT_SECRET=<GOOGLE_OAUTH_CLIENT_SECRET>
GOOGLE_REDIRECT_URI=https://agree2met.onrender.com/api/v1/auth/oauth/google/callback

STORAGE_ENDPOINT=https://t3.storage.dev
STORAGE_PORT=443
STORAGE_USE_SSL=true
STORAGE_REGION=auto
STORAGE_FORCE_PATH_STYLE=false
STORAGE_SEND_ACL=false
STORAGE_BUCKET=agree2met-staging
STORAGE_ACCESS_KEY=<TIGRIS_RUNTIME_READWRITE_ACCESS_KEY>
STORAGE_SECRET_KEY=<TIGRIS_RUNTIME_READWRITE_SECRET_KEY>

AI_PROVIDER=off
JWT_ACCESS_SECRET=<64+-char-random-secret-A>
JWT_REFRESH_SECRET=<64+-char-random-secret-B>
OPS_TOKEN=<64-hex-random-ops-token>
SCANNER_WORKER_TOKEN=<64-hex-random-scanner-worker-token>
```

**Render Build & Start Commands (When Approved Later):**
- Root Directory: *(blank — repo root `.`)*
- Build Command: `PUPPETEER_SKIP_DOWNLOAD=true npm --prefix server ci --include=dev && ./server/node_modules/.bin/prisma generate --schema=server/prisma/schema.prisma && npm --prefix server run build && npm --prefix client ci --include=dev && npm --prefix client run build:beta`
- Start Command: `node server/dist/beta-server.js`
- Health Check Path: `/health/live`

---

## 5. Local ClamAV Scanner Worker Usage (Owner Workstation)

With Docker Desktop running (`agree2met-clamav` on `127.0.0.1:3310`), execute on-demand using masked process-scoped env vars:

```text
BETA_API_URL=https://agree2met.onrender.com
SCANNER_WORKER_TOKEN=<same-token-as-render>
STORAGE_ENDPOINT=https://t3.storage.dev
STORAGE_REGION=auto
STORAGE_FORCE_PATH_STYLE=false
STORAGE_BUCKET=agree2met-staging
STORAGE_ACCESS_KEY=<TIGRIS_RUNTIME_READWRITE_ACCESS_KEY>
STORAGE_SECRET_KEY=<TIGRIS_RUNTIME_READWRITE_SECRET_KEY>
CLAMAV_HOST=127.0.0.1
CLAMAV_PORT=3310
node server/ops/vault-scan-worker.mjs
```

---

## 6. Migration Review & Rollback Procedure

- **Forward (manual only, never on startup):**
  1. Run `server/prisma/migrations/20261228124500_public_beta_v1/migration.sql` using privileged migration credentials on Supabase staging.
  2. Run `ops/sql/grant-beta-runtime-role.sql` to grant least-privilege CRUD to `agree2met_app`.
- **Rollback (additive tables only):**
  1. Revert Render service start command back to `node ops/render-staging-diag.mjs` (diagnostic mode).
  2. If schema rollback is ever required (after confirming zero real user data), drop only the 4 new tables in reverse order: `DROP TABLE storage_deletion_outbox, vault_documents, security_email_outbox, user_auth_identities;` — all 37 original tables remain completely untouched.

---

## 7. Honest Remaining Items Before Public Beta Go-Live

1. Owner review & approval to commit/push `feat/public-beta-v1` (currently uncommitted locally).
2. Manually apply migration `20261228124500_public_beta_v1` + `grant-beta-runtime-role.sql` on Supabase staging.
3. Configure Google Cloud OAuth 2.0 Web Client credentials.
4. Configure exact non-demo origin `https://agree2met.onrender.com` in Tigris CORS (`GET`/`HEAD` only, no `*`).
5. **Known operational limitation:** `express-rate-limit` uses in-memory `MemoryStore` (resets on Render Free 15-min idle sleep); database-backed `User.lockedUntil`, `BETA_MAX_USERS`, `BETA_MAX_SIGNUPS_PER_HOUR`, `security_email_outbox`, and `UserSession` all persist across restarts.
6. **Known email limitation:** Brevo click tracking cannot be disabled per request via API; plain-text URLs are included in all verification and password-reset emails as mitigation alongside short-lived single-use hashed tokens.
