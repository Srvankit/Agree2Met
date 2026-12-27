# Agree2Met — Zero-Cost Managed Cloud Deployment Guide

**Branch:** `feat/free-managed-cloud-deployment` (branched from `origin/main` `b0c0f1756358a8b2d26ef0b644f4c4bd1f5b65f0`)  
**Monthly Budget Target:** **$0.00** (free tiers only — **no** paid billing or automatic upgrades enabled)

> [!CAUTION]
> **Critical Honesty Notice:** A strictly **$0/month** managed cloud stack can safely host the **Public Demonstration** of Agree2Met (synthetic in-browser data only). It **cannot** safely host a real-document production deployment with mandatory security services enabled (ClamAV fail-closed scanning, always-on background workers, hardened Chromium PDF sandboxing, outbound SMTP, non-sleeping database, and BullMQ Redis command volume). All existing production Dockerfiles, `docker-compose.prod.yml`, `ops/`, CI workflows, security controls, and real-mode build guards remain **100% intact**.

---

## 1. Two Strictly Isolated Targets

| Target | Build Command | Output Dir | Allowed Data | Security Guarantees |
|---|---|---|---|---|
| **Public Demonstration (Netlify Free)** | `npm --prefix client run build:demo` | `client/dist-demo/client` | **Synthetic example data only** (browser `localStorage` key `agree2met-public-demo-v4`) | Strict CSP (`script-src 'self'`, zero `'unsafe-inline'`), `X-Robots-Tag: noindex, nofollow`, zero backend connections, persistent Public Demonstration banner, simulated-signing disclaimer. |
| **Real-Mode Production (Existing Path)** | `NODE_ENV=production VITE_APP_MODE=real npm --prefix client run build` | `client/dist` | Real user data (**requires paid/VPS infra**) | `vite-security.ts` rejects `VITE_APP_MODE=demo` and `VITE_PUBLIC_DEMO_BUILD=true`; `ops/verify-client-prod-bundle.mjs` rejects all demo keys, mock fixtures, and demo banners. |

---

## 2. Platform 1: Netlify Free — Public Demonstration Frontend

Repository config: [`netlify.toml`](../../netlify.toml) + [`client/vite.demo.config.ts`](../../client/vite.demo.config.ts) + [`client/scripts/prepare-demo-static.mjs`](../../client/scripts/prepare-demo-static.mjs).

### Dashboard Configuration (Exact Settings)
1. **Connect Repository:** `Srvankit/Agree2Met` (deploy branch when ready — **do not** push or deploy yet until reviewed).
2. **Build Command:** `npm ci --prefix client && npm --prefix client run build:demo`
3. **Publish Directory:** `client/dist-demo/client`
4. **Environment Variables (Build):**
   - `NODE_VERSION` = `24`
   - `VITE_PUBLIC_DEMO_BUILD` = `true`
   - `VITE_APP_MODE` = `demo`
   - **Do NOT set** `VITE_API_BASE_URL`, `VITE_API_URL`, database URLs, or any secret on this demo site.
5. **Security Headers (Applied via `netlify.toml`):**
   - `X-Robots-Tag: noindex, nofollow`
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
   - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self' blob:; object-src 'self' blob:; worker-src 'self' blob:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`
   - Immutable caching on `/assets/*` and `/_demo-script/*`.

### How Strict CSP Works Without `'unsafe-inline'`
`client/scripts/prepare-demo-static.mjs` runs automatically after `vite build --config vite.demo.config.ts`, extracts every executable inline `<script>` tag from the prerendered TanStack Start SPA shell into `/_demo-script/<sha256>.js`, injects `<meta name="robots" content="noindex, nofollow">`, and fails the build if any real cloud endpoint literal leaks into the bundle.

