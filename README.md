# AGREE2MET — Digital Agreement Management SaaS Platform

[![Phase](https://img.shields.io/badge/Phase-11%20(Part%201)%20QA%2C%20Security%20%26%20CI-blue.svg)](./IMPLEMENTATION_ROADMAP.md)
[![Status](https://img.shields.io/badge/Status-Part%201%20Implemented%20(Part%202%20QA%20Pending)-yellow.svg)](./DEVELOPMENT_PROGRESS.md)
[![CI](https://img.shields.io/badge/CI-GitHub%20Actions%20Configured-informational.svg)](./.github/workflows/ci.yml)
[![Architecture](https://img.shields.io/badge/Architecture-Decoupled%20Multi--Tier-orange.svg)](./SYSTEM_ARCHITECTURE.md)
[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript%20%2B%20Tailwind%20v4-61dafb.svg)](./TECHNICAL_DECISIONS.md#adr-010)
[![Backend](https://img.shields.io/badge/Backend-Node.js%20(LTS)%20%2B%20Express%20%2B%20TypeScript-339933.svg)](./TECHNICAL_DECISIONS.md#adr-001)
[![Database](https://img.shields.io/badge/Database-PostgreSQL%2016%20%2B%20Prisma%20ORM-336791.svg)](./DATABASE_DESIGN.md)

---

## 1. Product Overview & System Architecture

**Agree2Met** is an enterprise-oriented digital agreement management SaaS platform designed to govern the entire lifecycle of legal agreements and digital contracts—from guided multi-party creation, structured term definition, and draft collaboration, to electronic signature collection, automated expiration monitoring, and tamper-evident document archiving.

### Core Architecture Highlights:
- **Decoupled Architecture:** React 19 client (`client/`) powered by TypeScript, Vite, TanStack Start / Router, Tailwind CSS v4, and shadcn/ui (ADR-010), communicating via cookie-authenticated REST API with Express 4 TypeScript backend (`server/`).
- **Comprehensive Mock & Offline Layer:** The client features a versioned mock store (`MOCK_STORE_VERSION = 4`) allowing full standalone exploration of all SaaS screens and state transitions with demo credentials without requiring backend services to be active.
- **Security by Default:** Zod environment validation, helmet HTTP security headers, CORS origin restrictions with credentials, cookie-only JWT delivery scaffold, active CSRF protection (`X-Requested-With` header check + double-submit token), and configurable Express `TRUST_PROXY` (`false` locally; must be set e.g. `TRUST_PROXY=1` in Phase 12 behind Nginx/CDN proxies so rate limiters and audit IPs resolve real client IPs).
- **Relational Data Tier:** PostgreSQL 16 managed via Prisma 5 ORM with baseline migrations.
- **Asynchronous Task Runtime:** Redis 7 powering BullMQ queues (`transactional-email-queue`, `pdf-generation-queue`, `cron-scheduler-queue`) and decoupled background workers.
- **S3-Compatible Document Storage:** S3 SDK client configured for private bucket access (local Zenko/MinIO storage) with pre-signed download and upload URLs.
- **Local Mail Catcher:** Nodemailer SMTP integration routing local mail to Mailpit (Web UI on port 8025).

---

## 2. Infrastructure & Port Mapping

The local development environment runs containerized backing services defined in `docker-compose.yml`:

| Service | Container Name | Host Port | Internal Port | Description |
|---|---|---|---|---|
| **PostgreSQL 16** | `agree2met-postgres` | **5433** | 5432 | Relational DB (*Port 5433 avoided host port 5432 collision*) |
| **Redis 7** | `agree2met-redis` | **6379** | 6379 | In-memory queue broker & cache |
| **S3 Storage** | `agree2met-storage` | **9000** | 8000 | S3 API endpoint (Bucket: `agree2met-dev`, powered by Zenko CloudServer) |
| **Mailpit SMTP** | `agree2met-mailpit` | **1025** | 1025 | Local SMTP catcher port |
| **Mailpit UI** | `agree2met-mailpit` | **8025** | 8025 | Web inspection UI for dispatched emails |
| **ClamAV** *(optional `scan` profile)* | `agree2met-clamav` | **3310** | 3310 | Optional TCP `INSTREAM` malware scanner (`SCANNER_MODE=clamav`) |
| **Express API** | Host Node Process | **5000** | 5000 | Backend REST API (`/api/v1`) |
| **React Client** | Host Vite Process | **5173** | 5173 | Frontend Single Page Application |

> [!NOTE]
> **S3-Compatible Storage Selection: Scality CloudServer (`zenko/cloudserver:latest`) vs MinIO:**
> Due to Docker Hub pulling restrictions on official MinIO images and authentication gates on quay.io, Agree2Met adopts `zenko/cloudserver` for local development. It is 100% open-source, requires zero registry credentials, and implements standard AWS S3 REST endpoints (`@aws-sdk/client-s3`).
> 
> **Production Behavior Differences (AWS S3 vs. Cloudflare R2 vs. Zenko):**
> - **Bucket ACLs:** Zenko supports local `PutBucketAcl`. AWS S3 uses Bucket Owner Enforced policies (ACLs disabled by default), while Cloudflare R2 does not implement ACL APIs at all. Our `storage.service.ts` gracefully handles ACL rejections.
> - **URL Addressing:** Zenko requires `forcePathStyle: true` (`http://localhost:9000/bucket/key`), AWS S3 uses virtual-host addressing (`https://bucket.s3.region.amazonaws.com/key`), and Cloudflare R2 uses account-specific endpoints (`https://<account-id>.r2.cloudflarestorage.com/bucket/key`).
> - **Presigned URLs:** All three support AWS SigV4 presigned download/upload URLs (default 300s expiry). Expiration is enforced by the storage engine on request.
> - **Data Egress:** AWS S3 incurs standard egress fees; Cloudflare R2 features zero data egress fees.

---

## 3. Quickstart & Local Development

### Prerequisites
- [Docker Desktop](https://www.docker.com/) running on Windows / macOS / Linux.
- [Node.js](https://nodejs.org/) v24 LTS (`.nvmrc` pins `24`, matching CI and `engines`).
- npm v10+.

### Step 1: Clone & Configure Environment Variables
Copy the root `.env.example` to `.env` and `server/.env`:
```powershell
cp .env.example .env
cp .env.example server/.env
```

### Step 2: Start Containerized Infrastructure
```powershell
docker-compose up -d
# Optional: include ClamAV daemon (set SCANNER_MODE=clamav in server/.env)
docker-compose --profile scan up -d
```
Verify container health:
```powershell
docker-compose ps
```

### Step 3: Initialize Database Migrations & Seeds
Run Prisma migration to initialize the baseline schema on PostgreSQL (port 5433), followed by the seed script to create the initial demo organization and administrator:
```powershell
npm run prisma:migrate --prefix server
npm run prisma:seed --prefix server
```

### Step 4: Run Development Services
You can run client, server, and background workers in separate terminal tabs:

**Terminal 1 — Backend Express Server:**
```powershell
npm run dev:server
# Server starts at http://localhost:5000
```

**Terminal 2 — Background BullMQ Worker:**
```powershell
npm run dev:worker
# Email worker starts and listens on transactional-email-queue
```

**Terminal 3 — Frontend React Client:**
```powershell
npm run dev:client
# Vite client starts at http://localhost:5173
```

---

### 3.1 Application Modes (`VITE_APP_MODE=demo|real`)

Agree2Met uses a single client switch in `client/.env` (`VITE_APP_MODE`, documented in [`client/.env.example`](./client/.env.example)):

#### Demo Mode (Standalone Client Only — Local Dev Default)
When `VITE_APP_MODE` is unset or set to `demo`, **every** client service (including authentication) runs locally against the in-browser mock store (`agree2met-demo-v4`) with no backend dependencies:
```ini
# client/.env (optional when using default demo mode)
VITE_APP_MODE=demo
VITE_API_BASE_URL=http://localhost:5000/api/v1
```
Run command (client only):
```powershell
npm run dev:client
```

#### Real API Mode (Full Stack with PostgreSQL, Redis, S3 & Mailpit)
Set `VITE_APP_MODE=real` so **every** client service communicates exclusively with the Express backend and clears any legacy demo `localStorage` keys at startup. Production builds (`npm run build --prefix client`) always enforce `real` and fail if `VITE_APP_MODE=demo` is set.
```ini
# client/.env
VITE_APP_MODE=real
VITE_API_BASE_URL=http://localhost:5000/api/v1
```
Run commands (backing infra + server + worker + client):
```powershell
docker compose up -d
npm run prisma:migrate --prefix server
npm run prisma:seed --prefix server
npm run dev:server
npm run dev:worker
npm run dev:client
```
- **Seeded Credentials (local dev DB):**
  - **Email:** `alex@agree2met.com`
  - **Password:** `Demo@1234`
  - **Role:** `OWNER` (Organization: Acme Corporation)
- **Live Security Features Active:**
  - **Argon2id Hashing:** Minimum 10 characters, common-password blacklist verification.
  - **Cookie-Only Session Delivery:** 15m `access_token` and 14d `refresh_token` stored strictly in `HttpOnly`, `SameSite=Strict` cookies.
  - **Token Family Reuse Detection:** Using a previously rotated refresh token revokes all family sessions immediately with HTTP 401.
  - **CSRF Defense:** Double-submit `X-CSRF-Token` header paired with `X-Requested-With: XMLHttpRequest` on mutating calls.
  - **Rate Limiting & Lockout:** 5 consecutive failed logins trigger a 15-minute account lockout (`423 ACCOUNT_LOCKED`).
  - **Transactional Emails:** Email verification links, password reset links, and teammate invitations are queued via BullMQ and inspectable in the Mailpit UI at [http://localhost:8025](http://localhost:8025).
  - **S3 Profile Avatars & Attachments:** Stored privately in local Zenko S3 storage with presigned URLs.

*(Advanced local debugging only: `VITE_REAL_SERVICES=<comma-separated services>` can selectively override services while `VITE_APP_MODE=demo`, and logs a console warning when creating a mixed mode.)*

---

## 4. Verification & Testing

### Diagnostic System Status UI
Navigate to [http://localhost:5173/status](http://localhost:5173/status) in your browser. The client invokes `GET /api/v1/health` and displays the live operational status of PostgreSQL, Redis, Storage, and SMTP.

### API Health Check Endpoint
```powershell
curl http://localhost:5000/api/v1/health
```
Response:
```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "version": "1.0.0",
    "uptimeSeconds": 42,
    "services": {
      "database": true,
      "redis": true,
      "storage": true,
      "smtp": true
    }
  },
  "message": "All system services operational."
}
```

### Enqueue Test Email (Requires CSRF Header)
```powershell
curl -X POST http://localhost:5000/api/v1/dev/test-email `
  -H "Content-Type: application/json" `
  -H "X-Requested-With: XMLHttpRequest" `
  -d '{"to": "user@example.com", "name": "Test User"}'
```
Inspect the delivered email in the Mailpit Web UI at [http://localhost:8025](http://localhost:8025).

### Automated Test Suites & Isolated Test Environment
Tests execute strictly against isolated test targets configured in `server/.env.test` (`agree2met_test`, Redis DB `/1` + prefix `agree2met_test`, S3 bucket `agree2met-test`) so development data (`agree2met_db`) is never touched. Destructive helpers enforce `assertIsolatedTestEnvironment()` and abort otherwise.

Prepare the isolated test database, Redis DB, and test S3 bucket:
```powershell
npm --prefix server run test:prepare
```
Run backend unit, integration, authorization-matrix (`11B`), and security (`11C`) suites (`retry: 0`):
```powershell
npm --prefix server test
npm --prefix server run test:coverage
```
Run frontend component, service, and route unit tests (`retry: 0`):
```powershell
npm --prefix client test
npm --prefix client run test:coverage
```
Run real-browser Playwright Chromium E2E flows (`e2e/*.spec.ts` against isolated test DB/Redis/S3/Mailpit):
```powershell
npm run test:e2e
```

### Continuous Integration & Branch Protection (`.github/`)
[`.github/workflows/ci.yml`](./.github/workflows/ci.yml) defines four workflows/jobs triggered on `push` / `pull_request` to `main`:
- `lint-typecheck-security`: Server & client ESLint, E2E sleep-ban (`lint:e2e`), SAST (`lint:security`), secret & license scan (`security:scan`), typechecks, and runtime dependency audits.
- `client-unit-coverage`: Client Vitest v8 coverage & Vite/TanStack SSR production build.
- `server-unit-integration-security`: Ephemeral PostgreSQL 16, Redis 7, Zenko CloudServer S3, and Mailpit services running `test:prepare`, `test:coverage`, and `build`.
- `e2e-playwright`: Full Chromium E2E test execution with failure trace uploads.

**Recommended GitHub Branch Protection Rules (`main`):**
- Require pull request reviews before merging (`1+` approval from [`CODEOWNERS`](./.github/CODEOWNERS)).
- Require status checks to pass before merging (`lint-typecheck-security`, `client-unit-coverage`, `server-unit-integration-security`, `e2e-playwright`) and require branches to be up to date.
- Disallow force pushes and direct pushes to `main`.

### Frontend Application Routes & Living Showcase
The frontend Single Page Application is fully built with accessible CSS Modules and interactive mock services on branch `feat/frontend-ui`:

| Route | Description |
|---|---|
| `/` | Marketing landing page with value proposition, interactive mock preview, and SES legal notice |
| `/login` | Authentication page with one-click demo login autofill |
| `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | Complete auth lifecycle screens |
| `/app/dashboard` | Executive KPI cards, sparklines, volume trends (`LineChart`), status breakdown (`DonutChart`), category distribution (`BarChart`), deadlines, and crypto integrity indicator |
| `/app/agreements` | Agreement repository with grid/table view toggle, search, status & category filters, bulk actions, and pagination |
| `/app/agreements/new` | 6-step creation wizard (Details, Parties, Terms with AI drafter, Milestones, Paper Review, Dispatch) |
| `/app/agreements/:id` | Agreement detail view with 7 tabs, including in-browser SHA-256 tamper-evident audit verifier and "Simulate Tamper" button |
| `/sign/:token` | Public guest signing portal with mandatory legal consent checkbox, signature canvas pad, and certificate generation |
| `/app/documents` | Storage utilization progress bar and central agreement documents repository |
| `/app/templates` | Standard legal template library with clause preview drawer and 1-click wizard launcher |
| `/app/deadlines` | Deadlines & reminders management with interactive `Calendar` view |
| `/app/notifications` | Real-time notification center with category filtering and unread tracking |
| `/app/analytics` | Contract lifecycle intelligence with RFC 4180 CSV export |
| `/app/ai` | Dedicated AI assistant hub with clause drafter, risk & obligation analyzer, and chat |
| `/app/team` | Team member roster, role badges, and invitation modal with RoleGuard |
| `/app/settings` | User profile, organization settings, password change, 2FA toggle, appearance theme toggle, and JSON backup export |
| `/dev/components` | Living accessible UI component library showcase |
| `/status` | Diagnostic system health probe calling backend `/api/v1/health` |

### Lint, Security Scans, AI Eval & Production Build
```powershell
npm --prefix server run lint
npm --prefix server run lint:e2e
npm --prefix server run lint:security
npm --prefix server run security:scan
npm --prefix server run typecheck
npm --prefix server run build
npm --prefix client run lint
npm --prefix client run typecheck
npm --prefix client run build

# Optional live Gemini prompt evaluation (requires AI_PROVIDER=gemini, AI_API_KEY, AI_MODEL)
npm --prefix server run ai:eval
```

---

## 5. Engineering Documentation Index

| Document | Purpose & Key Content | Direct File Link |
|---|---|---|
| **Project Requirements** | Detailed functional requirements for all 12 modules, user personas, non-functional requirements, and failure modes. | [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) |
| **System Architecture** | Multi-tier system architecture, Mermaid diagrams, tech stack evaluation, Puppeteer security, and security frameworks. | [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) |
| **Database Design** | Relational schema with 20 normalized application tables, Mermaid ERD, column constraints, indexing strategies, and seed plans. | [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) |
| **REST API Documentation** | Complete REST endpoint catalogue with OpenAPI-style request/response payloads, authentication, and error models. | [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) |
| **Implementation Roadmap** | 13-phase master execution plan (Phase 0 to 12) detailing scope, components, security, testing, and acceptance criteria. | [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md) |
| **Technical Decisions (ADRs)** | Architecture Decision Records detailing rationale for stack selections, security models, PDF generation, AI guardrails, and QA/CI hardening. | [TECHNICAL_DECISIONS.md](./TECHNICAL_DECISIONS.md) |
| **Development Progress** | Living project status matrix, phase deliverable inventories, verification evidence, and risk register. | [DEVELOPMENT_PROGRESS.md](./DEVELOPMENT_PROGRESS.md) |
| **QA & Test Plan** | Test pyramid, isolated `_test` guardrails, sleep-ban policy, v8 coverage targets, and CI quality gates. | [docs/TEST_PLAN.md](./docs/TEST_PLAN.md) |
| **Test & Traceability Matrix** | Module-to-test traceability mapping across unit, integration, authz, security, client, and E2E suites. | [docs/TEST_MATRIX.md](./docs/TEST_MATRIX.md) |
| **Security Test Report** | Findings, remediations, SAST/secret/license checks, OWASP ZAP baseline results, and Part 1 verification evidence. | [docs/SECURITY_TEST_REPORT.md](./docs/SECURITY_TEST_REPORT.md) |
| **Performance & Load Report** | k6 load scenarios, Postgres top-10 `pg_stat_statements` EXPLAIN plans, query-count guards, Lighthouse budgets, and bottleneck fixes. | [docs/PERFORMANCE_REPORT.md](./docs/PERFORMANCE_REPORT.md) |
| **Accessibility & Responsive Report** | WCAG 2.2 AA `axe-core` audit, keyboard-only E2E, responsive layout verification (`375..1440px`), cross-browser results, and known limitations. | [docs/ACCESSIBILITY_REPORT.md](./docs/ACCESSIBILITY_REPORT.md) |
| **Acceptance Audit** | Complete traceability across Phases 3–10 & Modules A–L mapping acceptance criteria to named tests and gaps. | [docs/ACCEPTANCE_AUDIT.md](./docs/ACCEPTANCE_AUDIT.md) |
| **Reliability & Recovery Report** | Backup/restore drill timings & RPO/RTO targets, 8 live failure drills, health probes, `requestId` queue traces, and `phase-09-complete` migration upgrade drill. | [docs/RELIABILITY_REPORT.md](./docs/RELIABILITY_REPORT.md) |
| **CI Container Verification** | Architecture and job-summary guide for `.github/workflows/prod-images.yml` (`build-and-scan` + `prod-stack-smoke`). | [docs/CI_VERIFICATION.md](./docs/CI_VERIFICATION.md) |
| **Secret Generation & Rotation** | Host CSPRNG generation (`ops/generate-secrets.mjs`) and per-secret rotation impact matrix. | [docs/SECRET_ROTATION.md](./docs/SECRET_ROTATION.md) |
| **Deployment Guide** | Step-by-step Ubuntu VPS setup, DNS, SPF/DKIM/DMARC, Cloudflare R2 durability, GitHub Environments, hardening, initial owner & invite flow, timers. | [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) |
| **Operations Runbook** | Expand/contract migrations, rollback/failed migration recovery, plain-node queue requeue, backup/restore, `requestId` log tracing, incident checklist. | [docs/RUNBOOK.md](./docs/RUNBOOK.md) |
| **Pre-Launch Gate Checklist** | Required CI, staging load/soak, ZAP, R2/backup drill, monitoring, and legal sign-off gates before live launch. | [docs/LAUNCH_CHECKLIST.md](./docs/LAUNCH_CHECKLIST.md) |
| **Pre-Launch Legal Guide** | Non-legal-advice counsel review checklist: placeholder Terms/Privacy replacement, sub-processors, retention, e-sign jurisdictions. | [docs/PRELAUNCH_LEGAL.md](./docs/PRELAUNCH_LEGAL.md) |

---

## Running Phase 11 QA & Recovery Suites

All destructive load, E2E, and recovery commands target **only** the isolated test stack (`agree2met_test`, Redis DB `/1`–`/2`, `agree2met-test` bucket) with Docker services (`postgres`, `redis`, `storage`, `mailpit`, `clamav`) running.

- **Server unit & integration coverage:** `npm --prefix server run test:coverage`
- **Client unit & component coverage:** `npm --prefix client run test:coverage`
- **Load & Lighthouse benchmarks (`11D`):** `node --import tsx server/scripts/perf/run-k6-all.ts` (builds k6 & runs scenarios via Docker/binary) and `node ops/perf/run-lighthouse.mjs`
- **Accessibility, Responsive & Full E2E (`11E` & `11F`):** `npx playwright test` (Playwright global setup manages test API, worker, and client dev/preview servers; Windows visual baseline refresh: `npx playwright test e2e/a11y-responsive.spec.ts -g "Visual regression baselines" --update-snapshots --project=chromium`; Linux CI baselines: see [docs/ACCESSIBILITY_REPORT.md](./docs/ACCESSIBILITY_REPORT.md#32-committed-visual-baseline-snapshots) or trigger `.github/workflows/update-e2e-snapshots.yml`)
- **Guarded Backup & Restore Drill (`11G.B1`):** `.\ops\recovery\backup-restore-drill.ps1`
- **Guarded Failure-Injection Drills (`11G.B2`):** `.\ops\recovery\failure-drills.ps1`
- **Guarded Phase 9 Migration Upgrade Drill (`11G.B4`):** `.\ops\recovery\migration-upgrade-drill.ps1`
