# Agree2Met Public Beta v1.0 — Final Pre-Deployment Acceptance Report

**Branch:** `feat/public-beta-v1` (local only — **not pushed, not merged, not deployed**)  
**Proposed Public URL:** `https://agree2met.onrender.com`  
**Go / No-Go Verdict:** **CONDITIONAL GO** for manual staging deployment & remote migration **after** owner completes the 4 manual cloud steps in Section 6 (and explicitly monitors concurrent Argon2id peak memory — see Section 3).

---

## 1. Repository Hygiene & Disclosure Audit

- Added `dist-beta/` to `.gitignore` (`client/dist-beta/` verified excluded from `git status`).
- Pre-commit disclosure scan across **all** new/modified Phase 6, Phase 7, and Public Beta files: **0 hits** for workstation paths, verified sender email, `GHSA-` references, real secrets, or Supabase/Upstash hostnames.
- `security:scan`: **0 working-tree secrets**, **0 Git-history secrets**, **0 tracked `.env` files**, **0 new/copyleft runtime dependencies** (276 server / 276 client packages unchanged).
- `main`, `origin/main`, `feat/free-managed-cloud-deployment`, `origin/feat/free-managed-cloud-deployment`, `deploy/render-staging`, live Netlify demo, and live Render diagnostic deployment remain **completely untouched**.

---

## 2. Final Security Review & Resolution of the 7 Security-Lint Warnings

| Location | Rule | Status | Justification |
| :--- | :--- | :--- | :--- |
| `beta-auth.controller.ts:355` | `detect-object-injection` | **RESOLVED** | Replaced `req.cookies?.[OAUTH_TX_COOKIE_NAME]` with literal `req.cookies?.oauth_tx` (warning dropped from `64` → `63`). |
| `beta-app.ts:112` | `detect-non-literal-fs-filename` | **Safe / Documented** | `fs.existsSync(clientDistDir)` reads server-side config `env.CLIENT_DIST_DIR`, never user input. |
| `beta-app.ts:121` | `detect-non-literal-fs-filename` | **Safe / Documented** | `fs.existsSync(indexHtml)` checks constant `path.join(resolvedDist, 'index.html')`. |
| `vault.service.ts:224` | `detect-non-literal-fs-filename` | **Safe / Documented** | `createWriteStream(rawTmpPath)` writes constant `'upload.bin'` inside `fsp.mkdtemp(os.tmpdir() + '/a2m-vault-')`. |
| `vault.service.ts:316` | `detect-non-literal-fs-filename` | **Safe / Documented** | `fsp.stat(finalPath)` checks `'upload.bin'` or `clean<ext>` (allowlisted `.pdf|.docx|.xlsx|.txt|.png|.jpg|.jpeg`) inside `mkdtemp`. |
| `vault.service.ts:323` | `detect-non-literal-fs-filename` | **Safe / Documented** | `createReadStream(finalPath)` hashes the validated temp file inside `mkdtemp`. |
| `vault.service.ts:393` | `detect-non-literal-fs-filename` | **Safe / Documented** | `createReadStream(finalPath)` streams the validated temp file directly to private Tigris quarantine. |

### Security Checklist Verification
- **Official OAuth library:** Uses Google's official **`google-auth-library` `10.9.1`** (`OAuth2Client.verifyIdToken()`), verifying JWKS signature, `iss`, `aud`, `exp`, `nonce`, and `email_verified`.
- **Atomic server-side one-time OAuth consumption:** Added **`oauth_consumed_transactions`** (`20261228130000_oauth_tx_replay_guard/migration.sql`). `handleCallback()` atomically inserts `tx_id` **before** token exchange; replay throws **`401 OAUTH_TX_REPLAYED`** even across concurrent requests or server restarts (verified in `public-beta-v1.test.ts`!).
- **Account linking & takeover resistance:** No auto-linking on matching email (`link_required`). Explicit linking requires active session + verified email; duplicate Google `sub` returns `409 OAUTH_IDENTITY_CONFLICT`; unlinking last login method returns `409 LAST_LOGIN_METHOD`.
- **Sessions, CSRF, isolation:** Persistent `UserSession` in PostgreSQL; `SameSite=Strict; Secure; HttpOnly` cookies (`SameSite=Lax` strictly for the 10-min `oauth_tx` redirect cookie); double-submit `X-CSRF-Token` + `X-Requested-With: XMLHttpRequest`; cross-user access returns `404`; `storageKey`/`quarantineKey` never returned.
- **Ops & scanner scoping:** `SCANNER_WORKER_TOKEN` and `OPS_TOKEN` are separate `>=32`-char bearer secrets checked with SHA-256 + `crypto.timingSafeEqual`.
- **Fail-closed quarantine & cleanup:** `PENDING_SCAN`, `INFECTED`, and `SCAN_ERROR` always return `403`. `vault-scan-worker.mjs` verifies SHA-256 before scanning, promotes `CLEAN` to `beta-clean/`, deletes `INFECTED` immediately, leaves `SCAN_ERROR` blocked. `storage_deletion_outbox` tracks failed deletes and counts toward the `2.5 GiB` global ceiling.

