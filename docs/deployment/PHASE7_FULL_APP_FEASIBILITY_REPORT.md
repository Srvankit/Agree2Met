# Agree2Met — Phase 7: Consolidated Cloud Integration & Full Application Feasibility

**Branch:** `deploy/render-staging`  
**Budget Constraint:** Strictly ₹0  
**Verdict:** All four external data/email/storage providers are provisioned and individually verified, **but running the full real Agree2Met application securely within strictly ₹0 cloud hosting is NOT currently feasible without weakening mandatory security controls.** Keep the Netlify synthetic demo public and the Render diagnostic service isolated while planning either a modest single-VPS host or paid compute upgrade.

---

## 1. Consolidated Infrastructure Status

| Layer | Provider | Status | Notes |
| :--- | :--- | :--- | :--- |
| Public demo frontend | Netlify Free (`https://agree-2-met.netlify.app/`) | Live | Synthetic data only; zero real backend/storage access |
| Infrastructure diagnostics | Render Free (`https://agree2met.onrender.com`) | Live | `mode: "infrastructure-diagnostics-only"` — **not** the real API |
| PostgreSQL | Supabase Free (Singapore) | Verified | 15/15 migrations, 37 tables, restricted `agree2met_app` role |
| Redis / Queue | Upstash Free (Singapore) | Verified | Native TLS `rediss://`, BullMQ smoke test passed (`166` cmds, `0` leftovers) |
| Transactional Email | Brevo Free (HTTPS API) | Verified | Sender verified manually; backend transport + 55/55 regression suites passed |
| Object Storage | Tigris Free (`agree2met-staging`) | Verified | `privacyProvedByApi=true`, anonymous `GET` `403`, presigned/expiry/SHA-256/cleanup passed, CORS `configuration_absent` (`404`) |

---

## 2. Diagnostic Service Changes (`server/ops/render-staging-diag.mjs`)

- Added optional, **read-only** Tigris verification inside `GET /diag` only (zero calls on `/health/live`, zero polling, zero `Put`/`Get`/`List`/`Delete` object calls).
- Enforces `STORAGE_ENDPOINT === 'https://t3.storage.dev'`, `STORAGE_REGION === 'auto'`, `forcePathStyle: false`, TLS cert verification (`NODE_TLS_REJECT_UNAUTHORIZED !== '0'`), and bounded timeouts.
- Distinguishes `supported_ok`, `configuration_absent` (`404 NoSuchCORSConfiguration` → `frontendCorsReady: false`), `restricted_permission_denied` (`403`), `not_implemented` (`501` — never proof of privacy), and `unexpected_error`.
- Reports `applicationReady: false` unconditionally on the diagnostic service.
- **Brevo:** Remains `config_only` (`connectivityVerified: false`). **Do NOT store `BREVO_API_KEY` in the diagnostic service merely to report that a key exists** — keep it unset there.

### Diagnostic Service Render Env Vars (Placeholders Only)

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

# Optional read-only Tigris diagnostic key (prefer separate readonly key over ReadWrite runtime key):
STORAGE_ENDPOINT=https://t3.storage.dev
STORAGE_REGION=auto
STORAGE_FORCE_PATH_STYLE=false
STORAGE_BUCKET=agree2met-staging
STORAGE_ACCESS_KEY=<DIAG_READONLY_ACCESS_KEY>
STORAGE_SECRET_KEY=<DIAG_READONLY_SECRET_KEY>

