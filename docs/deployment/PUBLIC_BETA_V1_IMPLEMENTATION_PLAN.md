# Agree2Met — Public Beta v1.0 Implementation Plan (Real Auth, Zero Mock Data, Strict ₹0)

**Branch Baseline:** `deploy/render-staging` (uncommitted review document — **no code changed, no migrations applied, no deployment performed**)  
**Budget:** Strictly ₹0 / month (no Oracle Cloud, no paid VPS, no paid SaaS)  
**Separate Preserved Assets:** Netlify public synthetic demo (`https://agree-2-met.netlify.app/`), Render diagnostics (`https://agree2met.onrender.com`), `main`, `feat/free-managed-cloud-deployment`, Supabase staging, Upstash staging, Tigris staging (`agree2met-staging`).

---

## 1. Executive Summary & Core Principle

Public Beta v1.0 converts the verified free-tier infrastructure (**Supabase PostgreSQL + Tigris Private Storage + Brevo HTTPS Email + Same-Origin Render Free**) into a **genuine, persistent, multi-user personal document workspace** with:
- **Real email/password + Google OAuth 2.0 / OIDC authentication**, email verification, password reset, persistent DB sessions, account linking, profile management, and account deletion.
- **Zero mock data, zero demo fallbacks, zero seeded accounts** — every new user begins with an empty personal workspace.
- **Private Tigris object storage with fail-closed quarantine** — unscanned files can **never** be previewed, downloaded, or released.
- **Disabled / hidden out-of-scope features** — signing, reminders, AI assistant, team invitations, and agreement execution routes are **not** mounted/exposed in the beta profile.
- **Same-origin Render Free hosting** serving both the compiled real-mode frontend static bundle and the lightweight Express API from one origin (solving `SameSite=Strict` cookies natively).

> **Important honesty boundary:** Because ClamAV cannot run inside Render Free's `512 MB` RAM, files remain safely quarantined (`PENDING_SCAN`) until scanned by an **external zero-cost local / on-demand ClamAV worker** (using the repo's existing Docker `agree2met-clamav` image on the owner's machine or a scheduled free CI runner). No file is ever marked `CLEAN` without a real ClamAV scan.

---

## 2. Feature Scope (Public Beta v1.0)

| Feature | Included? | Notes |
| :--- | :-: | :--- |
| Email/password registration & login | **Yes** | Reuses `auth.service.ts`, Argon2id, lockout, generic anti-enumeration responses |
| Google OAuth 2.0 / OIDC register & login | **Yes** | Authorization Code + PKCE (`S256`) + `state` + `nonce` + ID token verification |
| Secure account linking (Google ↔ Local) | **Yes** | Explicit user action requiring active session + recent reauthentication + verified email match |
| Email verification & resend | **Yes** | Brevo HTTPS outbox delivery, SHA-256 hashed 24 h single-use token, cooldown & rate limit |
| Forgot password & password reset | **Yes** | Brevo HTTPS outbox delivery, 1 h single-use token, revokes all active sessions on reset |
| Persistent sessions, list, revoke, logout | **Yes** | Reuses `UserSession` table in Supabase PostgreSQL (survives Render Free restarts) |
| Profile management (name, theme, avatar opt.) | **Yes** | Real `UserProfile` reads/writes; avatar excluded or gated by same quarantine pipeline |
| Account deletion | **Yes** | Requires password or recent OAuth reauth; deletes Tigris objects + cascades DB rows |
| Personal document vault (real Tigris uploads) | **Yes** | Streamed upload → magic-byte/PDF/ZIP/EXIF validation → Tigris quarantine → fail-closed status |
| Document metadata, integrity SHA-256, delete | **Yes** | Real DB + Tigris `DeleteObject` (works in any scan state; audit logged) |
| Agreement signing / execution / PDF worker | **No** | Not mounted / disabled behind `BETA_PROFILE=true` |
| Reminders / cron schedulers / AI assistant | **No** | Not mounted / disabled behind `BETA_PROFILE=true` |
| Multi-member teams / org invites | **No** | Each user gets an isolated personal workspace (`Organization` + `OWNER` membership) |
| Mock repositories / demo fallback data | **Forbidden** | Hard-disabled in real-mode build (`VITE_APP_MODE=real`, `VITE_PUBLIC_DEMO_BUILD=false`) |