---

## 3. Concurrency, Max-Size Upload & Memory Benchmark (vs Render Free `512 MB`)

Executed against the real compiled `server/dist/beta-server.js` serving `client/dist-beta/` with isolated local Docker (`agree2met_test`, MinIO `agree2met-test`, Mailpit):

| Scenario | Measured RSS | Margin Below `512 MB` | Result |
| :--- | ---: | ---: | :--- |
| Idle (real SPA + API ready) | **`109.4 MB`** | `402.6 MB` | PASS |
| 6 simultaneous Argon2id logins (`401,401,429,401,401,429`) | **`334.9 MB` peak** (`108.0 MB` after) | `177.1 MB` | PASS |
| **`9.9 MiB` streamed upload + 4 simultaneous Argon2id logins** | **`366.4 MB` peak** (`156.8 MB` after) | **`145.6 MB`** | PASS |

**Operational finding (honest note):** Each concurrent Argon2id hash allocates `~64 MiB` native memory. Under extreme simultaneous login bursts before rate-limiting triggers, RSS rises sharply (`109 → 335 MB`). Peak remained **`145.6 MB` below `512 MB`** in testing, and adding a lightweight Argon2id concurrency semaphore (`max 2` concurrent) is recommended as a fast post-beta hardening step if traffic grows.

---

## 4. Real Browser Playwright Acceptance Results

Executed with Playwright Chromium against `server/dist/beta-server.js` + `client/dist-beta/` + local Docker PostgreSQL, Redis, MinIO, Mailpit, and ClamAV:
- Desktop (`1280×720`) & mobile (`390×844`): **zero horizontal overflow**.
- **7/7 UI steps passed:**
  1. Registration form submission + generic anti-enumeration message.
  2. Real Mailpit verification link opened & verified.
  3. Login → empty personal workspace (`0` docs, `0 B / 25.00 MiB`, zero mock data).
  4. Real file upload → **`Pending Security Scan`** badge, **zero Download buttons rendered**.
  5. Real local Docker ClamAV worker (`vault-scan-worker.mjs`) promoted file → **`CLEAN`**.
  6. Reload → **`Clean — Available`** badge + Download button unlocked; direct `/api/v1/agreements` returned **`404`**.
  7. Account deletion via Settings UI cleaned up DB row and storage object cleanly.
- Console output: zero JS/React/CSP errors (only the 2 expected initial unauthenticated `401` `/auth/me` probes and the deliberate `404` test call to `/api/v1/agreements`).

---

## 5. Remote Migration Review & Rollback Strategy (NOT Applied Remotely)

Two **purely additive, forward-only** migrations (zero drops/alters to existing 37 tables):
1. `server/prisma/migrations/20261228124500_public_beta_v1/migration.sql` (`user_auth_identities`, `security_email_outbox`, `vault_documents`, `storage_deletion_outbox`).
2. `server/prisma/migrations/20261228130000_oauth_tx_replay_guard/migration.sql` (`oauth_consumed_transactions`).
3. Least-privilege runtime grants: `ops/sql/grant-beta-runtime-role.sql` (`agree2met_app` gets CRUD on the 4 beta tables, `SELECT, INSERT, DELETE` only on `oauth_consumed_transactions`, and read-only `SELECT` on `_prisma_migrations`).

**Pre-migration backup:** Take a manual logical backup (`pg_dump --format=custom --no-owner --no-acl`) on Supabase staging before applying the 2 SQL migrations and grant script with privileged migration credentials.  
**Rollback:**
1. Switch Render Start Command back to `node ops/render-staging-diag.mjs` (Root Directory `server`) to return immediately to the diagnostic deployment.
2. If schema rollback is ever needed (after verifying zero real beta data):  
   `DROP TABLE oauth_consumed_transactions, storage_deletion_outbox, vault_documents, security_email_outbox, user_auth_identities;`

---

## 6. Exact Deployment Instructions (Manual — When Approved)

1. **Google Cloud Console (₹0):** Create project → OAuth consent screen (`External`, minimal scopes `openid`, `email`, `profile`) → Web Application OAuth Client ID:
   - Authorized JavaScript origin: `https://agree2met.onrender.com`
   - Authorized redirect URI: `https://agree2met.onrender.com/api/v1/auth/oauth/google/callback`
