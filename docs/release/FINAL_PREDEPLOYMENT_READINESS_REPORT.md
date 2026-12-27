# Agree2Met — Final Pre-Deployment & Release Readiness Report

**Report Date:** 2026-12-27  
**Pull Request:** [Srvankit/Agree2Met#59](https://github.com/Srvankit/Agree2Met/pull/59) (`feat/brand-identity-integration` → `main`)  
**Baseline `origin/main`:** `30b96d490e123845355006ce920a2c2993444053` (post-merge PR #56)  
**Pre-Final Verified Code SHA:** `083bb7236110346fd20fffac9d19c6246b59f3f6` (`11/11` executable PR checks GREEN)  
**Linux Snapshot Workflow Fix:** `616fd18` (`update-e2e-snapshots.yml` → `--update-snapshots=all`, run `52089383645` GREEN)

---

## 1. Executive Summary & Readiness Distinction

| Dimension | Status | Summary |
|---|---|---|
| **TECHNICAL RELEASE READINESS** | **PASS** *(pending owner merge of PR #59)* | Application Phases 0–11, Phase 12 container/CI/ops, Frontend 2.0 UI Phases 0–10, security remediations, RC-1–RC-4, official Agree2Met Brand Kit v1.0, client/backend/E2E/a11y regressions, production images, and both Windows & Linux visual baselines are complete and verified. |
| **PRODUCTION ENVIRONMENT READINESS** | **PENDING (Owner-Controlled)** | VPS hosting, domain/DNS, TLS edge, `.env.production` secrets, production SMTP + SPF/DKIM/DMARC, Cloudflare R2 buckets, external uptime monitoring, and counsel-approved legal copy have not yet been provisioned. |
| **ACTUAL PRODUCTION DEPLOYMENT** | **NOT PERFORMED** | No deployment has been triggered. `deploy.yml` only runs on `v*.*.*` semantic tags or explicit `workflow_dispatch`. |

---

## 2. Official Brand Acceptance (`Brand Kit v1.0`)

- **Assets Verified (`80/80` SHA-256 checksums):** Canonical outlined SVG lockups (`horizontal`, `stacked`, `icon` in light/dark/mono) under `client/public/brand/`, plus `favicon.svg`, multi-size `favicon.ico`, `apple-touch-icon.png`, `icon-192x192.png`, `icon-512x512.png`, `icon-maskable-512x512.png`, and `og-image.png` (`1200×630`).
- **Capitalization & Artwork:** Exact `Agree2Met` outlined Montserrat wordmark with teal numeral `2` and angular `A` checkmark; zero HTML text wordmark approximation.
- **Surfaces Integrated:** Landing, Header/Footer, Mobile Drawer, Auth layouts, AppShell/Sidebar (expanded & collapsed), Signing Portal, and Error/404 boundaries. Zero obsolete violet-indigo branding remains in active `client/src/` UI code.
- **Theme Switching & Precedence:** `6/6` matrix verified (`system light/dark × app light/dark`, reload persistence, zero-flash dark load, mobile drawer logo).
- **Protected Metadata Hardening (`d631dc2`):** Default `og:*`/`twitter:*` tags moved from `__root.tsx` to `pageHead()` so protected/signing `noindex, nofollow` routes emit zero `og:image`/`twitter:image` and zero UUIDs in `<title>`.
- **Email & PDF Templates (Unchanged Intentionally):** `server/src/services/email.service.ts` (legacy blue hexes) and `server/src/templates/agreement-pdf.template.ts` (monochrome `AGREE2MET`) remain untouched to preserve existing hashes, certificates, and worker behavior pending separate owner approval.

---

## 3. Visual Baseline Acceptance (Windows & Linux)

- **Windows (`*-chromium-win32.png`):** Regenerated locally using `playwright.config.ts` (`083bb72`); verified visually and passed `63/63` in `e2e/a11y-responsive.spec.ts` without `--update-snapshots`.
- **Determinism Fix (`083bb72`):** Added explicit waits for both Recharts SVGs (`View status data table` + `.recharts-wrapper svg`) before `03-dashboard-light.png` so lazy-chart skeletons cannot flake baselines.
- **Linux (`*-chromium-linux.png`):** Initial run `52088602649` left the old violet baselines intact because brand accent/logo pixels were `< 2.5%` of total viewport pixels (`maxDiffPixelRatio: 0.025`). After updating `.github/workflows/update-e2e-snapshots.yml` to `--update-snapshots=all` (`616fd18`), run [`52089383645`](https://github.com/Srvankit/Agree2Met/actions/runs/52089383645) regenerated **10/10** authentic Linux Chromium baselines (`1280×800` desktop, `375×800` mobile) and verified them passing without `--update-snapshots`. All 10 SHA-256 hashes changed from the old violet baselines and key screenshots were visually inspected (zero skeletons, zero violet, zero clipping).

| Baseline | Dimensions | Bytes | SHA-256 (Linux Artifact `52089383645`) |
|---|---|---|---|
| `01-landing-chromium-linux.png` | `1280×800` | `100477` | `89c6e83be6ed80884df28f9a392726027f21bbefb1803624bae0d5a935ec8f72` |
| `02-login-chromium-linux.png` | `1280×800` | `100085` | `936b97176925696ba2238282558b1cc8839f8f633b2eed09f8380e6740d1cc82` |
| `03-dashboard-light-chromium-linux.png` | `1280×800` | `126850` | `de0e94e34b1b8b23c4fb2622c430b4133015f57cfa320d27c5e42eee1444c342` |
| `04-dashboard-dark-chromium-linux.png` | `1280×800` | `128138` | `de9d5016ab66fa0de92ac6f8f236c19315197fe510ce00784c8cd9c7d154920f` |
| `05-dashboard-mobile-375-chromium-linux.png` | `375×800` | `43139` | `4839a815a170881ee925b599334d1c5c34bb7623cee9e207096e281ec254a21e` |
| `06-agreements-desktop-chromium-linux.png` | `1280×800` | `153827` | `3efd93fa6dcffd571197381bbf2791d82ebac55ae0d8d49b411f0ed4da4673d1` |
| `07-agreements-mobile-375-chromium-linux.png` | `375×800` | `53768` | `c3f823c81e48916b8e1462df2a2e32acec9d29f10f3123ac09a53d2616d48a6f` |
| `08-wizard-chromium-linux.png` | `1280×800` | `130162` | `8feec0acfee2e62eabcb2d3078b5c0d52d8056e73d207c2561d77bdeefaec54d` |
| `09-agreement-detail-chromium-linux.png` | `1280×800` | `131183` | `b4bfa38c02e4d2f957ec126e432ab925063d5e1a55318b6c570a629775c5c0d0` |
| `10-signing-portal-chromium-linux.png` | `1280×800` | `28561` | `1d2fc7e798139f5c720409553cdc69234744f6d3a7ec5484937e84afb633625d` |

---

## 4. Verification Summary

### Client Verification
- `npm --prefix client run typecheck` — **PASS** (`0` errors)
- `npm --prefix client run lint` — **PASS** (`0` errors, `6` pre-existing warnings in `components/ui/*`)
- `NODE_ENV=production VITE_APP_MODE=real npm --prefix client run build` — **PASS** (`81` precompressed assets, `raw=3446.2 kB, gz=1014.1 kB, br=944.4 kB`)
- `node ops/verify-client-prod-bundle.mjs client/dist` — **PASS** (`189` JS files, `VITE_APP_MODE=real`, `0` mock/demo keys)
- `node client/scripts/check-perf-budgets.mjs` — **PASS** (`index` `292.1 / 86.1 kB br`, `Shell` `83.8 / 23.1 kB br`, `css` `116.2 / 17.1 kB br`, `74` `.br` sidecars)
- `npm --prefix client test -- --maxWorkers=1` *(default env, single execution, live `:5000` invite-only API running)* — **PASS**: `37/37` suites, `302/302` tests (`116.73s`, exit `0`)

### Backend & Security Verification
- `npm --prefix server run typecheck` / `build` / `lint` / `lint:security` — **PASS**
- `npm --prefix server test` *(isolated `agree2met_test`, Redis `/1`, S3 `agree2met-test`, Mailpit, `REGISTRATION_MODE=open`, `SCANNER_MODE=skipped`)* — **PASS**: `54/54` suites, `349/349` tests (`99.04s`, exit `0`), including `102`-route / `7`-persona authorization matrix (`604` assertions) and tenant isolation suites.
- Separate live verification also confirmed `REGISTRATION_MODE=invite-only` anti-enumeration and live `SCANNER_MODE=clamav` returning `CLEAN` on clean PDF uploads.
- `node ops/ci/check-osv-expiry.mjs` — **PASS** (`1` scoped `osv-scanner.toml` exception for `GHSA-mrhx-c7xc-m3w5` per ADR-028, expires `2027-02-14`).
- BullMQ `^6.9.0`, Prisma migrations (`15/15`), CSRF, HttpOnly cookies, signing token safeguards, hardened PDF worker, and rate limiting all preserved untouched.

### End-to-End, Accessibility & Responsive Verification
- Local isolated `e2e/a11y-responsive.spec.ts` (Chromium): **`63/63` PASS** (`6.3m`, exit `0`) — includes warning badge contrast fix (`UpcomingDeadlinesPanel.tsx:85`), all axe-core WCAG 2.2 AA scans, `375`–`1440` layout checks, keyboard navigation, zoom reflow (`320`/`640`), live signing portal, and Windows visual baselines.
- Local isolated functional specs (`core-flows`, `landing-auth-flow`, `workflows-agreements-docs`, `workflows-signing-integrity`): **`18/18` PASS**.

### GitHub Actions Results (PR #59 — Pre-Final Code SHA `083bb72`)
All **11/11** executable PR checks passed on `083bb72`:
- `Agree2Met CI` (`52088602766`): Lint/Typecheck/Security **PASS** (`48s`), Client **PASS** (`35s`), Server **PASS** (`2m0s`), Core Flows **PASS** (`3m10s`), Workflows **PASS** (`5m20s`), Cross-Browser **PASS** (`2m35s`), Accessibility & Responsive **PASS** (`5m55s`).
- `Production Images & Stack Smoke` (`52088602702`): Build/Size Gate/Scan **PASS** (`3m5s`), `Trivy` **PASS**, Production Stack Smoke (Compose + Caddy TLS + Playwright + Hardened PDF + ClamAV) **PASS** (`2m29s`).
- `GHCR Release` (`52088602715`): Pre-Release Quality, Build & History Scans **PASS** (`2m6s`); push job properly skipped on PRs.
- `Linux Lighthouse Benchmark` (`52088602806`): skipped (runs on `release/rc4-acceptance` or `workflow_dispatch`).
- *Final PR head SHA (including updated Linux baselines + this report) is re-verified by CI automatically upon push; check PR #59 live status before merging.*

---

## 5. Production Infrastructure & Environment Inventory

Validated with `docker compose -f docker-compose.prod.yml --env-file .env.production.example config --quiet` (exit **`0`**). **Only `caddy` publishes host ports (`80`, `443`)**; `postgres`, `redis`, `api`, `client`, `cron-worker`, `email-worker`, `pdf-worker`, and `migrate` remain internal-only.

See authoritative repository files (not duplicated here):
- **Environment template & classification:** [`.env.production.example`](../../.env.production.example) (required domains/CORS/proxy, Postgres/Redis/R2 credentials, SMTP relay, CSPRNG `JWT_*`/`OPS_TOKEN` secrets, ClamAV & PDF sandbox guards, `REGISTRATION_MODE=invite-only`, `AI_PROVIDER=off`).
- **Deployment & VPS provisioning:** [`docs/DEPLOYMENT.md`](../DEPLOYMENT.md)
- **Operations, migrations & rollback:** [`docs/RUNBOOK.md`](../RUNBOOK.md)
- **Pre-launch gates:** [`docs/LAUNCH_CHECKLIST.md`](../LAUNCH_CHECKLIST.md)
- **Legal review checklist:** [`docs/PRELAUNCH_LEGAL.md`](../PRELAUNCH_LEGAL.md)
- **Secret rotation matrix:** [`docs/SECRET_ROTATION.md`](../SECRET_ROTATION.md)
- **CI & smoke verification:** [`docs/CI_VERIFICATION.md`](../CI_VERIFICATION.md)

**Minimum / Recommended VPS Sizing (from `docs/DEPLOYMENT.md`):**
- Minimum (without ClamAV): `2 vCPU`, `4 GB RAM`, `40 GB SSD` (+ `2 GB` swap)
- Recommended (with ClamAV `--profile clamav`): `4 vCPU`, `8 GB RAM`, `60 GB SSD`

**Manual Deployment Summary (After PR #59 Merge & Provisioning):**
1. Provision Ubuntu 24.04 LTS VPS, DNS (`app`, `api`, `www`), SPF/DKIM/DMARC, and two private R2 buckets (`agree2met-prod`, `agree2met-backups`).
2. Run `ops/hardening/harden-ubuntu.sh` and generate `.env.production` via `node ops/generate-secrets.mjs --out .env.production` (`chmod 600`).
3. Configure GitHub Environments (`staging`, `production` with required reviewers) and secrets.
4. Trigger `.github/workflows/deploy.yml` with a semantic `v*.*.*` tag or exact 40-char SHA from `main`.
5. Provision initial owner via plain `node ops/create-initial-owner.mjs` inside `api`.
6. Enable encrypted Restic backups (`agree2met-backup.timer`), monitoring (`agree2met-monitor.timer`), and external uptime checks.

---

## 6. Scope, Disclosure & Repository Safety

- **Public Disclosure Audit:** CLEAN — zero secrets, tokens, private keys, confidential advisory identifiers, private advisory fork names, local workstation paths, or fixture passwords committed in the PR diff.
- **Unpublished Security Advisory:** Remains in `draft` state; untouched.
- **Branch Protection:** Ruleset `Protect main branch` (`id: 14711496`) remains `active` (`pull_request` requiring 1 approving review, no deletion, no force-push).
- **Workflow Safety:** `deploy.yml` triggers only on `v*.*.*` tags or explicit `workflow_dispatch`; merging PR #59 will **not** deploy to production.
- **Original Checkout Hygiene:** Unrelated local modification to `IMPLEMENTATION_ROADMAP.md` in the original checkout remains untouched and excluded from this PR.

---

## 7. Remaining Owner-Controlled Launch Prerequisites

- [ ] **Merge Approval:** Independent review / owner merge of PR #59 after final head SHA CI checks pass.
- [ ] **Hosting & Domain:** Choose VPS provider/region, provision staging + production servers, configure DNS & TLS.
- [ ] **Production Configuration:** Populate `.env.production`, private R2 buckets/keys/CORS/versioning, and transactional SMTP with SPF/DKIM/DMARC.
- [ ] **Legal Review (Blocker for Public Launch):** Qualified counsel review per `docs/PRELAUNCH_LEGAL.md`; replace `Legal · Draft placeholder` copy on `/terms` & `/privacy` (`client/src/pages/Landing.tsx`).
- [ ] **Staging Validation:** Complete Linux `k6` load test, 10-minute soak test, OWASP ZAP baseline, rollback drill, and live Restic restore test per `docs/LAUNCH_CHECKLIST.md`.
- [ ] **Optional Post-Launch Follow-Up:** Separate owner decision on updating brand colors inside `server/src/services/email.service.ts` and `server/src/templates/agreement-pdf.template.ts`.