---

## 3. Authentication & Account-Linking Architecture

Reuse Agree2Met's existing `User`, `UserProfile`, `UserSession`, `Organization`, `OrganizationMember`, Argon2id (`password.util.ts`), `crypto.util.ts`, `cookie.util.ts`, and `csrf.middleware.ts`. Do **not** build a second independent auth system.

### 3.1 Flows
1. **Email/Password Registration (`POST /api/v1/auth/register`):**
   - Bounded beta enrollment check (Section 3.3) — if cap hit or email exists, perform `dummyPasswordVerify()` and return the **exact same generic message** (`GENERIC_REGISTER_MESSAGE`).
   - Creates `User` (`isEmailVerified: false`), `UserProfile`, personal `Organization`, `OrganizationMember(OWNER)`, and hashed `24 h` verification token in one DB transaction.
   - Dispatches verification email via the bounded Brevo HTTPS outbox (Section 5).
2. **Email Verification (`POST /api/v1/auth/verify-email`) & Resend (`POST /api/v1/auth/resend-verification`):**
   - Verifies SHA-256 hashed single-use token, sets `isEmailVerified: true`, clears token hash/expiry.
   - Resend enforces per-email cooldown (`60 s`), hourly cap (`3/hr`), IP rate limit, and returns a generic response regardless of whether the email exists or is already verified.
3. **Email/Password Login (`POST /api/v1/auth/login`):**
   - Existing Argon2id verification + login lockout + unverified-email handling.
   - Creates persistent `UserSession` row (`refreshTokenHash`, `familyId`, `userAgent`, `ipAddress`, `expiresAt: +14d`).
   - Issues `SameSite=Strict; Secure; HttpOnly` cookies (`access_token` `15 m`, `refresh_token` `14 d` scoped to `/api/v1/auth`) + `csrf_token` (`HttpOnly: false`).
4. **Google OAuth 2.0 / OIDC (`GET /api/v1/auth/oauth/google/start`, `GET /api/v1/auth/oauth/google/callback`):**
   - `start`: generates CSPRNG `state`, `nonce`, and PKCE `code_verifier` (`S256` challenge). Stores encrypted/signed short-lived (`10 min`) `HttpOnly; Secure; SameSite=Lax` transient cookie (`oauth_tx`) — survives Render restarts with zero Redis dependency! (`SameSite=Lax` is required specifically on the OAuth callback redirect, then normal session cookies remain `SameSite=Strict`!)
   - `callback`: verifies `state`, consumes & clears `oauth_tx` cookie, exchanges `code` + `code_verifier` server-to-server over HTTPS with `https://oauth2.googleapis.com/token` (bounded `8 s` timeout, `redirect: 'error'`), cryptographically verifies ID token signature against Google's JWKS (`iss`, `aud === GOOGLE_CLIENT_ID`, `exp`, `nonce`, `email_verified === true`), then:
     - **Existing `(GOOGLE, sub)` identity:** logs in, creates `UserSession`, redirects to `/app`.
     - **No `(GOOGLE, sub)` AND no `User` with `email`:** if beta enrollment allows, creates `User` (`passwordHash: null`, `isEmailVerified: true`), `UserProfile`, personal `Organization`, `OrganizationMember(OWNER)`, `UserAuthIdentity`, and `UserSession`.
     - **Existing `LOCAL` user with same `email` (NOT yet linked):** **DO NOT auto-link on email match alone!** Redirects to `/login?reason=link_required` with zero session issued — prevents account-takeover/pre-hijacking. User must sign in with password and trigger explicit account linking!