### Honest Public Demonstration Limitations
- **Data stays local:** All edits, agreements, and simulated signatures are stored only in the visitor's browser (`localStorage`). Clearing browser storage resets the demo.
- **PDF generation is simulated:** `documentsService.requestPdf()` creates a mock metadata row (`mock-doc-*`, placeholder `sha256`) — no real Chromium PDF file is generated.
- **AI Assistant is unavailable:** `client/src/services/aiService.ts` has no offline mock adapter and only calls a real backend API.
- **No real auth, emails, uploads, or virus scanning:** Presets simulate roles (`Owner`/`Admin`/`Member`/`Viewer`) locally. Users must **never** enter real passwords, upload real documents, or treat simulated signatures as legally binding.

### Free-Tier Quotas (Netlify Free)
- Subject to Netlify Free monthly bandwidth and build-minute limits (no credit card / disable overage auto-upgrades in dashboard).

---

## 3. Platform 2: Supabase Free — PostgreSQL (Isolated Staging Only)

> **Do NOT** upload development or production data. **Do NOT** enable Supabase Auth (Agree2Met uses its own Argon2id + HttpOnly cookie + `UserSession` auth).

### Prisma Compatibility Findings (No Schema Breakage)
- Existing extensions in `server/prisma/schema.prisma` (`pg_trgm`, `btree_gin`) are **both supported** by Supabase.
- All **15** existing migrations apply cleanly via `prisma migrate deploy`.
- `server/src/config/db.ts` only injects `connection_limit=25` if absent in `DATABASE_URL`, so passing `?connection_limit=5` overrides it cleanly without code changes.
- **No `directUrl` added yet:** Adding `directUrl = env("DIRECT_URL")` to `schema.prisma` would break existing CI workflows and `docker-compose.prod.yml` (which do not set `DIRECT_URL`). Use Supabase's **IPv4-compatible Session Pooler (`:5432`)** for one-off migrations instead.

### Exact Setup Steps (Isolated Staging DB)
1. Create a new Supabase project (`agree2met-staging`, Free tier, no card).
2. In **Project Settings → Database → Connection string**:
   - **Migration URL (Session Pooler, port `5432`, IPv4-compatible):**
     ```text
     postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require
     ```
     Run once from your workstation (never commit credentials):
     ```powershell
     $env:DATABASE_URL = "postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require"
     npm --prefix server run prisma:deploy
     ```
   - **Runtime URL (Transaction Pooler, port `6543`, disable prepared statements):**
     ```text
     postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5&pool_timeout=15&sslmode=require
     ```
3. Keep `pg_trgm` and `btree_gin` enabled; verify with `npx prisma migrate status`.

### Free-Tier Limitations & Blockers
- **500 MB** max database size, shared nano compute (~500 MB RAM).
- **Auto-pauses after 7 consecutive days of inactivity** (requires manual restore in dashboard).
- **No automated daily backups** or point-in-time recovery.
- Direct `:5432` host (`db.<ref>.supabase.co`) is **IPv6-only** without the paid IPv4 add-on; always use the Session Pooler (`pooler.supabase.com:5432`) from IPv4 networks.

---

## 4. Platform 3: Render Free — Restricted Staging API Notes

Use [`docker/Dockerfile.api`](../../docker/Dockerfile.api) (existing production image, non-root `node`, zero `npm`/`npx`).

- **Port:** Render provides `PORT` automatically (read by `server/src/config/env.ts`).
- **Health Endpoints:** Liveness `/health/live`, Readiness `/health/ready` (`OPS_TOKEN` required for service detail JSON).
- **Startup Command:** `node dist/server.js` (runs `assertScannerConfigurationSafe()` + `runProductionPreflight()` before listening).

### Why Render Free Cannot Pass Full Production Preflight (Intentional Fail-Closed Behavior)
Do **NOT** weaken or bypass `preflight.ts`, `SCANNER_ALLOW_SKIPPED_IN_PROD`, or `PDF_ALLOW_NO_SANDBOX`:

| Blocker on Render Free | Existing Guard | Impact |
|---|---|---|
| **ClamAV unavailable** (`512 MB` RAM OOMs; no free Private Services) | `SCANNER_MODE=clamav` enforced in `NODE_ENV=production` | Startup aborts cleanly rather than accepting unscanned uploads. |
| **No free Background Workers** | `email-worker`, `pdf-worker`, `cron-scheduler`, `integrity` | Queued PDFs, emails, reminders, and integrity checks never process. |
| **Chromium PDF Sandbox unverified** | `PDF_ALLOW_NO_SANDBOX=false`, custom `seccomp` JSON not supported on Render | PDF rendering must never run with `--no-sandbox` in production. |
| **Outbound SMTP blocked** (`25`, `465`, `587` blocked on Free Web tier) | `preflight.ts` runs `transporter.verify()` over SMTP | Startup hangs/fails on `email_configured`. |
| **Spin-down after 15 min idle** | ~1 min cold start + preflight re-execution | Unsuitable for live webhooks or interactive sessions. |

---

## 5. Authentication, Cookies & Same-Origin Proxy Audit (Netlify ↔ Render)

- `server/src/utils/cookie.util.ts` enforces **`HttpOnly; Secure; SameSite=Strict; Domain=<COOKIE_DOMAIN>`** on `access_token` / `refresh_token` and `Secure; SameSite=Strict` on `csrf_token`.
- `server/src/ops/preflight.ts` **refuses to boot** in `NODE_ENV=production` unless `COOKIE_DOMAIN` is non-empty and matches `CLIENT_URL`'s hostname.
- **Default `*.netlify.app` + `*.onrender.com` are different public suffixes:** browsers block `Domain` cookies and drop `SameSite=Strict` cookies on cross-site requests.
- **Same-origin proxy caveats (`netlify.toml` `[[redirects]]` `/api/*` → Render):**
  - While proxying `/api/*` under one origin avoids cross-site cookies, Agree2Met allows **up to 50 MiB** multipart attachment uploads (`POST /api/v1/agreements/:id/attachments`) — which exceed typical serverless proxy payload/timeout caps — and requires careful `Set-Cookie`, `X-CSRF-Token`, `X-Forwarded-Proto`, and `TRUST_PROXY` hop verification.
  - **Therefore, real-mode authentication stays staging-only until a custom parent domain (`app.<domain>` + `api.<domain>`, `COOKIE_DOMAIN=.<domain>`) is configured.** Never weaken `sameSite: 'strict'` or CSRF double-submit verification.

---

## 6. Redis (Upstash Free), Storage (Cloudflare R2 Free) & Email (Brevo Free)

### Upstash Free (Redis)
- **URL format:** `rediss://default:<PASSWORD>@<ENDPOINT>.upstash.io:6379` (`ioredis` auto-enables TLS for `rediss://` and already sets `maxRetriesPerRequest: null` for BullMQ).
- **Prefix:** `REDIS_KEY_PREFIX=agree2met_staging`
- **Free quota:** **500,000 commands/month**, `256 MB` max data size.
- **Blocker for always-on BullMQ:** Idle polling from 4 workers (`pdf`, `email`, `cron-scheduler`, `integrity`) and 2 every-minute cron schedules exhausts 500k commands in **under a week**. Use Upstash Free strictly for brief, manual staging tests — never continuous worker loops.
- **Policy:** Keep `noeviction` semantics so job metadata is never evicted.

