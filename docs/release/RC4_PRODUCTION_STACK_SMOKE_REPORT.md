# Agree2Met — RC-4 Production Stack Smoke Report

**Repository:** `Srvankit/Agree2Met`  
**Branch / PR:** `release/rc4-acceptance` → PR [#57](https://github.com/Srvankit/Agree2Met/pull/57)  
**Latest Verified Code SHA:** `2da1cdb826b765ec46de5f0c264bc865a78e0a36`  
**Final Smoke Verdict:** **SUBSTANTIALLY VERIFIED — FINAL FULL E2E PASS PENDING DOCKER HUB `429` WINDOW RESET**

---

## 1. Real Production Image & Harness Bugs Caught and Fixed

Running the full production Compose + Caddy TLS + ClamAV + Hardened PDF Worker smoke suite caught **5 real defects** that static checks alone could not see:

| # | Commit | Workflow Run | Real Failure Caught | Root Cause | Minimal Fix Applied | Verified Result |
| :---: | :---: | --- | --- | --- | --- | :---: |
| 1 | `6239124` | `51844401327` | `Cannot find module '@pinojs/redact'` in `dist/ops/preflight.js` | `docker/Dockerfile.api` handwritten `node_modules` `keep` allowlist omitted `@pinojs` (`pino@9.14.0`) and `get-caller-file` (`pino-http@10.5.0`) | Added `@pinojs` and `get-caller-file` to `keep` set in `docker/Dockerfile.api` | **`preflight.js` 13/13 PASS** (`51845872774`) |
| 2 | `561a9b2` | `51845872774` | `No native build was found` for `argon2` (`abi=137`, `linux-x64`) | Both `Dockerfile.api` and `Dockerfile.worker` deleted all of `node_modules/argon2/prebuilds`, where `argon2@0.45.2` stores its glibc `.node` binaries | Preserved `prebuilds/linux-x64` & `linux-arm64` glibc binaries while still stripping non-Linux platforms, `.musl.node`, and C sources | **`create-initial-owner` PASS** (`51846646833`) |
| 3 | `534bfc7` → `03a63d8` | `51846646833`, `51893626019` | `verify-pdf-queue.mjs`: `ECONNREFUSED 127.0.0.1:6379`, Prisma `openssl-1.1.x` fallback, and airgapped `apt-get` failure | `DATABASE_URL`/`REDIS_URL` are interpolated by Compose (not in `.env.production`), `node:24-slim` lacks `openssl`, and `INTERNAL_NET` has `internal: true` | Passed composed `DATABASE_URL`/`REDIS_URL` and built tiny `agree2met-ci-node-openssl` helper image **before** entering `INTERNAL_NET` | **Hardened PDF Worker PASS** (`51894586420`: live SSRF block `blockedUrl: http://net-trap:8765/xss-img`) |
| 4 | `81c6b3f` | `51894586420` | `SyntaxError: Cannot use 'import.meta' outside a module` | `ops/ci/playwright.prod.config.ts` used `import.meta.url` inside CommonJS root package | Replaced `fileURLToPath(import.meta.url)` with `__dirname` (`PW_LIST_RC=0`) | **`prod-smoke.spec.ts` executes live** (`51895333191`) |
| 5 | `6ebd26e` → `94dba1a` → `2da1cdb` | `51895333191`, `51896085732`, `51896789841` | Stale pre-redesign assertions in `e2e/prod-smoke.spec.ts` | Envelope `{ success, data: { mode } }`, `GENERIC_REGISTER_MESSAGE`, attachment `Preview` div container, `NotificationMenu` `aria-label`, `AccountMenu` `Sign out`, `page.locator('main').getByLabel('Theme')` | Updated assertions & selectors to match real backend/UI contracts without weakening any security check | **Steps 0a–2 verified live**; rerun on `2da1cdb` blocked by Docker Hub `429` |

---

## 2. Live Verified Production Stack Smoke Coverage

| Smoke Area | Status | Evidence |
| --- | :---: | --- |
| Infra startup (`postgres`, `redis`, `clamav`, `local-s3`, `mailpit`, `net-trap`) | **PASS** | All 6 healthy in `51846646833`, `51894586420`, `51895333191`, `51896085732`, `51896789841` |
| Private S3 bucket & strict CORS (`https://app.agree2met.localhost`) | **PASS** | `[setup-ci-bucket] Created private bucket "agree2met-prod-ci"` + CORS verified |
| Plain-node Prisma migrations (`15` migrations) | **PASS** | `All migrations have been successfully applied.` |
| Plain-node production preflight (`dist/ops/preflight.js`) | **PASS** | **`13/13 checks passed`** |
| Plain-node `create-initial-owner` (real Argon2id hashing) | **PASS** | Confirmed after `argon2` prebuilds fix (`561a9b2`) |
| Plain-node `requeue-failed-jobs --list --json` | **PASS** | Confirmed (`51846646833`) |
| Full stack startup (`api`, `client`, `caddy`, `pdf-worker`, `email-worker`, `cron-worker`) | **PASS** | `STACK_BOOT_SEC: 48–58s` |
| Authenticated `/health/ready` (`OPS_TOKEN`) + envelope validator | **PASS** | `{"status":"ready","services":{"database":true,"redis":true,"storage":true,"smtp":true}}` |
| Host port isolation | **PASS** | **CLOSED:** `5432, 6379, 3310, 9000, 5000, 3000`; **OPEN:** `80, 443` |
| ClamAV live detection & prod `SkippedScanner` refusal | **PASS** | `Eicar-Test-Signature FOUND`, clean PDF `OK`, `SCANNER_MODE=skipped` exits `1` |
| Hardened PDF Worker (`seccomp` + Chromium sandbox + `INTERNAL_NET`) | **PASS** | `PDF_ALLOW_NO_SANDBOX=false`, `WORKER_ROLE=pdf`, `pdf-worker-1` logged `blockedUrl: http://net-trap:8765/xss-img` |
| Browser Smoke — Landing, Caddy HTTPS TLS, webfonts, theme, `/app` redirect, invite-only, anti-enumeration, login, `HttpOnly`/`Secure`/`SameSite=Strict` cookies, hard reload | **PASS** | Passed live in `51896789841` (attempt 2) up to line 308 (`getByLabel('Theme')`, fixed in `2da1cdb`) |
| Browser Smoke — Settings theme, AI off, attachments (PDF+PNG + S3 `<img>` CSP), signing → executed PDF, notifications, logout | **PENDING RERUN** | Fix pushed in `2da1cdb`; blocked solely by Docker Hub `429 Too Many Requests` (`51898077220`) |

---

## 3. Current External Blocker

- Runs on `2da1cdb` (`51898077220`, `51898077222`, `51898077351`) hit Docker Hub's rolling rate limit (`429 Too Many Requests` pulling `node:24-slim` / `postgres:16-alpine`) after rapid CI pushes.
- **Note:** Two earlier runs (`51893626019` attempt 1 and `51896789841` attempt 1) also saw a transient GitHub runner `0.0.0.0:443/tcp: address already in use` collision that cleared on rerun.
- **Action needed:** Once the Docker Hub rolling window resets, rerun `51898077220` (`Production Images & Stack Smoke`) to obtain the final end-to-end green smoke pass on `2da1cdb`.