5. **Explicit Account Linking (`POST /api/v1/auth/oauth/google/link/start` + callback & `POST /api/v1/auth/password/set`):**
   - Requires authenticated session + recent reauthentication (`lastReauthAt <= 10 min` or current password check) + `email_verified === true` + exact email match (or explicit confirmed identity link).
   - Stores `linkUserId` inside the signed `oauth_tx` cookie; refuses if `(GOOGLE, sub)` is already linked to another user.
   - Allows OAuth-only users to set a local password (and unlink only if at least one active login method remains!).
6. **Forgot/Reset Password (`POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password`):**
   - Existing generic response, 1 h single-use token, revokes **all** `UserSession` rows for that user on reset, records audit event.
7. **Account Deletion (`DELETE /api/v1/users/me`):**
   - Requires current password (or recent Google reauthentication for passwordless Google accounts).
   - Schedules/deletes all user objects in Tigris (`quarantine/` and `clean/`), deletes `UserSession`, `UserAuthIdentity`, `BetaDocument`, `UserProfile`, personal `Organization`, and `User`.
   - If Tigris object deletion fails, records pending cleanup rows (`StorageDeletionOutbox`) rather than silently orphaning files!

### 3.2 Persistent Sessions Across Render Restarts
- `UserSession` rows live in **Supabase PostgreSQL**, and JWT signing keys (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`) live in Render Secrets — **zero in-memory session storage**. Users remain logged in across Render Free sleep/restart cycles.
- Lockout & rate-limit note: `lockout.service.ts` currently falls back to in-memory `Map` when Redis is disconnected; on beta without continuous Redis polling, add a small DB-backed lockout/rate-limit counter using existing `User.failedLoginAttempts` / `User.lockedUntil` (already in `schema.prisma`!) plus `AuthRateLimitEvent` or bounded Upstash calls only on login/register/reset events (negligible Redis commands!).

### 3.3 Bounded Public-Beta Enrollment (Preserving `invite-only`)
- Keep `REGISTRATION_MODE` default **`invite-only`** intact — never remove existing `invite-only`/`closed` checks.
- Add explicit opt-in beta guard variables:
  - `BETA_ENROLLMENT_ENABLED=true` (when `REGISTRATION_MODE=open` in beta profile)
  - `BETA_MAX_USERS=50` (hard DB count cap checked transactionally; `dummyPasswordVerify()` + generic message when full)
  - `BETA_MAX_SIGNUPS_PER_HOUR=10`
  - `BETA_MAX_STORAGE_BYTES_PER_USER=26214400` (`25 MiB` per user → `50 × 25 MiB = 1.25 GiB`, comfortably inside Tigris `5 GB` free tier!)
  - `BETA_MAX_UPLOAD_BYTES=10485760` (`10 MiB` per file)

---

## 4. Required Prisma Schema Migrations (Review Only — NOT Applied)

Additive, backwards-compatible migration preserving all 37 existing tables and `agree2met_app` least-privilege boundaries:

1. **`user_auth_identities` (`UserAuthIdentity`)** — supports Google OAuth + explicit multi-provider linking:
   - `id` (UUID PK), `user_id` (FK `users.id` ON DELETE CASCADE), `provider` (`VARCHAR(32)` — `'LOCAL'` \| `'GOOGLE'`), `provider_subject` (`VARCHAR(255)` — Google `sub`), `provider_email` (`VARCHAR(255)`), `email_verified` (`BOOLEAN`), `linked_at` (`TIMESTAMPTZ`), `last_used_at` (`TIMESTAMPTZ`)
   - `UNIQUE(provider, provider_subject)`, `UNIQUE(user_id, provider)`, `INDEX(user_id)`
   - **Data backfill:** insert `('LOCAL', users.id::text, users.email, users.is_email_verified)` for any existing `LOCAL` users (currently 0 in staging).
2. **`security_email_outbox` (`SecurityEmailOutbox`)** — durable delivery state for user-scoped verification/reset/deletion emails (does **not** require `organization_id` or BullMQ):
   - `id` (UUID PK), `user_id` (nullable FK `users.id` ON DELETE SET NULL), `purpose` (`VARCHAR(40)` — `'VERIFY_EMAIL'` \| `'PASSWORD_RESET'` \| `'ACCOUNT_DELETED'`), `recipient_email` (`VARCHAR(255)`), `subject` (`VARCHAR(300)`), `payload_json` (JSON — **clears sensitive link URLs immediately after `SENT` or expiry!**), `delivery_key` (`VARCHAR(220)` UNIQUE), `status` (`VARCHAR(24)` — `'PENDING'` \| `'SENT'` \| `'RETRYABLE_FAILED'` \| `'PERMANENT_FAILED'` \| `'DUPLICATE_SUPPRESSED'`), `attempt_count` (`INT`), `next_retry_at` (`TIMESTAMPTZ`), `sent_at` (`TIMESTAMPTZ`), `last_error` (`VARCHAR(300)`), `expires_at` (`TIMESTAMPTZ`), `created_at` (`TIMESTAMPTZ`)
   - `INDEX(status, next_retry_at)`
3. **`vault_documents` (`VaultDocument`)** — personal document vault (avoids creating fake agreements):
   - `id` (UUID PK), `organization_id` (FK `organizations.id` ON DELETE CASCADE), `owner_user_id` (FK `users.id` ON DELETE CASCADE), `original_filename` (`VARCHAR(255)`), `sanitized_filename` (`VARCHAR(255)`), `mime_type` (`VARCHAR(150)`), `file_size_bytes` (`BIGINT`), `sha256` (`VARCHAR(64)`), `storage_key` (`VARCHAR(500)` — never exposed in API responses!), `quarantine_key` (`VARCHAR(500)` nullable), `scan_status` (`VARCHAR(32)` — `'PENDING_SCAN'` \| `'CLEAN'` \| `'INFECTED'` \| `'SCAN_ERROR'`), `scan_detail` (`VARCHAR(200)` nullable), `scanned_at` (`TIMESTAMPTZ` nullable), `deleted_at` (`TIMESTAMPTZ` nullable), `created_at` (`TIMESTAMPTZ`)
   - `INDEX(owner_user_id, deleted_at, created_at)`, `INDEX(scan_status, created_at)`
4. **`storage_deletion_outbox` (`StorageDeletionOutbox`)** — ensures Tigris objects deleted during account deletion or document removal never silently orphan on transient errors:
   - `id` (UUID PK), `storage_key` (`VARCHAR(500)`), `reason` (`VARCHAR(40)`), `attempt_count` (`INT`), `status` (`VARCHAR(20)` — `'PENDING'` \| `'DELETED'` \| `'FAILED'`), `last_error` (`VARCHAR(200)`), `created_at`, `deleted_at`
5. **Runtime role grants (`agree2met_app`):** explicit `SELECT, INSERT, UPDATE, DELETE` only on the 4 new tables (no DDL, no `TRUNCATE`, no `_prisma_migrations` writes). **Migrations are applied manually by the owner using privileged credentials — never on Render startup.**

---

## 5. Google Cloud OAuth 2.0 / OIDC Setup Requirements (Zero Cost)

1. Create a Google Cloud project (no billing account required for OAuth consent screen).
2. Configure **OAuth consent screen** (External, Testing or Published — note "Testing" limits to 100 test users; Publishing in basic `openid email profile` non-sensitive scopes requires no paid audit!).
3. Request **minimal scopes only:** `openid`, `email`, `profile`.
4. Create **OAuth 2.0 Client ID (Web application)**:
   - Authorized JavaScript origin: `https://<BETA_SERVICE>.onrender.com` (no trailing slash)
   - Authorized redirect URI: `https://<BETA_SERVICE>.onrender.com/api/v1/auth/oauth/google/callback`
   - Local dev redirect URI (separate dev client preferred): `http://localhost:5000/api/v1/auth/oauth/google/callback`
5. Store in Render Secrets only:
   - `GOOGLE_OAUTH_ENABLED=true`
   - `GOOGLE_CLIENT_ID=<placeholder>`
   - `GOOGLE_CLIENT_SECRET=<placeholder>`
   - `GOOGLE_REDIRECT_URI=https://<BETA_SERVICE>.onrender.com/api/v1/auth/oauth/google/callback`

*(Note: verify ID token signatures with Google's public JWKS using Node's built-in `node:crypto` — zero new heavy dependencies required!)*

---

## 6. Brevo HTTPS Email Strategy (No 24/7 BullMQ Worker Needed)

Because Render Free has no free persistent worker service and 24/7 BullMQ polling exceeds Upstash's `500k` commands/mo cap, **replace queue-only dispatch for beta security emails with a durable DB-outbox + bounded inline attempt strategy** (while preserving the existing BullMQ worker path for full Docker/VPS deployments via `EMAIL_DISPATCH_MODE=queue|outbox_inline`):

1. **Write-ahead durability:** Insert `SecurityEmailOutbox` row (`status: 'PENDING'`, unique `delivery_key`) inside the DB transaction **before** calling Brevo.
2. **Bounded inline dispatch:** Immediately attempt **one** Brevo HTTPS request (`BREVO_TIMEOUT_MS=8000`, `redirect: 'error'`, strict `https://api.brevo.com/v3/smtp/email` allowlist, deterministic UUID `headers.idempotencyKey` derived from `outbox.id`).
3. **Honest state transitions (zero silent drops, zero fake success):**
   - `2xx` → mark `status: 'SENT'`, `sent_at: now`, **scrub sensitive link/HTML/text from `payload_json`**!
   - `400 duplicate_parameter` (with `idempotencyKey`) → mark `status: 'DUPLICATE_SUPPRESSED'`, scrub payload.
   - `429` / `5xx` / timeout / network error → mark `status: 'RETRYABLE_FAILED'`, set `next_retry_at` (exponential backoff), keep row for explicit user resend OR authenticated ops drain (`POST /api/v1/ops/email-outbox/drain`, protected by `OPS_TOKEN`, bounded batch max `10` per call!).
   - `400` / `401` / `403` / `3xx` → mark `status: 'PERMANENT_FAILED'`, log sanitized error code only, do **not** retry.
4. **Honest user messaging:** Registration/reset endpoints preserve anti-enumeration parity; authenticated resend / ops status reports honest failures without leaking tokens.
5. **Sensitive-link tracking mitigation:** Format verification and password-reset URLs as plain-text URLs in addition to button links, keep tokens short-lived & single-use, and disable click tracking in Brevo Dashboard if available.
6. **Automated tests:** `EMAIL_DISPATCH_MODE=outbox_inline` uses mocked `fetch` — **zero real emails sent by tests**.

---

## 7. Secure Document-Upload Architecture (Tigris + Fail-Closed Quarantine)

### 7.1 Upload Pipeline (Backend-Streamed Only)
1. Authenticated user uploads via `POST /api/v1/vault/documents` (`multipart/form-data`, streamed with `busboy`).
2. **Enforce server-derived identity & quotas inside DB transaction/lock:**
   - Reject if `!user.isEmailVerified`.
   - Enforce `BETA_MAX_UPLOAD_BYTES` (`10 MiB`) and `BETA_MAX_STORAGE_BYTES_PER_USER` (`25 MiB` total active bytes).
   - Enforce allowed MIME types + existing `file-validator.ts` magic-byte header check, filename sanitization, PDF active-content check, ZIP/OOXML bomb check, and `sharp` EXIF stripping for images.
3. Compute **SHA-256** while streaming to a bounded `/tmp` file (cleaned in `finally`!).
4. Upload to **private Tigris quarantine prefix**:
   `quarantine/<organizationId>/<ownerUserId>/<documentId>` (`STORAGE_REGION=auto`, `STORAGE_FORCE_PATH_STYLE=false`, `STORAGE_SEND_ACL=false`).
5. Insert `VaultDocument` row with **`scanStatus: 'PENDING_SCAN'`**, `quarantineKey`, `storageKey = quarantineKey`, `sha256`.

### 7.2 Hard Fail-Closed Access Rule
- `GET /api/v1/vault/documents/:id/download` and `/preview`:
  - Derive `userId` & `organizationId` **exclusively** from the authenticated session (never trust request body/query/header!).
  - Query `WHERE id = :id AND ownerUserId = :userId AND organizationId = :orgId AND deletedAt IS NULL` → `404` for any cross-user ID (prevents IDOR & existence leak!).
  - **Refuse with `403` (`DOCUMENT_SCAN_PENDING` / `DOCUMENT_INFECTED` / `DOCUMENT_SCAN_ERROR`) unless `scanStatus === 'CLEAN' && scannedAt !== null`!**
  - Only when `CLEAN`: generate a `300 s` presigned Tigris `GET` URL on the `clean/...` key with `ResponseContentDisposition` and `ResponseContentType`. **Never** expose `storageKey` or `quarantineKey` in API responses!

### 7.3 Zero-Cost External Scanning Worker (Local / On-Demand ClamAV)
- **Why not inside Render Free?** `clamd` requires `~1–1.5 GB` RAM vs Render Free's `512 MB`.
- **Zero-cost real scanning workflow (reuses existing `ClamAvScanner` + Docker `agree2met-clamav:3310`):**
  1. Run a small CLI worker script (`server/ops/vault-scan-worker.mjs`) **locally** (against your Docker ClamAV) or via a **manual/scheduled free GitHub Actions workflow** (with ClamAV service container, scoped Tigris `ReadWrite` key, and restricted scanner API token!).
  2. Lists pending rows via `GET /api/v1/ops/vault/pending-scans` (protected by `SCANNER_WORKER_TOKEN`, distinct from `OPS_TOKEN` and user sessions!).
  3. Downloads object from `quarantine/...`, verifies **SHA-256 matches DB**, streams through **ClamAV `INSTREAM`**.
  4. If **`CLEAN`**: uploads verified bytes to `clean/<orgId>/<userId>/<docId>`, deletes `quarantine/...`, posts signed result `POST /api/v1/ops/vault/:id/scan-result` (`CLEAN`, SHA-256 verified).
  5. If **`INFECTED`**: **deletes** object from `quarantine/...` immediately, marks `INFECTED` (permanent block).
  6. If **`ERROR`**: leaves quarantined, marks `SCAN_ERROR` (blocked from download).
- **Zero unscanned files can ever be downloaded or previewed.**

---

## 8. Frontend Zero-Mock-Data & Empty-State Design

- Built with `VITE_APP_MODE=real`, `VITE_PUBLIC_DEMO_BUILD=false`, `VITE_API_URL=""` (same-origin `/api/v1/*`).
- Assert at build time that demo/mock modules are **completely excluded** from the beta bundle (reuse existing `verify-client-prod-bundle.mjs`).
- **Pages exposed in Public Beta v1.0:**
  - Public: Landing (clear Public Beta label + link to separate synthetic demo), Login, Register (with Email/Password + "Continue with Google"), Verify Email, Forgot/Reset Password.
  - Authenticated (`/app`):
    - **Overview:** real server counters (`Documents: 0`, `Pending scan: 0`, `Clean: 0`, `Storage used: 0 B / 25 MB`), honest empty state with "Upload your first document" CTA.
    - **Document Vault:** upload dialog, honest status badges (`Pending Security Scan`, `Clean`, `Infected — Blocked`, `Scan Error`), SHA-256 display, delete, preview/download enabled **only** for `CLEAN`.
    - **Profile & Security:** display name/theme edit, linked auth methods (Local password / Google), link/unlink controls, active sessions list + revoke, logout, delete account.
- **Unavailable / loading states:** When Render Free is waking up or backend returns `5xx`, display an explicit loading/unavailable banner with Retry — **never** substitute mock data, cached fake stats, or demo records.
- **Same-origin Tigris CORS:** Once the Render beta hostname exists (`https://<BETA_SERVICE>.onrender.com`), configure that **exact** origin (`GET`/`HEAD` only, no `*`) in Tigris Dashboard — do **not** add `https://agree-2-met.netlify.app`.

---

## 9. Same-Origin Render Free Deployment & Resource Assessment

| Aspect | Detail |
| :--- | :--- |
| **Architecture** | Single Render Free Web Service (`Singapore`, `Node 24`, `512 MB` RAM, `0.1` CPU) serving built real-mode SPA (`express.static` + SPA fallback excluding `/api/*`, `/health/*`) **and** Express `/api/v1/*` API |
| **Cookies & CSRF** | **100% same-origin** → `SameSite=Strict; Secure; HttpOnly` cookies + `X-CSRF-Token` + `X-Requested-With: XMLHttpRequest` work natively with zero cross-site proxy! (Only the short-lived `oauth_tx` cookie uses `SameSite=Lax` for the Google redirect.) |
| **Memory Budget** | Node 24 + Express + Prisma (`connection_limit=3`) + `sharp` (1 concurrent) + Argon2id (serialized queue `1–2` concurrent) ≈ **`190–300 MB` steady** (fits inside `512 MB` because Chromium, ClamAV, AI SDK, and BullMQ workers are **excluded**) |
| **Cold Starts** | `15 min` idle spin-down → `30–60 s` wake-up (no Netlify `26 s` proxy timeout because traffic hits Render directly!) |
| **Health Check** | **`/health/live`** (zero DB/Redis/Tigris/Brevo calls) |
| **Redis Usage** | Optional on beta! Auth/sessions/outbox/vault all live in Supabase PostgreSQL; Upstash Redis (`agree2met_staging`) is only needed for distributed lockout if enabled (`< 5,000` cmds/mo with zero idle workers!). |
| **Keep Diagnostics Separate** | Keep `https://agree2met.onrender.com` diagnostic service intact until the owner explicitly approves replacing or creating a separate beta service. |

---

## 10. Multi-User Security & Integration Test Plan (Zero Real Emails / Zero Staging Writes)

Run against isolated local Docker (`agree2met_test`, Redis `/1`, MinIO `agree2met-test`, Mailpit, ClamAV):
1. **Two-Account Isolation Suite (User A vs User B):**
   - Register & verify User A and User B independently (empty workspaces: `0` docs, `0 B` used).
   - User A uploads PDF; confirm User B gets **`404`** on User A's document metadata, download, preview, and delete endpoints (even when forging `X-Organization-ID` or `ownerUserId`).
   - Confirm `storageKey` / `quarantineKey` never appear in any JSON response.
   - Verify User B cannot list/revoke User A's `UserSession` rows or mutate User A's profile.
2. **Authentication & OAuth Suite (mocked Google JWKS + token endpoint):**
   - Email/password register → duplicate generic response → verify email → login → refresh rotation → logout → revoked session rejected (`401`).
   - Resend verification cooldown & rate-limit enforcement.
   - Forgot password → reset → **all** prior sessions immediately revoked.
   - Google OAuth new account, existing linked account, **unlinked matching-email rejection (`link_required`)**, invalid `state` / `nonce` / `aud` / `email_verified: false` rejection, PKCE verification.
   - Explicit account linking with reauthentication; prevent linking same Google `sub` to two users; prevent unlinking last login method.
3. **Quarantine & Fail-Closed Upload Suite:**
   - Upload valid PDF → `scanStatus: 'PENDING_SCAN'` → download/preview returns **`403`**!
   - Run mocked scanner worker (`CLEAN`) → download succeeds via short-lived presigned URL, SHA-256 matches!
   - Run EICAR test file through local ClamAV → `INFECTED`, object deleted from quarantine, download returns **`403`**!
   - Enforce `10 MiB` file limit, `25 MiB` per-user quota, magic-byte mismatch rejection, EXIF strip, account deletion object cleanup.
4. **Brevo Outbox Suite (mocked `fetch`):**
   - `2xx` → `SENT` & payload scrubbed; `429`/`5xx`/timeout → `RETRYABLE_FAILED`; `400 duplicate_parameter` → `DUPLICATE_SUPPRESSED`; `401`/`403` → `PERMANENT_FAILED`.
5. **Beta Enrollment Cap & Zero-Mock Bundle Audit:**
   - Verify `BETA_MAX_USERS` rejects excess signups with generic anti-enumeration response.
   - Verify `verify-client-prod-bundle.mjs` confirms **zero** mock/demo strings in the built beta frontend bundle.

---

## 11. Staged Implementation & Deployment Sequence

1. **Owner review & approval of this plan** *(current gate — stop here!)*.
2. **Phase A — Schema & Auth Backend** (local branch): add Prisma migration (`user_auth_identities`, `security_email_outbox`, `vault_documents`, `storage_deletion_outbox`), grant least-privilege SQL for `agree2met_app`, implement `BETA_PROFILE` + `BETA_ENROLLMENT_*` + Google OAuth 2.0/OIDC + explicit account linking + `SecurityEmailOutbox` Brevo inline dispatch.
3. **Phase B — Personal Vault & Local Scanner Worker**: implement `POST/GET/DELETE /api/v1/vault/documents` (Tigris quarantine, fail-closed `CLEAN` gate) + `server/ops/vault-scan-worker.mjs` (local Docker ClamAV / optional manual GH Actions workflow).
4. **Phase C — Zero-Mock Real Frontend + Same-Origin Static Serving**: build real-mode beta frontend (`VITE_APP_MODE=real`, `VITE_API_URL=""`), empty states, OAuth & linking UI, vault UI, Express static serving (`BETA_PROFILE=true`), verify zero mock bundle.
5. **Phase D — Full Local Docker Security & Two-Account Regression**: run all suites in Section 10 + `typecheck` + `build` + `lint:security` + `security:scan`.
6. **Phase E — Manual Owner Actions (Only After Local Sign-off):**
   - Create Google OAuth Web Client ID & secret.
   - Apply the 4 additive migrations + `agree2met_app` grants manually on Supabase staging.
   - Configure exact non-demo Render origin on Tigris CORS (`GET`/`HEAD` only).
   - Deploy same-origin Render Free beta service (keeping Netlify demo untouched).
   - Run live two-account smoke verification (real email verification, Google login, upload → scan → download, cross-user `404` check, account deletion cleanup).

---

## 12. Decisions Needed From Owner Before Starting Implementation

1. Confirm creating the **4 additive Prisma tables** (`user_auth_identities`, `security_email_outbox`, `vault_documents`, `storage_deletion_outbox`) — no existing tables altered destructively.
2. Confirm **beta caps:** e.g., `BETA_MAX_USERS=50`, `BETA_MAX_UPLOAD_BYTES=10 MiB`, `BETA_MAX_STORAGE_BYTES_PER_USER=25 MiB` (stays comfortably inside Tigris `5 GB` free tier).
3. Confirm **scanner workflow preference** for quarantined uploads: manual/scheduled **local Docker ClamAV** CLI vs **scheduled GitHub Actions** ClamAV runner (both ₹0; neither weakens fail-closed gating).
4. Confirm **Render service strategy:** create a **new** Render Free beta service (preserving `https://agree2met.onrender.com` diagnostics temporarily) vs reusing the existing service name once approved.