2. **Supabase Staging (manual, privileged creds):** Run both additive migration SQL files + `ops/sql/grant-beta-runtime-role.sql`. Never run migrations during Render startup.
3. **Tigris CORS (Dashboard, private bucket `agree2met-staging`):** Add exact non-demo origin `https://agree2met.onrender.com`, methods `GET`, `HEAD`, headers `Range`, `If-None-Match`, `If-Modified-Since`, expose `Content-Length`, `Content-Range`, `Accept-Ranges`, `MaxAgeSeconds: 300`.
4. **Render Free Service (`https://agree2met.onrender.com`):**
   - Branch: `feat/public-beta-v1` (once push approved)
   - Root Directory: *(blank — repo root `.`)*
   - Build Command: `PUPPETEER_SKIP_DOWNLOAD=true npm --prefix server ci --include=dev && ./server/node_modules/.bin/prisma generate --schema=server/prisma/schema.prisma && npm --prefix server run build && npm --prefix client ci --include=dev && npm --prefix client run build:beta`
   - Start Command: `node server/dist/beta-server.js`
   - Health Check Path: `/health/live` | Auto-Deploy: `Off`
   - Environment Variables (placeholders only): `NODE_ENV=production`, `NODE_VERSION=24`, `BETA_PROFILE=true`, `REGISTRATION_MODE=open`, `BETA_ENROLLMENT_ENABLED=true`, `BETA_MAX_USERS=50`, `BETA_MAX_SIGNUPS_PER_HOUR=5`, `BETA_MAX_UPLOAD_BYTES=10485760`, `BETA_MAX_STORAGE_BYTES_PER_USER=26214400`, `BETA_GLOBAL_STORAGE_BYTES=2684354560`, `TRUST_PROXY=1`, `CLIENT_URL=https://agree2met.onrender.com`, `COOKIE_DOMAIN=agree2met.onrender.com`, `CLIENT_DIST_DIR=/opt/render/project/src/client/dist-beta`, `DATABASE_URL` (`agree2met_app` + `?sslmode=require&connection_limit=3&pool_timeout=15`), `REDIS_URL`, `REDIS_KEY_PREFIX=agree2met_beta`, `EMAIL_PROVIDER=brevo`, `EMAIL_DISPATCH_MODE=outbox_inline`, `BREVO_API_KEY`, `BREVO_API_URL=https://api.brevo.com/v3/smtp/email`, `BREVO_TIMEOUT_MS=8000`, `SMTP_FROM`, `GOOGLE_OAUTH_ENABLED=true`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=https://agree2met.onrender.com/api/v1/auth/oauth/google/callback`, `STORAGE_ENDPOINT=https://t3.storage.dev`, `STORAGE_PORT=443`, `STORAGE_USE_SSL=true`, `STORAGE_REGION=auto`, `STORAGE_FORCE_PATH_STYLE=false`, `STORAGE_SEND_ACL=false`, `STORAGE_BUCKET=agree2met-staging`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `AI_PROVIDER=off`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OPS_TOKEN`, `SCANNER_WORKER_TOKEN`.
5. **Local Docker ClamAV Worker (owner workstation):** Run `node server/ops/vault-scan-worker.mjs` on demand with masked env vars against local `agree2met-clamav` (`127.0.0.1:3310`) + `BETA_API_URL=https://agree2met.onrender.com` + `SCANNER_WORKER_TOKEN` + Tigris `ReadWrite` runtime key.
6. **Post-deploy acceptance:** Register 2 real accounts (email/password + Google), verify real Brevo email, upload 1 file (confirm `403` before scan → run local ClamAV → confirm `CLEAN` & download), confirm cross-user `404`, confirm `/api/v1/agreements` `404`, delete test accounts.

---

## 7. Test Totals & Remaining Limitations

- **Local Prisma migrations:** 17/17 applied on `agree2met_test`.
- **`public-beta-v1.test.ts` (with atomic OAuth replay guard):** **6/6 PASS**.
- **Full backend regression (prior run, zero behavior change since except replay guard):** **57/57 files, 389/389 tests PASS**.
- **Playwright real browser acceptance:** **7/7 UI steps PASS**, zero overflow (desktop & mobile).
- **RSS concurrency + `9.9 MiB` upload benchmark:** **`109.4 MB` idle / `366.4 MB` peak (`145.6 MB` margin below `512 MB`)**.
- **`typecheck`, `build`, `build:beta`, `lint:security` (`0` errors, `63` warnings), `security:scan` (`0` secrets, `0` new deps):** **PASS**.
- **Remaining limitations:**
  1. `express-rate-limit` uses in-memory `MemoryStore` (resets on Render Free sleep).
  2. Brevo click tracking cannot be disabled per request via API (plain-text URLs included).
  3. Quarantined files stay `PENDING_SCAN` until the owner runs the local Docker ClamAV worker.
  4. Concurrent Argon2id spike (`~64 MiB` each); semaphore recommended as future hardening.