### Cloudflare R2 (Free Allowance Only — No Paid Overages)
- **Free allowance:** `10 GB` storage/month, `1M` Class A ops/month, `10M` Class B ops/month. Set usage alerts and do not enable auto-billing beyond free tier if remaining strictly `$0`.
- **Existing code compatibility:** `server/src/services/storage.service.ts` already omits S3 canned ACLs when `STORAGE_REGION=auto` / `STORAGE_SEND_ACL=false`, ignores `501 NotImplemented` on `GetBucketAcl` & `GetPublicAccessBlock`, and enforces exact non-wildcard CORS.
- **Important Correction:** **Cloudflare R2 does NOT support S3 Object Versioning.** Use **R2 Lifecycle Rules** (abort incomplete multipart uploads after `7` days; expire temporary objects as needed), Bucket Locks where appropriate, and a **separate private backup bucket** (`agree2met-backups`) for encrypted Restic backups.
- **Exact CORS policy (replace with your staging/prod app origin only — never `*`):**
  ```json
  [
    {
      "AllowedOrigins": ["https://app.<domain>"],
      "AllowedMethods": ["GET", "PUT", "HEAD"],
      "AllowedHeaders": ["Content-Type", "Content-Length", "Authorization"],
      "ExposeHeaders": ["ETag"],
      "MaxAgeSeconds": 300
    }
  ]
  ```
- **Required env vars (staging/prod only — never on demo Netlify site):**
  `STORAGE_ENDPOINT`, `STORAGE_PORT=443`, `STORAGE_USE_SSL=true`, `STORAGE_REGION=auto`, `STORAGE_FORCE_PATH_STYLE=true`, `STORAGE_SEND_ACL=false`, `STORAGE_BUCKET`, `STORAGE_PUBLIC_ENDPOINT`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`.

### Brevo Free (Transactional Email)
- **Free quota:** **300 emails/day** (includes Brevo footer branding; requires verified sender address/domain + SPF/DKIM/DMARC records).
- **SMTP Relay settings (paid Render / VPS only — blocked on Render Free):**
  - `SMTP_HOST=smtp-relay.brevo.com`
  - `SMTP_PORT=587`
  - `SMTP_SECURE=false` *(STARTTLS)*
  - `SMTP_USER=<brevo-smtp-login>`
  - `SMTP_PASS=<brevo-smtp-key>` *(never your account password)*
  - `SMTP_FROM="Agree2Met <no-reply@<domain>>"`
- **Port-443 Alternative (if ever needed without SMTP):** Brevo HTTP API v3 (`POST https://api.brevo.com/v3/smtp/email` with `api-key` header). Not currently implemented in `server/src/services/email.service.ts` (keep Nodemailer SMTP unchanged for production compatibility).

---

## 7. Future Full Production Upgrade Path (Real User Documents)

When ready to launch with real agreements and user documents, you have **two clean paths** — zero redesign required:

1. **Lowest-Cost Recommended Path (~$12–$24/mo):** Single Ubuntu 24.04 LTS VPS (`4 vCPU / 8 GB RAM / 60 GB SSD`) running the **already-verified** [`docker-compose.prod.yml`](../../docker-compose.prod.yml) + Caddy TLS + ClamAV + hardened `pdf-worker` (`seccomp`) + PostgreSQL + Redis + Restic backups → Cloudflare R2 + Brevo SMTP (`587`) + custom domain (`app.<domain>`, `api.<domain>`). See [`docs/DEPLOYMENT.md`](../DEPLOYMENT.md).
2. **Managed Cloud Upgrade Path (~$90–$110+/mo):** Custom domain (`app.<domain>` → Netlify, `api.<domain>` → Render Starter+), Render Standard Worker (`1–2 GB`, **after verifying Chromium sandbox without `--no-sandbox`**), Render ClamAV Private Service (`2 GB`), Supabase Pro (daily backups, no pause), Upstash Fixed Plan (`noeviction`), Cloudflare R2 (`agree2met-prod` + `agree2met-backups`), Brevo verified domain, plus a dedicated backup runner (`pg_dump` + `restic`).

**Legal Blocker (Applies to ALL Public Launches):** Replace `Legal · Draft placeholder` copy on `/terms` and `/privacy` (`client/src/pages/Landing.tsx`) after qualified counsel review per [`docs/PRELAUNCH_LEGAL.md`](../PRELAUNCH_LEGAL.md).