# Leave BREVO_API_KEY UNSET on the diagnostic service.
```

---

## 3. Full Real Application Feasibility Matrix (Strictly ₹0)

| # | Blocker | Root Requirement in Agree2Met | Free-Tier Reality | Verdict |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Render Free compute** | Express API + Prisma + `sharp` + Argon2id (`~250–350 MB` idle/burst) | `512 MB` RAM, `0.1` CPU, 15-min idle spin-down (`30–60 s` cold start) | **Marginal / Unreliable** |
| 2 | **BullMQ workers** | 4 worker roles (`pdf`, `email`, `cron-scheduler`, `integrity`) | Render Free has **no** free persistent worker service | **Hard Blocker (₹0)** |
| 3 | **Upstash command cap** | 24/7 idle BullMQ polling + `95,940` cron ticks/mo ≈ `>1.5M–3M+` cmds/mo | Upstash Free cap = `500,000` cmds/mo | **Hard Blocker (₹0)** |
| 4 | **ClamAV malware scanner** | Fail-closed `SCANNER_MODE=clamav` (`SCANNER_ALLOW_SKIPPED_IN_PROD=false`) | `clamd` signature DB alone needs `~1–1.5 GB` RAM | **Hard Blocker (₹0)** |
| 5 | **Chromium PDF sandbox** | `chromium-headless-shell`, `PDF_ALLOW_NO_SANDBOX_IN_PROD=false` | Exceeds `512 MB` RAM combined; sandbox namespaces may be restricted | **Hard Blocker (₹0)** |
| 6 | **`SameSite=Strict` cookies** | `cookie.util.ts` enforces `sameSite: 'strict'` + `COOKIE_DOMAIN` matching `CLIENT_URL` (`preflight.ts` #3) | `*.netlify.app` and `*.onrender.com` are different eTLD+1 sites; cookies cannot be shared cross-site | **Hard Blocker without proxy** |
| 7 | **Same-origin reverse proxy** | Proxy `/api/*` under one origin to keep `SameSite=Strict` | Netlify `_redirects` passes `Set-Cookie` unchanged **but** has `~26 s` proxy timeout (fails on `30–60 s` Render Free cold starts) and small request-body proxy caps | **Partial / Fragile on Free** |
| 8 | **Real frontend & CORS** | Exact non-wildcard `https://` origin in Tigris `GetBucketCors` (`GET`/`HEAD` only) | Currently `404 NoSuchCORSConfiguration` until a real staging frontend origin exists | **Pending origin** |
| 9 | **Backup & recovery** | Automated encrypted `pg_dump` + object backup drills (`Phase 12C`) | Supabase Free has no PITR / automated daily downloadable backups; Tigris has no S3 Object Versioning enabled | **Limitation (manual backups only)** |
| 10 | **Rate limits & exhaustion** | `express-rate-limit` uses `MemoryStore`; `lockout`/`ai` fall back to memory; `lockout`/`ai` omit `REDIS_KEY_PREFIX` | Render Free sleep wipes all in-memory counters; bursts can exhaust Upstash `500k` cmds or Tigris `10k` Class A ops | **Limitation** |

---

## 4. Genuinely Viable Free-Tier vs Paid Path Assessment

### Can ANY strictly ₹0 architecture run the FULL real Agree2Met app securely?
- **Only with Always-Free full-VM compute** (e.g., **Oracle Cloud Always Free Ampere A1**, up to `4 OCPUs / 24 GB RAM` — subject to regional capacity and credit-card verification) running the existing hardened **Phase 12 Docker Compose stack** (`api`, `worker`, `clamav`, `postgres`/`redis` or Supabase/Upstash/Tigris/Brevo, and Caddy for same-origin TLS + `SameSite=Strict` cookies!).
- **PaaS Free Tiers alone (Netlify Free + Render Free + Upstash Free)** **cannot** run ClamAV, hardened Chromium PDF workers, or continuous BullMQ workers securely without breaking mandatory preflight gates.

### Minimum Paid Architecture (When Budget Moves Above ₹0)
- **Single modest VPS (`~₹400–₹800/mo` / `$5–$10/mo`, `2 vCPU / 4 GB RAM` + swap):** Runs `docker/Dockerfile.api`, `docker/Dockerfile.worker` (with hardened Chromium sandbox), `clamav`, self-hosted Redis (eliminates Upstash `500k` command cap!), and Caddy reverse proxy (single origin → `SameSite=Strict` cookies work natively!). Keep Supabase PostgreSQL, Tigris Object Storage (`5 GB` free, `$0` egress), and Brevo HTTPS email (`300/day` free) at `$0`.
- **Optional domain (`~₹800–₹1,200/yr`):** Enables single-domain production cookies, Brevo DKIM/SPF deliverability, and clean public trust.

---

## 5. Eventual Production API Env Config (Brevo + Tigris, Placeholders Only)

*(For the future real Agree2Met API — **not** the Render diagnostic service.)*

```text
NODE_ENV=production
TRUST_PROXY=1
CLIENT_URL=https://<SAME_ORIGIN_APP_DOMAIN>
COOKIE_DOMAIN=<.shared-domain-or-exact-host>
DATABASE_URL=postgresql://agree2met_app:<PASSWORD>@<POOLER_HOST>:5432/postgres?sslmode=require&connection_limit=5&pool_timeout=15
REDIS_URL=rediss://default:<UPSTASH_OR_SELFHOSTED_REDIS_TOKEN>@<HOST>:6379
REDIS_KEY_PREFIX=agree2met_staging

EMAIL_PROVIDER=brevo
BREVO_API_KEY=<RESTRICTED_BREVO_TRANSACTIONAL_KEY>
BREVO_API_URL=https://api.brevo.com/v3/smtp/email
BREVO_TIMEOUT_MS=10000
SMTP_FROM=Agree2Met <sender@example.com>

STORAGE_ENDPOINT=https://t3.storage.dev
STORAGE_PORT=443
STORAGE_USE_SSL=true
STORAGE_REGION=auto
STORAGE_FORCE_PATH_STYLE=false
STORAGE_SEND_ACL=false
STORAGE_BUCKET=agree2met-staging
STORAGE_ACCESS_KEY=<TIGRIS_RUNTIME_READWRITE_ACCESS_KEY>
STORAGE_SECRET_KEY=<TIGRIS_RUNTIME_READWRITE_SECRET_KEY>

SCANNER_MODE=clamav
SCANNER_ALLOW_SKIPPED_IN_PROD=false
CLAMAV_HOST=<REACHABLE_CLAMAV_HOST>
CLAMAV_PORT=3310
PDF_ALLOW_NO_SANDBOX=false
PDF_ALLOW_NO_SANDBOX_IN_PROD=false
AI_PROVIDER=off
REGISTRATION_MODE=invite-only
JWT_ACCESS_SECRET=<64+-char-random-secret-A>
JWT_REFRESH_SECRET=<64+-char-random-secret-B>
OPS_TOKEN=<64-hex-random-ops-token>
```

---

## 6. Recommended Next Steps

1. **Review & approve** committing the Phase 6/7 diagnostic updates and reports on `deploy/render-staging`.
2. **Optional immediate hardening (₹0):** Create the separate `agree2met-staging-diag-readonly` Tigris key (policy in Phase 6 report Section 4), configure it on the Render diagnostic service, and verify `GET /diag` returns `privacyProvedByApi: true` + `cors.status: "configuration_absent"` + `frontendCorsReady: false`. Keep `BREVO_API_KEY` **unset** on the diagnostic service.
3. **Choose the real-app hosting path:**
   - **Option A (strict ₹0):** Attempt **Oracle Cloud Always Free Ampere A1** VM (`4 GB–24 GB` RAM) running the verified Phase 12 Docker Compose stack + Caddy + Tigris + Brevo + Supabase.
   - **Option B (lowest-effort paid, ~`$5–$10/mo`):** Single `4 GB` RAM VPS running Docker Compose + Caddy + self-hosted Redis + ClamAV + hardened PDF worker, paired with free Supabase, Tigris, and Brevo.
4. Once real hosting + domain/proxy exist, add the exact non-demo origin to Tigris CORS (`GET`/`HEAD` only), run `preflight:prod`, and execute end-to-end staging acceptance.
