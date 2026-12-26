# AGREE2MET — Development Progress & Living Status Tracker

**Document Version:** 1.8.0  
**Current Phase:** Phase 11 (Part 1 of 2) — QA Foundations, Authorization Matrix, Security & CI Implemented (Part 2 QA Pending; External CLI Scans & Live CI Run: Cannot verify)  
**Overall Project Status:** Phase 11 Part 1 Implemented; Phase 11 Part 2 Deferred  
**Last Updated:** December 2026  

---

## 1. Phase Status Summary Matrix

| Phase | Phase Name | Status | Completion % | Sign-off Date | Blocking Dependencies |
|---|---|---|---|---|---|
| **Phase 0** | **Product Discovery & Planning** | **APPROVED & SIGNED OFF** | **100%** | Nov 2026 | None |
| **Phase 1** | **Foundation & Development Infrastructure** | **COMPLETE** | **100%** | Nov 2026 | None (Fully Verified) |
| **Phase 2** | **UI Design System & Component Library (Lovable Import)** | **Implemented (Retroactively fixed in Phase 10/11)** | — | Nov 2026 | Earlier `<Modal>` `showModal()/close()` `InvalidStateError` crash in real Chromium fixed in `ui.jsx` (`b11a649`) |
| **Phase 3** | **Authentication & User Management (HttpOnly Cookies)** | **Implemented (Retroactively fixed in Phase 10/11)** | — | Nov 2026 | Earlier `Workspace.jsx` `'studio'` demo org leak on real auth fixed in `b11a649` |
| **Phase 4** | **Dashboard & Analytics Engine (Real DB Aggregations)** | **Implemented (Retroactively fixed in Phase 11)** | — | Nov 2026 | `dashboardService.ts` offline `mockStats()` zero-arg bug caught via `tsc --noEmit` fixed in Phase 11.0 |
| **Phase 5** | **Agreement Creation Engine & Snapshots (Wizard Integration)** | **Implemented (Retroactively fixed in Phase 10/11)** | — | Nov 2026 | Wizard `mapPartyForApi`/`mapPaymentSchedule` enum mismatch fixed in `b11a649` & unit-tested in Phase 11.0 |
| **Phase 6** | **Agreement Management, Search & PDF Generation Engine** | **Done (Trigram UNION & E2E verified)** | — | Nov 2026 | `agreement_parties.email` GIN index + `UNION` search rewrite applied in Phase 11.0 |
| **Phase 7** | **Collaboration & Electronic Signing (Portal, Canvas & Certificate)** | **Done (E2E Chromium verified)** | — | — | Test `{ signingOrder }` typo fixed via `tsc` |
| **Phase 8** | **Notifications, Reminders & Background Jobs** | **Done (E2E Chromium verified)** | — | — | Fixed `CO.3` `{ accessCode }` -> `{ accessCodes }` typo via `tsc` |
| **Phase 9** | **Context-Aware AI Agreement Assistant** | **Implemented; live `ai:eval` Cannot verify** | — | — | Requires live `AI_API_KEY` (`FakeProvider` does not prove live prompt-injection robustness); fixed `apiClient.post` `AbortSignal`, `/app/ai` layout, and `9C.2` `{ accessCodes }` via Phase 10/11.0 |
| **Phase 10** | **Advanced Document Management, Uploads, Preview, Restore & Integrity** | **Done (Live ClamAV + E2E + Regression tested)** | — | Dec 2026 | Live `ai:eval` remains pending user `AI_API_KEY`; live `agree2met-clamav` container EICAR + clean scans & `SkippedScanner` prod guard verified in Phase 11.0 |
| Phase 11 | Testing, Quality Assurance & Security Hardening (Part 1) | Implemented (External CLI Scans & Live CI Run: Cannot verify) | — | Dec 2026 | Part 1 (11.0, 11A, 11B, 11C, 11H) implemented on `phase/11-testing-qa`; Part 2 (11D, 11E, 11F, 11G) deferred |
| Phase 12 | Production Deployment & DevOps | Pending | 0% | — | Requires Phase 11 |

---

## 2. Phase 1 Implementation & Deliverables Inventory

| Subsystem / Deliverable | Implementation Details | Status | Verified By |
|---|---|---|---|
| **Decoupled Client (`client/`)** | React 18, Vite, React Router DOM v6, pure CSS Modules (no Tailwind/PostCSS). Includes Home, 404, Diagnostic System Status Page (`/status`), and `apiClient` service. | Completed | 5 Vitest unit/component tests + Vite production build (`dist/`) |
| **Layered Server (`server/`)** | Node.js 20 LTS, Express 4, TypeScript 5. Layered API architecture (controllers, routes, middlewares, services, queues, workers). | Completed | 16 Vitest unit/integration tests + `tsc` build (`dist/`) |
| **Configuration & Validation** | Zod-validated environment loader (`src/config/env.ts`) that fails fast on missing or malformed configuration variables. | Completed | `tests/unit/env.test.ts` (3 tests passed) |
| **Security Middlewares** | Helmet HTTP headers, CORS with credentials, cookie-parser, request ID injection, pino-http with cookie/authorization redaction, global rate limiter (100 req/15min). | Completed | Integration & Unit tests, lint verification |
| **CSRF Protection Scaffold** | ADR-004 compliant CSRF scaffold checking `X-Requested-With: XMLHttpRequest` or double-submit `X-CSRF-Token` on mutating requests (exempting GET/HEAD/OPTIONS and health checks). | Completed | `tests/unit/csrf.test.ts` (5 tests passed) + Live curl verification |
| **Standard Response Envelope** | Centralized `sendSuccess` and `sendError` helpers conforming strictly to documented API contract (`API_DOCUMENTATION.md`). | Completed | `tests/unit/response.test.ts` (2 tests passed) |
| **Database & ORM** | PostgreSQL 16 on port 5433 with Prisma 5 ORM singleton. Applied initial baseline migration (`20261126092610_init`) creating `SystemSetting` table. Seed placeholder script configured. | Completed | Prisma migration executed, `checkDatabaseHealth()` verified |
| **Docker Infrastructure** | `docker-compose.yml` orchestrating 4 services with healthchecks: `agree2met-postgres` (port 5433), `agree2met-redis` (port 6379), `agree2met-storage` (Zenko S3, port 9000), `agree2met-mailpit` (ports 1025, 8025). | Completed | `docker-compose ps` showing all containers healthy |
| **S3 Storage Service** | `@aws-sdk/client-s3` client configured for private bucket access (`agree2met-dev`), object upload (`putObject`), retrieval (`getObject`), deletion (`deleteObject`), and pre-signed URL generation (`getPresignedUrl`, 5-min expiry). | Completed | `tests/integration/storage.test.ts` (2 tests passed against live container) |
| **Transactional Email Service** | Nodemailer SMTP client configured for Mailpit with custom HTML/text base template. BullMQ queue (`transactional-email-queue`) and background worker (`email.worker.ts`). Dev endpoint `POST /api/v1/dev/test-email`. | Completed | `tests/integration/email.test.ts` (2 tests passed) + Mailpit REST API polling |
| **Health Check System** | `GET /api/v1/health` verifying all 4 backing dependencies in parallel (`database`, `redis`, `storage`, `smtp`). Returns HTTP 200 when healthy, 503 when degraded. | Completed | `tests/integration/health.test.ts` (2 tests passed) + Live HTTP verification |
| **Repository Hygiene** | Root `.gitignore` and `.editorconfig`. Ensured zero secrets, `.env` files, build artifacts, or uploads are tracked. | Completed | `git check-ignore` verified for `.env` and `server/.env` |

---

## 3. Phase 1 Verification Metrics

- **Server Test Suite:** 7 test files, 18 passing tests (100% pass rate). Includes unit tests for env validation, response envelopes, CSRF enforcement, and integration tests for storage operations, email dispatch, health reporting, and production dev-route guarding.
- **Client Test Suite:** 2 test files, 5 passing tests (100% pass rate).
- **Type Checking & Build:** `tsc` compiled server with 0 errors; `vite build` compiled client bundle with 0 errors.
- **Code Quality:** ESLint verified 0 errors across server TypeScript files and client JavaScript/JSX files.
- **End-to-End System Probe:** Live Express server + BullMQ worker probe verified HTTP 200 health check, S3 upload/download/delete, CSRF rejection/acceptance, email enqueue, worker dispatch, and Mailpit delivery confirmation.

---

## 4. Phase 1 Close-Out Verification Results

| Item # | Verification Check | Command / Method | Result | Status |
|---|---|---|---|---|
| **1** | Docker Compose Services Health | `docker compose ps` | All 4 services (`agree2met-postgres`, `agree2met-redis`, `agree2met-storage`, `agree2met-mailpit`) running and healthy | PASSED |
| **2** | S3 Bucket Privacy & Presigned URLs | `scratch/test-bucket-privacy.ts` | Direct unauthenticated object fetch and bucket listing return 403 `AccessDenied`. Valid presigned URL returns 200. Expired presigned URL returns 403. | PASSED |
| **3** | npm audit Analysis & Remediation | `npm audit --prefix server`<br>`npm audit --prefix client` | Critical `tinypool` prototype pollution mitigated via `overrides`. High `nodemailer` (v10 breaking), `zod` (v4 alpha), and moderate `react-router` (v7 breaking) documented with technical justifications. | PASSED |
| **4** | Git Repository Hygiene & First Commit | `git status`<br>`git check-ignore -v .env server/.env` | Clean working tree. `.env` and `server/.env` verified ignored. Zero secrets committed. Commit `7cc6f6e` created. | PASSED |
| **5** | Production Guard on Dev Routes | `dev-routes.test.ts` | `POST /api/v1/dev/test-email` verified to return 404 `NOT_FOUND` when `NODE_ENV=production`. Automated test passing. | PASSED |
| **6** | CSRF Enforcement vs. ADR-004 | `csrf.middleware.ts` & `csrf.test.ts` | Mutating requests enforce custom `X-Requested-With: XMLHttpRequest` or `X-CSRF-Token`. Double-submit token mismatch checked. Cookie generation deferred to Phase 3 auth. | PASSED |
| **7** | Dev Servers & Live HMR Reload | `npm run dev` (client & server) | Server on port 5000, Client on port 5173. Edits trigger automatic tsx restart and Vite HMR update. Status page displays live 4-dependency health. | PASSED |
| **8** | Storage Engine Documentation | ADR-009 & `README.md` | Documented `zenko/cloudserver` selection over MinIO due to Docker Hub restrictions, plus production behavior differences (AWS S3 vs Cloudflare R2). | PASSED |
| **9** | Phase 1 Status Update | `DEVELOPMENT_PROGRESS.md` | Phase 1 marked **COMPLETE** only after all 8 preceding items verified with real outputs. | PASSED |

---

## 4. Key Technical Decisions & Discoveries

1. **Host PostgreSQL Port Collision Resolution:**
   - The host OS already had a native PostgreSQL service bound to port 5432 (PID 8624).
   - Docker container port was mapped to host port **5433** (`5433:5432`) in `docker-compose.yml`.
   - `DATABASE_URL` was explicitly configured to port 5433 in `.env` and `server/.env`.
2. **S3-Compatible Storage Image:**
   - Used open-source `zenko/cloudserver:latest` on port 9000 (mapped to internal 8000) with named volumes `minio_data` and `minio_metadata`.
   - Supports the standard AWS S3 SDK with `forcePathStyle: true` and pre-signed URL generation.
3. **Pure CSS Modules Enforcement:**
   - Completely avoided Tailwind CSS and PostCSS per user directive.
   - Built foundation styles using CSS custom property tokens in `src/styles/tokens.css` with dark mode support.

---

## 5. Frontend UI Build (`feat/frontend-ui`) — COMPLETE & VERIFIED

In accordance with direct sequencing instructions, the **complete frontend application** has been built, verified, and committed on git branch `feat/frontend-ui`.

### Key Frontend Deliverables Completed

| Stage | Subsystem | Files & Capabilities |
|---|---|---|
| **Stage 1** | Design Tokens & Theme Engine | `tokens.css`, `index.html` anti-flash inline script, `ThemeContext.jsx`, self-hosted `@fontsource-variable/inter`, `@fontsource/source-serif-4`, `@fontsource/jetbrains-mono`, `Logo.jsx`. |
| **Stage 2** | Accessible UI Component Library | 42 modular CSS Modules components in `src/components/ui/` (`Button`, `IconButton`, `Input`, `PasswordInput`, `Textarea`, `SearchInput`, `CopyField`, `Field`, `Select`, `Checkbox`, `Radio`, `Switch`, `Combobox`, `DatePicker`, `DateRangePicker`, `FileDropzone`, `Card`, `Badge`, `StatusBadge`, `Avatar`, `AvatarGroup`, `KeyValue`, `Breadcrumbs`, `Timeline`, `Table`, `Banner`, `EmptyState`, `ErrorState`, `Skeleton`, `ProgressBar`, `Modal`, `ConfirmDialog`, `Drawer`, `Dropdown`, `Popover`, `Tooltip`, `Tabs`, `Stepper`, `Pagination`, `FilterBar`, `SignaturePad` with draw/type/upload, SVG `LineChart`, `BarChart`, `DonutChart`, `Sparkline`, `Calendar`). Living reference page at `/dev/components`. |
| **Stage 3** | Domain State Machine & Mock Layer | 12-state agreement lifecycle machine (`agreementLifecycle.js`), pure JS SHA-256 cryptographic audit chain (`cryptoChain.js`), realistic seed data (42 contracts, 2 organizations, 9 categories, 6 templates, audit events), LocalStorage-persisted `mockStore.js`, 14 decoupled service adapters in `src/services/`. |
| **Stage 4** | Global Contexts & Shell | `AuthContext`, `OrganizationContext`, `NotificationContext`, `AIAssistantContext`, `ProtectedRoute`, `PublicOnlyRoute`, `RoleGuard`, `ErrorBoundary`, `CommandPalette` (`Cmd/Ctrl+K`), `AIDrawer`, and `AppShell` with responsive sidebar and workspace switcher. |
| **Stage 5** | Marketing, Auth & Public Pages | Landing page (`/`), `LoginPage` (with instant demo sign-in), `RegisterPage`, `VerifyEmailPage`, `ForgotPasswordPage`, `ResetPasswordPage`, `TermsPage`, `PrivacyPage`, `ForbiddenPage` (`/403`), `ServerErrorPage` (`/500`), `NotFoundPage` (`/404`). |
| **Stage 6** | Dashboard & Agreement Hub | `DashboardPage` (KPI cards, sparklines, SVG charts, upcoming deadlines, audit status), `AgreementsPage` (table & grid view toggles, faceted filtering, search, bulk actions, pagination), `ArchivePage` (retention policy, restore, permanent erase). |
| **Stage 7** | 6-Step Agreement Wizard | `AgreementWizard` (`/app/agreements/new` & `edit`): Details, Counterparties, Terms & Clauses (with AI clause drafter integration), Milestones, Paginated Paper Review, Dispatch & Finalize. |
| **Stage 8** | Agreement Detail & Audit Verifier | `AgreementDetailPage` (`/app/agreements/:id`): Status lifecycle actions, 7 functional tabs (Overview, Paper View with print, Parties with copy signing link, Tamper-Evident Audit Trail with in-browser SHA-256 validator and "Simulate Tamper" button, Versions with diff preview, Files uploader, Internal Discussion Notes). |
| **Stage 9** | Public Guest Signing Portal | `PublicSigningPage` (`/sign/:token`): Mandatory legal consent checkbox, paper document reader, modal signature capture (`SignaturePad`), stamp execution onto document, download executed PDF & audit certificate. |
| **Stage 10** | Hubs: Documents, Templates, Deadlines, Analytics | `DocumentsPage` (storage usage, file table, upload modal), `TemplatesPage` (standard legal template cards, clause preview drawer, "Use Template" CTA into wizard, create custom template), `DeadlinesPage` (interactive `Calendar` widget, expiration/renewal filter pills, quick reminder actions), `NotificationsPage` (all/unread/signature filters, mark all read), `AnalyticsPage` (turnaround velocity, pipeline value, SVG volume/status/category charts, client-side CSV export). |
| **Stage 11** | Dedicated AI Legal Assistant Hub | `AIAssistantPage` (`/app/ai`): Mandatory legal notice banner, interactive legal assistant chat with suggested prompt pills, AI clause drafter with commercial stance selector, and automated risk & obligation assessment analyzer. |
| **Stage 12** | Team Management & Settings | `TeamPage` (`/app/team`): Member list, role badges, invite modal, role assignment, remove member, RoleGuard enforcement. `SettingsPage` (`/app/settings`): Profile, Organization, Password change, 2FA toggle, Appearance theme selector, and full workspace data export / demo reset. |
| **Stage 13** | Verification, Quality & Test Suites | Vitest test suites (39 tests passed across 5 test files): validators, state machine, crypto chain, API client, status page. Clean ESLint verification (0 errors) and production Vite build. |

---

## 6. Frontend Import & Stack Migration (`feat/lovable-frontend`) — COMPLETE & VERIFIED

Following user approval, the complete Lovable-produced frontend application was imported into `client/` on branch `feat/lovable-frontend`. The previous CSS Modules implementation has been preserved in `client-legacy-backup/`.

### Key Migration Deliverables Completed

| Area | Implementation & Hygiene | Status | Verification |
|---|---|---|---|
| **Repository & Branching** | Created branch `feat/lovable-frontend`. Moved previous frontend to `client-legacy-backup/`. Extracted Lovable archive into `client/`. | Completed | Git branch verified, zero loss of historical code |
| **Vendor & Cloud De-coupling** | Completely purged proprietary dependencies (`@lovable.dev/vite-tanstack-config`, `@lovable.dev/component-tagger`, `lovable-tagger`) and Supabase libraries (`@supabase/supabase-js`, `client/supabase/`, `client/drizzle/`, `src/integrations/supabase/`). | Completed | Recursive string search confirmed **0 remaining occurrences** of "lovable" and "supabase" |
| **Native Tooling & Routing** | Replaced proprietary Vite bridge with standard `@tanstack/react-start/plugin/vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, and `vite-tsconfig-paths`. Fixed all JSX/TypeScript annotation issues. | Completed | Production build (`npm run build --prefix client`) succeeded with 0 errors |
| **Self-Hosted Typography** | Installed `@fontsource-variable/inter`, `@fontsource/jetbrains-mono`, `@fontsource/source-serif-4` directly in `package.json` and `@import`ed in CSS. Removed external Google Fonts links and inline theme scripts for strict CSP compliance. | Completed | HTML and CSS bundle inspection confirmed no CDN links |
| **Core Client Integration** | Preserved `apiClient` (`credentials: 'include'`, `X-Requested-With: XMLHttpRequest`, CSRF token reflection), created `StatusPage.tsx` and route `/status` querying `GET /api/v1/health`, linked in landing footer and navigation. | Completed | Real dev-server test: Status page responds with HTTP 200 and loads health checks |
| **Mock Store Versioning & Resilience** | Implemented `MOCK_STORE_VERSION = 4` (`agree2met-demo-v4`). Stale storage keys (`v1`–`v3`, `agree2met_mock_db`) are discarded and reseeded on boot. `normalizeAgreement()` guarantees `parties`, `clauses`, `history`, `audit_events` are always arrays, eliminating `undefined .map()` crashes. | Completed | Verified across seeded and empty store conditions |
| **Route Smoke Test Suite** | Created comprehensive Vitest smoke test (`src/test/smoke.test.tsx`) exercising every public and authenticated route across all 4 roles (`Owner`, `Admin`, `Member`, `Viewer`) with both seeded and empty stores. | Completed | 92 tests passing across 4 test files (`lifecycle.test.ts`, `audit.test.ts`, `app-routing.test.tsx`, `smoke.test.tsx`) |
| **Code Quality & Linter** | Configured ESLint to ignore auto-generated TanStack router trees (`routeTree.gen.ts`). | Completed | `npm run lint --prefix client` passed with 0 errors |

### Backend Roadmap Clarification
As mandated, the backend implementation roadmap (Phases 2 through 12) remains strictly pending and unchanged. The imported frontend operates against the high-fidelity mock adapter until backend endpoints are incrementally integrated.

---

## 7. Phase 3 Implementation & Deliverables Inventory (`phase/03-authentication`) — COMPLETE & VERIFIED

In accordance with Phase 3 specifications and ADR-004 / ADR-011 / ADR-012, real authentication, user profile management, S3 avatar uploads, and organization RBAC have been fully implemented, integrated, and verified on branch `phase/03-authentication`.

### Key Subsystems & Deliverables Completed

| Subsystem / Deliverable | Implementation Details | Status | Verified By |
|---|---|---|---|
| **Prisma Relational Models & Migrations** | Created normalized relational tables: `users` (Argon2id password hashes, failed attempts, lockouts), `user_profiles` (job title, timezone, avatar URL), `organizations` (slug, branding), `organization_members` (RBAC enum: `OWNER`, `ADMIN`, `MEMBER`, `VIEWER`), `user_sessions` (SHA-256 `refreshTokenHash`, `family_id` UUID, IP, User-Agent), and `organization_invitations` (SHA-256 token hash, expiry). Executed migration `20261127101310_init_auth_and_organizations`. Seed script configured with initial admin and org. | Completed | PostgreSQL 16 migration executed, Prisma Studio verified, seeds tested |
| **Password Security & Rate Limiting** | Passwords hashed using Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 4`). Minimum 10 characters with common-password dictionary blacklist check (`common-passwords.ts`). Progressive lockout: 5 consecutive failed attempts trigger a 15-minute account freeze (`423 ACCOUNT_LOCKED`). | Completed | `auth.validator.ts`, `password.util.ts`, `rate-limiter.middleware.ts`, `auth-full.test.ts` |
| **HttpOnly Cookie Delivery & Family Rotation** | 15-minute `access_token` and 14-day rolling `refresh_token` delivered strictly via `HttpOnly`, `SameSite=Strict` cookies (`Secure` in production). Zero tokens in JSON bodies. Rotating refresh tokens enforce **Token Family Reuse Detection**: replaying a previous token immediately terminates all active sessions in the family (`REFRESH_TOKEN_REUSE_DETECTED`). | Completed | `cookie.util.ts`, `auth.service.ts`, `auth-full.test.ts` (Scenarios 3, 4, 7, 8) |
| **Active CSRF Protection** | Enforces double-submit `X-CSRF-Token` header matching non-HttpOnly `csrf_token` cookie on all mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`), alongside standard `X-Requested-With: XMLHttpRequest`. | Completed | `csrf.middleware.ts`, `csrf.test.ts`, `auth-full.test.ts` (Scenario 11) |
| **Anti-Enumeration & Async Mail Catcher** | Registration, password reset, and resend verification endpoints return uniform 200/201 responses regardless of whether the email exists. Verification and reset links carry 32-byte cryptographically random hex tokens (persisted as SHA-256 hashes) dispatched via BullMQ to Mailpit. | Completed | `auth.service.ts`, `email.service.ts`, `auth-full.test.ts` (Scenarios 2, 6, 9) |
| **Users & Account Management Backend** | Endpoints for profile updates, password change (verifying current password + enforcing 10-char blacklist), account data export (full JSON bundle), and account deletion requiring explicit confirmation + password with **Sole-Owner Protection** (prevents deletion if sole owner of org with active members). | Completed | `user.service.ts`, `user.routes.ts`, `auth-full.test.ts` (Scenarios 14, 15) |
| **S3 Presigned Avatar Uploads** | Direct multipart upload handling with 2MB file limit and MIME validation (`image/jpeg`, `image/png`, `image/webp`). Generates signed presigned URLs for private object display. | Completed | `storage.service.ts`, `user.controller.ts`, `auth-full.test.ts` (Scenario 14) |
| **Organizations & RBAC Hierarchy** | Organization creation, member roster, role updates, and member removal. Enforces strict hierarchy (`OWNER` > `ADMIN` > `MEMBER` > `VIEWER`). Admins cannot demote or remove Owners. Organizations must retain at least one Owner (**Last-Owner Protection**). | Completed | `organization.service.ts`, `permissions.ts`, `auth-full.test.ts` (Scenarios 12, 13) |
| **Frontend Adapter & Dual-Mode Integration** | Created `serviceMode.ts` with `isServiceReal('service_name')` governed by `VITE_REAL_SERVICES` environment variable. Client `apiClient` transparently captures 401s, executes single-flight token refresh with promise queueing, and reflects `csrf_token` into headers. | Completed | `serviceMode.ts`, `api.ts`, `apiClient.test.ts` (4 tests passing) |
| **Real Frontend Page Wiring** | Fully wired `Auth.jsx` (login, register, email verification, password reset, error mappings), `Account.jsx` (profile edit, S3 avatar upload, password change, sole-owner delete modal), `Supporting.jsx` (team member roster & invitations with RBAC checks), and `Workspace.jsx` (session hydration). | Completed | Frontend build and unit smoke tests (96 tests passing across 5 suites) |

---

## 8. Phase 3 Verification Metrics & Close-Out Results

### 1. Test Suite Verification
- **Server Test Suite:** 9 test files, **39 passing tests (100% pass rate)**.
  - Comprehensive integration test `server/tests/integration/auth-full.test.ts` exercises all 15 specification scenarios end-to-end:
    1. Atomic registration & default organization assignment
    2. Anti-enumeration defense (duplicate email registration)
    3. Login token delivery (HttpOnly cookies present, zero tokens in body)
    4. Access token expiry & rejected unauthenticated requests
    5. Progressive lockout (5 failed attempts trigger 15-minute lockout)
    6. Email verification guard (unverified accounts blocked from login)
    7. Refresh token rotation (session expiry extended, new tokens generated)
    8. Token family reuse detection (replaying old token revokes all family sessions)
    9. Password reset flow & session revocation
    10. Session listing & targeted remote revocation
    11. CSRF defense enforcement (missing/invalid tokens rejected)
    12. Multi-tenant isolation (preventing cross-organization data leakage)
    13. RBAC hierarchy matrix & last-owner protection
    14. User profile updates & S3 avatar upload constraints (2MB / MIME check)
    15. Sole-owner account deletion guard (`SOLE_OWNER_CANNOT_DELETE`)
- **Client Test Suite:** 5 test files, **96 passing tests (100% pass rate)**.
  - Includes `apiClient.test.ts` verifying CSRF header reflection, 401 refresh single-flight deduplication, and retry logic.

### 2. Lint & Compilation
- **Server Build:** `npm run build --prefix server` compiled with **0 errors**.
- **Client Build:** `npm run build --prefix client` bundled with **0 errors** (1,967 modules transformed).
- **Linter:** `npm run lint --prefix server` and `npm run lint --prefix client` passed with **0 errors**.

### 3. Backing Infrastructure Health
- All 4 backing containers running and verified healthy via `GET /api/v1/health`:
  - `agree2met-postgres` (PostgreSQL 16 on port 5433)
  - `agree2met-redis` (Redis 7 on port 6379)
  - `agree2met-storage` (Zenko S3 storage on port 9000)
  - `agree2met-mailpit` (SMTP port 1025, Web UI port 8025)

---

## 9. Phase 4 Implementation & Deliverables Inventory (`phase/04-dashboard-analytics`) — COMPLETE & VERIFIED

In accordance with Phase 4 specifications and ADR-013 / ADR-014 / ADR-015, the full Dashboard & Analytics Engine, agreement read models, row-locked cryptographic audit hash chaining, and real frontend wiring have been implemented, tested, and verified.

### Key Subsystems & Deliverables Completed

| Subsystem / Deliverable | Implementation Details | Status | Verified By |
|---|---|---|---|
| **Phase 3 Close-Out Items** | Anti-enumeration generic 429 lockout per `(IP + email)` pair + IP-level threshold (`lockout.service.ts`). Dev-only seed script safety guard throwing explicit error when `NODE_ENV=production`. Replaced all GDPR references with "account data export". Automated 12-step end-to-end user lifecycle walkthrough. | Completed | `tests/unit/seed-safety.test.ts`, `tests/e2e/walkthrough.test.ts` (12/12 steps verified) |
| **Prisma Read Models & Indexes** | Applied migration `20261127160435_init_agreements_and_analytics` defining normalized models: `AgreementCategory`, `Agreement`, `AgreementParty`, `AgreementClause`, `AgreementPaymentTerm`, `AuditEvent`, `ActivityLog`. High-selectivity composite indexes: `idx_agreements_org_status`, `idx_agreements_org_created_at`, `idx_agreements_expiration`, `idx_categories_slug`, `idx_audit_events_agreement`, `idx_activity_logs_org_date`. | Completed | PostgreSQL 16 migration executed, Prisma client generated, indexes verified via EXPLAIN ANALYZE |
| **Cryptographic Audit Hash Chaining** | Built `AuditService` with interactive transaction row-level locking: `SELECT id FROM agreements WHERE id = $1::uuid FOR UPDATE`. Canonical SHA-256 JSON hash chaining from genesis block `0`.repeat(64). Strict monotonic timestamp guarantee preventing sub-millisecond collisions. Tamper-detection verifier `verifyChain(agreementId)`. `ON DELETE RESTRICT` integrity on `audit_events`. | Completed | `audit.service.ts`, `tests/unit/audit.test.ts` (6 tests passing), 62/62 seed agreements verified (220 events) |
| **Deterministic Seed Fixtures** | 9 standard categories, 62 realistic Acme Corporation agreements across all 9 statuses (`DRAFT`, `PENDING_REVIEW`, `SENT`, `AWAITING_SIGNATURES`, `PARTIALLY_SIGNED`, `COMPLETED`, `REJECTED`, `CANCELLED`, `EXPIRED`) with counterparties, clauses, payment milestones, and chained audit trails. 5 Globex Corporation agreements for multi-tenant isolation testing. 25 activity log entries. | Completed | `prisma/seed.ts`, multi-tenant isolation tests |
| **SQL Aggregation Engine** | Single-query dashboard metrics via conditional `FILTER (WHERE ...)` and `ROUND(AVG(EXTRACT(EPOCH FROM ...)))` (2.8ms execution). Zero-filled time series via `generate_series()` and date intervals. Exact median turnaround via `PERCENTILE_CONT(0.5)`. Signer response durations. RFC 4180 CSV export with formula injection escaping (prefixing `=`, `+`, `-`, `@`, `\t`, `\r` with `'`). | Completed | `dashboard.service.ts`, `analytics.service.ts`, `tests/integration/dashboard-analytics.test.ts` (16 tests) |
| **Agreement & Category Read APIs** | Endpoints `/api/v1/dashboard/stats`, `/activity` (cursor pagination), `/deadlines` (windowing), `/recent`. `/api/v1/analytics/overview` & `/export.csv`. `/api/v1/agreement-categories` (with agreement counts). `/api/v1/agreements` (paginated, sorted, filtered) and `/agreements/:id` (with full clauses, counterparties, and verified `auditTrail`). | Completed | Integration test suite, supertest assertions, schema validation |
| **Safe Write Guards** | All mutating agreement endpoints for unbuilt Phase 5 features (`POST /agreements`, `PUT /agreements/:id`, `PATCH /agreements/:id/status`, `POST /agreements/:id/duplicate`, `POST /agreements/:id/archive`, `POST /agreements/:id/unarchive`, `DELETE /agreements/:id`) return typed HTTP 501 `NOT_AVAILABLE_YET`. | Completed | Integration test suite verifying 501 rejection with standard error envelope |
| **Frontend Service Integration** | Added `dashboard`, `analytics`, `agreements`, `agreements-read` to `VITE_REAL_SERVICES` in `serviceMode.ts`. Implemented real client adapters: `dashboardService.ts`, `analyticsService.ts`, `agreementsService.ts`. | Completed | `client/src/services/`, `dashboard-analytics-services.test.ts` (7 tests passing) |
| **Real Frontend Page Wiring** | Wired real backend data into `Dashboard.jsx` (KPI cards, sparklines, deadlines, recent agreements, activity stream), `Supporting.jsx` (analytics time series, status/category breakdowns, turnaround percentiles, CSV download), `Agreements.jsx` (paginated table, search, status filters, category pills), and `Detail.jsx` (agreement overview, clauses, counterparties, cryptographic SHA-256 audit badge). | Completed | Client smoke tests and production bundle compilation |

---

## 10. Phase 4 Verification Metrics & Close-Out Results

### 1. SQL vs. Service / UI Metric Parity (Acme Corporation Dataset)

| Metric | Raw PostgreSQL Query | Service / API Output | Parity Status |
|---|---|---|---|
| **Total Agreements** | `62` | `62` | **EXACT MATCH (100%)** |
| **Completed Agreements** | `16` | `16` | **EXACT MATCH (100%)** |
| **Running Agreements** | `23` | `23` | **EXACT MATCH (100%)** |
| **Pending Signatures** | `10` | `10` | **EXACT MATCH (100%)** |
| **Expired Agreements** | `4` | `4` | **EXACT MATCH (100%)** |
| **Average Turnaround Duration** | `42.4 hours` | `42.4 hours` | **EXACT MATCH (100%)** |
| **Completion Rate** | `25.8%` | `25.8%` | **EXACT MATCH (100%)** |
| **Total Pipeline Value** | `$2,772,000` | `$2,772,000` | **EXACT MATCH (100%)** |
| **Median Turnaround (P50)** | `32.5 hours` | `32.5 hours` | **EXACT MATCH (100%)** |
| **Signer Avg Response Time** | `20.2 hours` | `20.2 hours` | **EXACT MATCH (100%)** |
| **Distinct Status Buckets** | `9 statuses` | `9 statuses` | **EXACT MATCH (100%)** |
| **Category Buckets** | `9 categories` | `9 categories` | **EXACT MATCH (100%)** |
| **Time Series Buckets** | `13 intervals` | `13 intervals` | **EXACT MATCH (Zero-Filled)** |

### 2. Query Performance Verification (`EXPLAIN ANALYZE`)

| Query / Operation | Execution Plan Highlights | Execution Time | Benchmark SLA |
|---|---|---|---|
| **Dashboard Stats Aggregation** | Bitmap Index Scan on `idx_agreements_org_status` + conditional filter | **2.8 ms** | < 50 ms |
| **Upcoming Deadlines Scan** | Index Scan on `idx_agreements_expiration` where status IN running | **7.2 ms** | < 50 ms |
| **Category Agreement Totals** | Index Scan on `idx_agreements_category` | **1.5 ms** | < 25 ms |

### 3. Cryptographic Audit Chain Integrity Verification
- **Verified Agreements:** 62 / 62 agreements verified (100% valid SHA-256 chain).
- **Chained Audit Events:** 220 immutable events chained from genesis block `0`.repeat(64).
- **Tamper Detection Proof:** Tampering with any historical event payload (or altering previous hash) immediately causes `verifyChain()` to fail with specific event ID and broken link diagnosis.

### 4. Full Automated Test Suite Results
- **Server Test Suite:** 13 test files, **65 passing tests (100% pass rate)**.
  - Integration tests for dashboard stats, activity cursor pagination, deadlines, analytics overview, zero-filled time series, CSV export, agreement list/detail, multi-tenant isolation, empty org resilience, safe 501 write guards.
  - Unit tests for SHA-256 audit hash chaining, row locking, Argon2id auth, seed production safety, CSRF, env, and response envelopes.
  - End-to-end 12-step user walkthrough automation against live database, Redis, S3, and Mailpit services.
- **Client Test Suite:** 6 test files, **103 passing tests (100% pass rate)**.
  - Tests for API client, lifecycle state machine, client audit chain, dashboard/analytics service adapters, app routing, and complete role/route smoke tests.
- **Total Combined Tests:** **168 passing tests** across full-stack codebase.
- **Build & Quality:**
  - `npm run build --prefix server` compiled with **0 errors**.
  - `npm run build --prefix client` compiled with **0 errors** (production Vite bundle in 3.8s).
  - ESLint verified **0 errors** across server and client workspaces.

---

## 11. Phase 5 Implementation & Verification Deliverables (Agreement Creation Engine)

### 1. Database Schema & Models
- **Migration `20261128060000_agreement_creation_models` applied successfully:**
  - `agreement_versions`: full immutable JSON snapshots with SHA-256 content hashes (`content_hash`), version numbers, change summaries, and user tracking.
  - `agreement_category_clauses`: standard category template clauses with mandatory flags, section numbers, and display orders.
  - `organization_reference_counters`: atomic counters per organization and year for gap-free `A2M-YYYY-NNNN` sequence formatting.
  - `idempotency_keys`: hashed request store caching response status and body with TTL for replay protection.
  - `agreements` table enhancements: optimistic locking (`row_version INT NOT NULL DEFAULT 1`), soft delete (`deleted_at`), archive timestamp (`archived_at`), and check constraints (`chk_agreements_expiration_after_effective`, `chk_agreements_row_version`, `chk_parties_email_format`, and unique `[agreement_id, email]`).

### 2. Backend Services & Controllers
- **Lifecycle & State Machine (`server/src/domain/lifecycle.ts`):**
  - Pure state transition validation.
  - Phase 5 allowed set: `DRAFT <-> PENDING_REVIEW` and `-> CANCELLED`.
  - Typed 409 `TRANSITION_NOT_AVAILABLE_YET` error for deferred transitions (e.g. sending for signature in Phase 6).
- **Atomic Reference Number Generator (`server/src/services/reference-number.service.ts`):**
  - PostgreSQL upsert with RETURNING generating atomic, sequential, non-gapping `A2M-YYYY-NNNN` numbers under concurrency.
- **XSS & Content Sanitizer (`server/src/utils/sanitize.ts`):**
  - Strips dangerous HTML/scripts while preserving whitespace and legal formatting.
- **Agreement Service & Controller (`server/src/services/agreement.service.ts`):**
  - Full CRUD operations: `POST /agreements`, `PUT /agreements/:id`, `PATCH /agreements/:id/autosave`, `PATCH /agreements/:id/status`, `POST /agreements/:id/duplicate`, `POST /agreements/:id/archive`, `POST /agreements/:id/unarchive`, `DELETE /agreements/:id`.
  - Versions endpoints: `GET /agreements/:id/versions`, `GET /agreements/:id/versions/:versionNumber`.
  - Category endpoints: `GET /categories`, `GET /categories/:id/template-clauses`, and category CRUD.

### 3. Frontend Wizard & Detail Integration (`client/`)
- **6-Step Creation Wizard (`client/src/pages/Wizard.jsx`):**
  - Categories loaded dynamically from `categoriesService`.
  - Category template clause prefill in Step 2.
  - Parties array with roles (`PRIMARY`, `COUNTERPARTY`, `VIEWER`) and signing sequence.
  - Payment schedules (`MILESTONE`, `FIXED`, `HOURLY`, `NET_30`) with milestone breakdowns.
  - Debounced 2-second autosave to `PATCH /agreements/:id/autosave` with `expectedRowVersion`.
  - Concurrent modification conflict modal handling HTTP 409 responses non-destructively ("Reload latest" vs "Keep my version").
  - Step 6 Finalization: "Save as draft", "Mark ready for review", and disabled "Send for signature" button with accessible tooltip ("Available in an upcoming release (Phase 6)"). Real mode never fakes success silently.
- **Agreement Detail Page (`client/src/pages/Detail.jsx`):**
  - Allowed status transitions wired with React Query cache invalidation.
  - Versions tab fetching real immutable snapshots, comparing two versions side-by-side with section diffs (Added, Modified, Deleted, Unchanged).
- **Agreement Table Actions (`client/src/components/demo/AgreementTable.jsx`):**
  - Real duplicate, archive/restore, cancel, and delete actions wired to backend endpoints with confirmation guards.

### 4. Full Automated Test Suite Verification
- **Server Test Suite:** 17 test files, **106 passing tests (100% pass rate)**.
  - 24 comprehensive integration tests in `agreement-creation.test.ts` (draft creation, reference generation, concurrent counter allocation, optimistic locking 409s, debounced autosaves, state transitions, version snapshots, category clause prefill, idempotency caching, XSS sanitization, soft deletes).
  - 17 full auth tests, 13 dashboard/analytics tests, 12-step e2e walkthrough automation, audit chaining, lifecycle, csrf, email, storage, health, and seed safety tests.
- **Client Test Suite:** 7 test files, **113 passing tests (100% pass rate)**.
  - Dedicated tests in `agreement-creation-services.test.ts` for all client creation, autosave, versioning, and category service operations.
  - Full smoke and routing tests across all roles and pages.
- **Total Combined Tests:** **219 passing tests** across full repository.
- **Production Build:**
  - `npm run build --prefix server` compiled with **0 errors**.
  - `npm run build --prefix client` compiled both client bundle and SSR server with **0 errors**.

---

## 12. Phase 6 Implementation & Deliverables Inventory (Agreement Management, Search & PDF Generation Engine)

### 1. Sub-Phase 6.0: Phase 5 Close-Out & Concurrency Hardening
- **Conflict Handling 3-Paths (`client/src/pages/Wizard.jsx`):**
  - "Keep my version as new draft": Creates a duplicate draft with new reference number and ` (my changes)` title suffix, without overwriting server state.
  - "Reload latest": Discards local changes only after explicit confirmation if unsaved changes exist.
  - "Overwrite server version": Two-step explicit confirmation displaying what fields will be lost.
  - Verified with 3 component integration tests in `client/src/test/conflict-handling.test.tsx`.
- **Role Matrix Verification (Suites 10–14 in `agreement-creation.test.ts`):**
  - `VIEWER` gets 403 on create/update/autosave/delete/archive.
  - `MEMBER` can create/update own drafts, but gets 403 on another member's draft.
  - `ADMIN` and `OWNER` can edit all tenant drafts.
- **Snapshot & Concurrency Policies:**
  - Lightweight autosave does not create snapshot versions; explicit save and `PENDING_REVIEW` state transitions create immutable version snapshots.
  - Transaction rollback guarantees both snapshot and audit event roll back together on failure.
  - Parallel concurrent `PUT` with stale `expectedRowVersion` produces atomic HTTP 409 `CONCURRENT_MODIFICATION`.
  - Soft-delete integrity: soft-deleted draft returns 404 while cryptographic audit chain remains 100% valid.

### 2. Sub-Phase 6A: Database & Trigram Search Engine
- **Prisma Schema & Migration (`20261128181118_agreement_documents_and_trgm`):**
  - `agreement_documents` table with foreign keys to `organizations`, `agreements`, `agreement_versions`, `users`.
  - Unique constraint `uq_agreement_version_doc (agreement_id, agreement_version_id, document_type, template_version)` guaranteeing compile idempotency.
  - Status lifecycle: `PENDING`, `PROCESSING`, `READY`, `FAILED`.
  - `CREATE EXTENSION IF NOT EXISTS pg_trgm;`
  - GIN Trigram indexes: `idx_agreements_title_trgm`, `idx_agreements_ref_trgm`, `idx_parties_name_trgm`, `idx_parties_company_trgm`.

### 3. Sub-Phase 6B: Hardened PDF Worker & Pipeline
- **BullMQ Worker (`server/src/workers/pdf.worker.ts`):**
  - Concurrency limited to 2.
  - Security hardening: `--no-sandbox`, `--disable-setuid-sandbox`, `--disable-dev-shm-usage`, `--disable-gpu`.
  - `javaScriptEnabled: false` strictly enforced in Chromium page context.
  - Request Interception (`page.setRequestInterception(true)`): Aborts all external network calls with `'blockedbyclient'`.
  - 10-second hard execution timeout.
  - Post-compilation page count extracted via `pdf-lib`.
  - SHA-256 cryptographic digest calculated over binary buffer.
  - Private S3 upload to `documents/${organizationId}/${agreementId}/v${version}-pdf-${template}.pdf`.
  - Stored document record marked `READY` and `DOCUMENT_GENERATED` audit event appended to chain.
  - Watermark: Non-completed agreements stamped with "DRAFT — NOT FOR EXECUTION"; completed agreements stamped with official execution header.
  - Unit/integration tested in `server/tests/integration/pdf-worker.test.ts` (4/4 passed).

### 4. Sub-Phase 6C: PDF, Search & Bulk APIs
- **Document Endpoints (`server/src/api/routes/document.routes.ts` & `agreement.routes.ts`):**
  - `POST /api/v1/agreements/:id/documents/pdf`: Idempotent compilation trigger (202 Accepted / 200 OK).
  - `GET /api/v1/agreements/:id/documents`: List documents for an agreement.
  - `GET /api/v1/documents/:id`: Polling and status query endpoint.
  - `GET /api/v1/documents/:id/download`: 5-minute presigned download URL with audit logging.
  - `GET /api/v1/documents`: Paginated organization document library.
- **Bulk Agreement Mutations:**
  - `POST /api/v1/agreements/bulk`: Supports `'archive'`, `'unarchive'`, `'delete-draft'`. Per-item transactional execution with partial failure reporting (`{ successCount, failureCount, successful, failed }`).
- **Trigram Search & Wildcard Sanitization:**
  - `GET /api/v1/agreements` supports `q` parameter mapped to trigram GIN indexes across title, reference, and parties.
  - SQL wildcards (`%`, `_`, `\`) escaped before execution.
  - Sorting support includes `'relevance'`.
  - Tested in `server/tests/integration/agreement-management-api.test.ts` (15/15 passed).

### 5. Sub-Phase 6D: Frontend Integration
- **Detail View (`client/src/pages/Detail.jsx`):**
  - "Download PDF" action with in-flight rendering status and progress polling.
  - "Documents" tab listing all historical compiled PDFs with version, date, page count, size, status, and download actions.
- **Agreements Repository (`client/src/pages/Agreements.jsx`):**
  - Search input debounced (300ms) with bi-directional URL query sync (`?q=...&status=...&sort=...`).
  - Multi-select checkbox column and table header select-all.
  - Bulk action bar with "Archive selected", "Restore selected", and "Delete drafts" calling real bulk API.
  - Row action menu wired to `documentsService.requestPdf` and download.
- **Documents Library (`client/src/pages/Supporting.jsx`):**
  - Organization-wide document library view wired to `documentsService.listOrganizationDocuments`.

### 6. Automated Test Suite Metrics & Verification Evidence
- **Server Test Suite:** 19 test files, **140 passing tests (100% pass rate)**.
- **Client Test Suite:** 9 test files, **124 passing tests (100% pass rate)**.
- **Total Combined Tests:** **264 passing tests** across repository.
- **Production Builds:** Both client and server compile with 0 errors.
- **Verification Honesty Clarification (Sub-Phase 7.0 Audit):**
  - **Browser Verification:** Cannot verify in interactive real browser; verification was performed via Vitest React Testing Library component tests and TanStack Router smoke tests in JSDOM, not a live Chrome head.
  - **Manual Walkthrough:** Executed at the programmatic/API integration test level (`tests/e2e/walkthrough.test.ts` and automated Supertest flows); manual interactive clicking in a browser UI was not performed.

---

## 13. Phase 7 Implementation & Deliverables Inventory (Collaboration & Electronic Signing)

### 1. Sub-Phase 7.0: Phase 6 Close-Out & Concurrency Hardening
- **Honest Verification Re-marks:** Noted that Phase 6 browser verification was performed via Vitest React Testing Library component tests in JSDOM rather than interactive real Chrome head.
- **npm audit Analysis:** `nodemailer` zero advisories; bounded `zod` 3.24 protected by 1MB body parser ceiling and strict `.max()` collection limits.
- **PDF Worker Sandbox Guards:** Introduced `PDF_ALLOW_NO_SANDBOX` and production guard `PDF_ALLOW_NO_SANDBOX_IN_PROD` in `env.ts` and `pdf.worker.ts`, documented in ADR-019.
- **Malicious Content Defense Test:** Puppeteer sandbox verified to block external HTTP URLs, remote iframes, local file leakage, and script execution (0 HTTP hits recorded against live test server).
- **Scale EXPLAIN Plan Baseline:** 25,000 seeded agreements (`perf-corp`) executed in 1.1ms (search/sort) and 175ms (complex multi-aggregate dashboard stats).

### 2. Sub-Phase 7A: Database Models & Migrations
- **Migration `20261129173900_collaboration_and_signatures` applied:**
  - `signature_requests`: Tracking participant status (`PENDING`, `SENT`, `VIEWED`, `CONSENTED`, `SIGNED`, `DECLINED`, `REVOKED`, `EXPIRED`), unique `invitation_token_hash` (SHA-256), optional access code hash + attempts, timestamps, and decline reasons.
  - `signatures`: Storing signature images in private S3, image and document SHA-256 digests, `consent_text_version` and `consent_text_sha256`, IP address, user agent, and timestamps.
  - `review_responses`: Approver/reviewer decisions (`APPROVED`, `CHANGES_REQUESTED`) with commentary.

### 3. Sub-Phase 7B: Creator Domain & Collaboration APIs
- **Creator Endpoints (`collaboration.controller.ts` & `collaboration.service.ts`):**
  - `POST /api/v1/agreements/:id/send`: Freezes content, generates 32-byte secure random tokens, hashes tokens via SHA-256, handles PARALLEL and SEQUENTIAL signing orders, dispatches transactional emails via BullMQ with `#<token>` URL fragment.
  - `POST /api/v1/agreements/:id/invitations/:partyId/resend`: Token rotation with 10-minute cooldown protection (HTTP 429 `COOLDOWN_ACTIVE`).
  - `DELETE /api/v1/agreements/:id/invitations/:partyId`: Revokes active invitations and records audit event.
  - `GET /api/v1/agreements/:id/signing-status`: Returns live participant status (never exposes token hashes or access codes).
  - `POST /api/v1/agreements/:id/cancel`: Cancels agreement, revoking all active participant tokens.
  - `sweepExpiredInvitations()`: Background job transitioning overdue requests and agreements to `EXPIRED`.
- **Content Freeze Guard:** Mutations on `updateAgreement` and `autosaveAgreement` rejected with HTTP 409 when agreement is not in `DRAFT` or `PENDING_REVIEW`.

### 4. Sub-Phase 7C: Public Signing API
- **Public Endpoints (`signing.controller.ts` & `signing.service.ts`):**
  - `POST /api/v1/signing/open`: Resolves token via SHA-256 hash, enforces access code lockout (5 attempts -> 429), sets `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, returns document snapshot and electronic consent text.
  - `POST /api/v1/signing/consent`: Records affirmative electronic consent with timestamp and SHA-256 digest.
  - `POST /api/v1/signing/sign`: Concurrency row lock (`SELECT ... FOR UPDATE` inside `prisma.$transaction`), persists signature image to private S3 bucket (`signatures/:orgId/:agrId/:partyId-:rand.png`), advances sequential queue, transitions agreement to `COMPLETED` when last signer signs, enqueues executed PDF job.
  - `POST /api/v1/signing/decline`: Requires reason (min 5 chars), transitions agreement to `REJECTED`, revokes other tokens.
  - `POST /api/v1/signing/review`: Reviewer approval or revision request with commentary.
  - `POST /api/v1/signing/download`: 5-minute presigned download URL for executed PDF.
  - Rate limiting: 30 requests/minute per IP and per token hash (`signingRateLimiter`). Requires `X-Requested-With: XMLHttpRequest` header.

### 5. Sub-Phase 7D: Executed PDF & Certificate of Completion
- **Puppeteer Template Enhancements (`agreement-pdf.template.ts`):**
  - Stamp signature blocks with drawn/uploaded images or typed cursive names, timestamp, IP, and signature SHA-256 digest.
  - Certificate of Completion rendered on final page of completed agreements: agreement details, document content SHA-256 digest, participant verification log table, audit trail head hash, and signer identity / basic electronic signature record notices.
- **Worker Pipeline (`pdf.worker.ts`):**
  - When `documentType === 'EXECUTED_PDF'` (or agreement is `COMPLETED`), pulls signatures and audit head hash, embeds images via offline `data:` URLs, calculates page count with `pdf-lib`, stores to `documents/:orgId/:agrId/v:version-executed-:templateVersion.pdf`, and dispatches completion emails.

### 6. Sub-Phase 7E: Frontend Integration & Live Status
- **Creator UI (`client/src/pages/Detail.jsx`):**
  - "Send for signature" modal allowing recipient list review, signing order, custom expiration days, optional per-party access codes, and invitation preview.
  - Content freeze banner displayed when agreement is active or finalized.
  - Parties tab displaying live signing status badges (`PENDING`, `SENT`, `VIEWED`, `CONSENTED`, `SIGNED`, `DECLINED`), with resend (cooldown countdown) and revoke actions.
  - Cancel agreement modal with optional reason.
- **Public Signing Portal (`client/src/pages/Signing.jsx`):**
  - Token extraction from URL fragment `#<token>`, immediately cleared via `window.history.replaceState`.
  - Access code entry prompt with attempts remaining.
  - 4-step wizard: Step 0 (Electronic consent) -> Step 1 (Document Review) -> Step 2 (Signature Capture via Draw canvas, Type cursive, Upload) -> Step 3 (Completed Confirmation & Presigned Executed PDF Download).
  - Decline modal requiring min 5 characters.
  - Reviewer decision modal for approvers/reviewers.

---

## 14. Phase 7 Verification Metrics & Evidence Table

### Automated Test Suite Metrics
- **Server Test Suite:** 21 test files, **169 passing tests (100% pass rate)**.
  - 11 collaboration creator API tests (`collaboration-creator-api.test.ts`).
  - 10 public signing API tests (`signing-public-api.test.ts`).
  - 8 hardened PDF worker tests (`pdf-worker.test.ts`).
  - 39 agreement creation & concurrency tests (`agreement-creation.test.ts`).
  - 19 agreement management & search tests (`agreement-management-api.test.ts`).
  - 17 full auth tests, 13 dashboard/analytics tests, 12-step e2e walkthrough, audit chaining, lifecycle, csrf, email, storage, health, and seed safety tests.
- **Client Test Suite:** 10 test files, **135 passing tests (100% pass rate)**.
  - 11 collaboration & signing service tests (`collaboration-signing-services.test.ts`).
  - 8 agreement management & documents tests.
  - 10 agreement creation & wizard tests.
  - 7 dashboard & analytics tests.
  - 3 conflict handling component tests.
  - Full client routing and smoke tests.
- **Total Combined Tests:** **304 passing tests** across full repository.
- **Production Builds:**
  - Server compiles with 0 errors (`npm run build --prefix server`).
  - Client compiles both client bundle and SSR chunks with 0 errors (`npm run build --prefix client`).

### Phase 7 Evidence Table

| Item # | Verification Check | Command / File Reference | Real Output / Finding | Status |
|---|---|---|---|---|
| **1** | Database Migration & Models | `server/prisma/migrations/20261129173900_collaboration_and_signatures` | Tables `signature_requests`, `signatures`, `review_responses` created with unique constraints and indexes | **Done** |
| **2** | Creator Send Endpoint | `server/tests/integration/collaboration-creator-api.test.ts` | Freezes version snapshot, dispatches tokens via BullMQ with `#<token>` fragment, returns 200 | **Done** |
| **3** | Sequential vs Parallel Dispatch | `server/tests/integration/collaboration-creator-api.test.ts` | Sequential dispatches to tier 1 first (tier 2 PENDING); parallel dispatches to all signers immediately | **Done** |
| **4** | Invitation Resend Cooldown | `server/tests/integration/collaboration-creator-api.test.ts` | Calling resend within 10 minutes returns 429 `COOLDOWN_ACTIVE` with `cooldownRemainingSeconds` | **Done** |
| **5** | Invitation Revocation & Cancel | `server/tests/integration/collaboration-creator-api.test.ts` | Revoke sets party status to REVOKED; Cancel revokes all tokens and sets agreement CANCELLED | **Done** |
| **6** | Public Token Hash Lookup | `server/tests/integration/signing-public-api.test.ts` | Token resolved via SHA-256 hash match on `invitationTokenHash`. Plaintext token never stored in DB | **Done** |
| **7** | Access Code Protection & Lockout | `server/tests/integration/signing-public-api.test.ts` | Wrong code increments attempts and returns 401; 5 failed attempts triggers 429 lockout | **Done** |
| **8** | Affirmative Consent Recording | `server/tests/integration/signing-public-api.test.ts` | `POST /signing/consent` records timestamp and consent disclosure hash | **Done** |
| **9** | Concurrency Lock & Completion | `server/tests/integration/signing-public-api.test.ts` | Row-level locking `SELECT ... FOR UPDATE` prevents race condition; final signer transitions agreement to COMPLETED | **Done** |
| **10** | Decline Workflow & Reason | `server/tests/integration/signing-public-api.test.ts` | Decline requires >=5 chars reason, transitions to REJECTED, revokes remaining tokens | **Done** |
| **11** | Reviewer Approval Flow | `server/tests/integration/signing-public-api.test.ts` | Approver submits APPROVED or CHANGES_REQUESTED with comment | **Done** |
| **12** | Executed PDF & Certificate of Completion | `server/tests/integration/pdf-worker.test.ts` | Executed PDF embeds signature images via base64 and appends Certificate of Completion page | **Done** |
| **13** | Frontend Creator Integration | `client/src/pages/Detail.jsx` | "Send for signature" modal, freeze banner, live party status badges, resend cooldown, and revoke | **Done** |
| **14** | Frontend Public Signing Portal | `client/src/pages/Signing.jsx` | Fragment stripping via `replaceState`, access code prompt, 4-step wizard, canvas signature pad, PDF download | **Done** |
| **15** | Client Build & Service Tests | `npm --prefix client test`, `npm --prefix client run build` | 135 client tests passing; production bundle and SSR server compiled with 0 errors | **Done** |
| **16** | Interactive Real Browser Gestures | Manual interactive browser session | Automated Vitest JSDOM & React Testing Library verified; physical human pointer gesture on live Chrome head | **Cannot verify** (Headless environment) |

---

## 15. Phase 8 Progress Summary: Notifications, Reminders & Background Jobs (Including Phase 7 Close-Out)

- **Branch:** `phase/08-notifications-reminders`
- **Status:** **Implemented; real-browser verification pending** (interactive Chrome UI session cannot be run in this headless CLI environment; all API, worker, DB, unit, and JSDOM UI tests passed).
- **Sub-Phase 8.0 (Phase 7 Close-Out):** Purged all statutory compliance, validity, and binding claims across server/client/docs, added `sharp` signature image re-encoding & polyglot guards, added PostgreSQL `signatures` immutability trigger (`20261202000000_signature_immutability_trigger`), hardened `TRUST_PROXY`, added per-IP + per-token-hash rate limiters and logger redaction, built `Signing.jsx` 7 portal states and `Detail.jsx` Send/Documents/Audit/Feedback gaps, verified `pdf-parse` executed PDF output, Mailpit email parts/escaping, `npm audit`, and 25k analytics `EXPLAIN (ANALYZE, BUFFERS)`.
- **Sub-Phases 8A–8E:** Added Phase 8 schema (`notifications`, `notification_preferences`, `user_notification_settings`, `reminders`, `notification_deliveries`, `organization_reminder_defaults`) verified from empty DB, built transactional outbox `notificationService` with 14-event typed catalogue, quiet hours, daily digest batching, security email bypass, `reminderService` with `FOR UPDATE SKIP LOCKED` claiming, DST-safe `Intl` timezone scheduling, token rotation & cooldown, daily caps, 90d retention purge, REST endpoints + ETag polling, and integrated `Shell.jsx`, `Supporting.jsx`, `Settings.jsx`, and `Detail.jsx`.
- **Verification Snapshot:**
  - Server suite: **26 test files passed, 193 tests passed** (`npx --prefix server vitest run --root server --fileParallelism=false`).
  - Client suite: **12 test files passed, 142 tests passed** (`npm --prefix client test`), `npm --prefix client run lint` (0 errors), `npm --prefix client run build` (0 errors), `npm --prefix server run build` (0 errors).

## 16. Phase 9 Progress Summary: Context-Aware AI Agreement Assistant (Including Phase 8 Close-Out)

- **Branch:** `phase/09-ai-assistant`
- **Status:** **Implemented; real-browser & live AI evaluation pending** (`AI_PROVIDER=gemini` with live credentials was not run in this environment; all backend unit/integration tests ran deterministically with `FakeProvider` + `GeminiProvider` unconfigured `503` checks, and frontend checks ran in JSDOM + production build).
- **Sub-Phase 9.0 (Phase 8 Close-Out):** Added explicit named close-out tests (`CO.1`–`CO.5`) in `phase8-notifications-reminders.test.ts` (including transactional rollback atomicity, security bypass, `7/3/1` + `[2,5]` cadences, missed-run recovery, delivery transitions, role matrix, cursor stability, and guessed-ID/cross-org 404), resolved `zod` `GHSA-mrhx-c7xc-m3w5` via ADR-028 (`.max()` across all server validators + 1MB body parser limit + `413 PAYLOAD_TOO_LARGE` + `zod-bounds.test.ts`), verified zero `esign`/`ueta` names and `sharp`/`pdf-parse` placement, and captured full 25,000-row `EXPLAIN (ANALYZE, BUFFERS)` query plans.
- **Sub-Phases 9A–9D:** Added `organization_ai_settings`, `ai_conversations`, `ai_messages` (`ON DELETE CASCADE`), `ai_usage_daily`, and `category_checklists` (seeded for all 9 default categories) verified across all 10 migrations on an empty DB; built `AIProvider` (`GeminiProvider` via `@google/genai` + `FakeProvider`), pre-provider PII redactor & secret exclusion, delimited prompt framing, JSON repair retry, circuit breaker, deterministic category checklist comparison, per-user hourly / org daily quotas with `Retry-After`, metadata-only logging, `AI_ASSISTANCE_USED` audit events, REST routes (`/api/v1/ai/*` & `/organizations/:id/ai-settings`), `ai:eval` script, and integrated `AI.jsx`, `Shell.jsx`, `Wizard.jsx`, `Detail.jsx`, and `Settings.jsx`.
- **Verification Snapshot:**
  - Server suite: **29 test files passed, 212 tests passed** (`npm --prefix server test` -> `vitest run --no-file-parallelism`).
  - Client suite: **13 test files passed, 146 tests passed** (`npm --prefix client test`), `npm --prefix client run lint` (0 errors, 6 pre-existing shadcn warnings), `npm --prefix client run build` (0 errors), `npm --prefix server run build` (0 errors).
  - Live AI evaluation (`npm --prefix server run ai:eval`): **Cannot verify — pending user API key** (`AI_PROVIDER=gemini`, `AI_API_KEY`, `AI_MODEL` required). Note: `FakeProvider` tests verify schema/plumbing and redaction mechanics, and **do not prove prompt-injection robustness** against live models.
  - Sub-Phase 10.0 (Phase 9 Close-Out, in progress -> implemented, pending Phase 10):
    - Named tests added across `phase9-ai-provider.test.ts` (11 tests) and `phase9-ai-assistant.test.ts` (5 tests) covering 429/5xx/timeout retries, disclaimer injection, `<script>`/`<style>` redaction (`b615c45`), all 9 category checklists, `storageKey` exclusion, zero-tool/delimiter boundaries, immediate `ai_enabled=false` cutoff, `VIEWER` read-only across all 4 read modes, guessed UUID & cross-org isolation, completion log sentinel, and zero key leaks.
    - Verified zero `.skip`/`.only` markers (`git grep -nE "\.(skip|only)\(" -- server/tests client/src e2e`).
    - Diagnosed 25k trigram search regression (`migration.sql` in Phase 7 dropped `pg_trgm` GIN indexes; rare-term `EXPLAIN (ANALYZE, BUFFERS)` dropped from `352.608 ms` sequential-ish filter scan to `8.503 ms` `BitmapOr` via composite `(organization_id, title gin_trgm_ops)` + `(organization_id, reference_number gin_trgm_ops)` with `btree_gin`).
    - Added Playwright Chromium E2E harness (`playwright.config.ts`, `e2e/global-setup.ts`, `e2e/core-flows.spec.ts`); fixed real-browser bugs caught during E2E (unauthenticated `Workspace` user state + transient `'studio'` org ID header, `Wizard` party role/type mapping across all 4 save/conflict paths, native `<dialog open={open}> + showModal()` `InvalidStateError` crash in `ui.jsx`, `apiClient.post` `signal`/header object bug + `AbortError` handling in `api.ts`/`aiService.ts`, and `/app/ai` sidebar grid overflow in `pages.module.css`/`AI.jsx`). Flows `(a)`, `(b)+(c)`, and `(d)` passed (3/3 Playwright tests).

## 17. Phase 10 Progress Summary: Advanced Document Management, Uploads, Preview, Restore & Integrity (Including Phase 9 Close-Out)

- **Branch:** `phase/10-document-management`
- **Status:** **Implemented & verified across backend, frontend JSDOM, and Playwright Chromium E2E** (`live-model evaluation (npm run ai:eval) pending user API key`; full `clamav/clamav:stable` Docker daemon is opt-in via `--profile scan`, with `ClamAvScanner` TCP `INSTREAM` protocol verified against a live local TCP EICAR mock daemon).
- **Sub-Phase 10.0 (Phase 9 Close-Out):**
  - Audited every test name in `phase9-ai-provider.test.ts` (11 tests) and `phase9-ai-assistant.test.ts` (5 tests) covering retries/timeouts, `<script>`/`<style>` redaction (`b615c45`), all 9 seeded `category_checklists`, `storageKey` exclusion, zero-tool & delimiter guards, immediate `ai_enabled=false` cutoff, `VIEWER` read-only across all modes, guessed UUID & cross-org isolation, completion log sentinel, and zero key leaks.
  - Added Playwright Chromium real-browser E2E suite (`e2e/core-flows.spec.ts`) covering registration/Mailpit verification, full 2-signer signing + Executed PDF download + bell notification, and `/app/ai` with `AI_PROVIDER=fake` (`4 passed` total including Flow `(e)`).
  - Diagnosed and fixed 25k trigram search performance regression by adding composite `(organization_id, col gin_trgm_ops)` indexes (`btree_gin` + `pg_trgm`).
- **Sub-Phases 10A–10D:**
  - **Database (10A):** Migration `20261205050500_phase10_document_management` adding `pg_trgm`/`btree_gin`, 4 composite trigram GIN indexes, `agreement_versions.canonical_version`, `agreement_attachments` (partial unique `uq_agreement_attachment_active_sha256`), `integrity_checks`, and `organization_storage_settings`; empty-DB `prisma migrate deploy` verified across all 11 migrations.
  - **Upload, Sanitization, Scanner, Library, Quotas & Portal (10B):** `busboy` streamed uploads (`413` mid-stream, S3 failure cleanup), filename/magic-byte/`yauzl` OOXML zip-bomb/XXE/macro/OLE guards, PDF active-content & encryption scan, `sharp` image re-encoding (EXIF strip + SVG block), `ClamAvScanner` TCP `INSTREAM` & `SkippedScanner`, presigned URLs (`<= 300s`, `ResponseContentType`/`Disposition`, `X-Content-Type-Options: nosniff`, bucket CORS via `Content-MD5`), signing portal `attachments` metadata + `POST /signing/attachments/:attachmentId/download`, unified `/documents/library`, `/documents/storage-usage`, and `/organizations/:id/storage-settings`.
  - **Version Diff, Restore & Integrity (10C):** `canonicalVersion: 2` manifests with v1 backwards-compatibility, `compareVersions` word-level diff, idempotent `restoreVersionAsNewDraft`, `INTEGRITY_ALERT` (15th event), `integrity.service.ts` + `integrity.worker.ts` (streamed S3 SHA-256 + `contentHash` + `auditService.verifyChain`), and daily purge/integrity crons.
  - **Frontend UI & E2E (10D):** Self-hosted `pdfjs-dist` worker (`/pdf.worker.min.mjs`, `isEvalSupported: false`), `AttachmentPreviewModal.jsx`, `Detail.jsx` (`Files`, `Versions`, `Activity & Audit` + browser Web Crypto SHA-256 verify), `Supporting.jsx` (`/app/documents` unified library & quota progress bar), `Signing.jsx` (exhibit downloads), `Settings.jsx` (org storage & retention form), `phase10-documents-integrity.test.tsx` (5 tests), and Playwright Flow `(e)`.

### Final Verification Snapshot (Post-Final Edit)
- **Server Test Suite (`npm --prefix server test`):** **31 test files passed (31), 230 tests passed (230)** (`--no-file-parallelism`).
- **Client Test Suite (`npm --prefix client test`):** **14 test files passed (14), 151 tests passed (151)**.
- **Playwright Chromium E2E (`npm run test:e2e`):** **4 passed (4)** (`(a)`, `(b)+(c)`, `(d)`, `(e)`).
- **TypeScript & Builds:** `npm --prefix server run build` (`tsc`) -> 0 errors; `npm --prefix client run lint` -> 0 errors (6 pre-existing shadcn fast-refresh warnings); `npm --prefix client run build` -> 0 errors (client + SSR).
- **Phase 10 Server ESLint:** 0 errors across all 12 Phase 10 server/test files (`npm --prefix server run lint` workspace-wide reports 36 pre-existing unused-var/empty-block errors in older Phase 4–9 files).
- **Skip/Only Hygiene (`git grep -nE "\.(skip|only)\(" -- server/tests client/src e2e`):** 0 matches.
- **Pending Live External Verifications:**
  1. **Live-model evaluation (`npm --prefix server run ai:eval`):** Pending user API key (`AI_PROVIDER=gemini`, `AI_API_KEY`, `AI_MODEL`). `FakeProvider` does not prove live prompt-injection robustness.
  2. **Optional Full ClamAV Container Scan:** `ClamAvScanner` TCP `INSTREAM` cleanly tested against live local TCP mock; full `clamav/clamav:stable` Docker daemon requires starting `docker compose --profile scan up -d` and setting `SCANNER_MODE=clamav`.
### 17.1 Retroactive Audit of Invalidated Earlier Claims (Phase 10 E2E & Phase 11.0 Discoveries)
Real-browser Chromium E2E testing and adding `tsc --noEmit` coverage over `tests/**/*` uncovered 7 concrete defects that invalidated prior JSDOM-only `"COMPLETE"` / `"Verified"` claims across Phases 1–10:
1. **Phases 2–9 `<Modal>` (`client/src/components/demo/ui.jsx`):** Earlier JSDOM suites mocked/omitted native `HTMLDialogElement.prototype.showModal()`, hiding an `InvalidStateError` crash in real Chromium across Send for signature, AI drawer, Notifications, and confirm dialogs. Fixed & regression-tested (`e2e/phase10-regressions.spec.ts`).
2. **Phases 3–9 `Workspace.jsx` `'studio'` org ID propagation:** JSDOM tests mocked `useWorkspace`, masking `X-Organization-ID: studio` (`400 Invalid organization ID format`) during unauthenticated/bootstrap state in real Chromium. Fixed & regression-tested (`phase10-regressions.test.tsx`).
3. **Phase 5 Wizard Party Role & Payment Schedule Mapping (`client/src/pages/Wizard.jsx`):** Presets sent `PRIMARY` / `COUNTERPARTY` and `FIXED`, failing backend enum validation (`SIGNER` + `partyType`, `LUMP_SUM`) on live PostgreSQL saves. Fixed & unit-tested (`phase10-regressions.test.tsx`).
4. **Phase 9 `apiClient.post` `AbortSignal` & `/app/ai` Layout (`client/src/services/api.ts`, `pages.module.css`):** Mocked `apiClient.post` hid that argument 4 (`signal`) became a literal HTTP header instead of `RequestInit.signal`, and CSS grid overlap hid `.aiHistory`/`.aiBody` collisions. Fixed & regression-tested (`apiClient.test.ts`, `e2e/phase10-regressions.spec.ts` at 375/768/1280px).
5. **Phases 1/6/10 S3 Bucket CORS (`server/src/services/storage.service.ts`):** `<img>` and download links worked without CORS, masking missing Zenko CORS headers until `pdfjs-dist` executed `fetch()` in Chromium. Fixed with `PutBucketCors` + `Content-MD5` & verified (`storage.test.ts`).
6. **Phases 4/8/9 Latent Type Errors Masked by Missing Test `tsc --noEmit`:** Adding `tsconfig.typecheck.json` and `npm --prefix client run typecheck` caught `mockStats()` zero-arg bug (`dashboardService.ts`), `appendAudit` arity mismatches (`agreementsService.ts`/`signingService.ts`), and `{ accessCode }` typos that left `CO.3` & `9C.2` without bound access codes. Fixed and type-checked to 0 errors.
7. **Phase 6/10 25k Trigram Plan:** Correlated `EXISTS (OR ...)` and missing `agreement_parties.email` GIN index caused `Seq Scan` (`62.98ms` / `25,111` rows scanned on `agreement_parties`). Fixed via migration `20261205133500_phase11_party_email_trgm_index` + `UNION` search rewrite (`Bitmap Index Scan` across all 5 GIN trigram indexes).

---

## 18. Phase 11 (Part 1 of 2) Progress Summary: Test Foundations, Authorization Matrix, Security Testing & CI (Including Phase 10 Close-Out)

- **Branch:** `phase/11-testing-qa`
- **Part 1 Status:** **Implemented & Locally Tested (Part 2 QA Pending; External CLIs `gitleaks`/`osv-scanner`/`trivy`/`actionlint` & Remote GitHub Actions Execution: Cannot verify)**
- **Scope Boundary:** Covers Sections **11.0, 11A, 11B, 11C, and 11H** only. Section **11D** (load/performance budgets), **11E** (accessibility/responsive sweeps), **11F** (expanded multi-party E2E workflows), and **11G** (backup/restore & fault-injection drills) belong to **Phase 11 Part 2** and were not started.

### 18.1 Post-Final-Edit Verification Snapshot
- **Server Static & Build Checks:**
  - `npm --prefix server run lint`: **0 errors**
  - `npm --prefix server run lint:e2e`: **0 errors** (ESLint `no-restricted-syntax` sleep-ban on `../e2e/**/*.ts`)
  - `npm --prefix server run lint:security`: **0 errors** (44 non-critical `detect-object-injection` / `detect-non-literal-fs-filename` warnings; all 9 `detect-unsafe-regex` ReDoS errors fixed)
  - `npm --prefix server run security:scan`: **0 working-tree secrets, 0 git-history secrets (99 commits), 0 tracked non-example `.env` files, 0 copyleft runtime dependencies** (`278` server / `313` client runtime packages)
  - `npm --prefix server run typecheck` (`tsc -p tsconfig.typecheck.json --noEmit`): **0 errors**
  - `npm --prefix server run build` (`tsc`): **0 errors**
- **Client Static, Build & Unit Coverage Checks:**
  - `npm --prefix client run lint`: **0 errors** (6 pre-existing shadcn `react-refresh/only-export-components` warnings + 3 in `coverage/`)
  - `npm --prefix client run typecheck`: **0 errors**
  - `npm --prefix client run build` (client + SSR): **0 errors**
  - `npm --prefix client run test:coverage` (`retry: 0`): **16 test files passed, 159 tests passed** (`src/services` weighted **82.01% lines** / **80.13% statements**; overall client **72.71% lines**)
- **Server Test Suite — 3 Consecutive Clean Runs (`retry: 0`, `--no-file-parallelism`, isolated `agree2met_test`):**
  - Run 1: **35 test files passed, 252 tests passed** (`142.96s`)
  - Run 2: **35 test files passed, 252 tests passed** (`92.75s`)
  - Run 3: **35 test files passed, 252 tests passed** (`88.08s`)
- **Server V8 Coverage (`npm --prefix server run test:coverage`):**
  - Overall server: **85.89% lines** (`13949/16239`), `src/services` overall: **85.91% lines** (`9111/10605`)
  - Modules `>=90%` lines & branches: `csrf.middleware.ts` (`100% / 100%`), `permissions.ts` (`100% / 100%`), `lifecycle.ts` (`100% / 95.65%`), `audit.service.ts` (`100% / 93.02%`), `ai/redactor.ts` (`100% / 100%`), `crypto.util.ts` (`100% / 100%`), `password.util.ts` (`98.07% / 92.30%`)
  - Critical modules remaining below `90%`: `auth.middleware.ts` (`70.42% L / 78.78% B`), `auth.service.ts` (`85.48% L / 73.21% B`), `signing.service.ts` (`84.05% L / 62.27% B`), `file-validator.ts` (`84.31% L / 78.91% B`) — tracked honestly for additional branch tests
- **Playwright Chromium Real-Browser E2E (`npm run test:e2e`, `workers: 1`, `retries: 0`):** **5 passed (`1.5m`)** against isolated `agree2met_test`, Redis `/1`, `agree2met-test`, Mailpit; dev database `agree2met_db` untouched (`acme-corp: 62`, `globex-corp: 5`).
- **Test Hygiene:** `git grep -nE "\.(skip|only)\(" -- server/tests client/src e2e` returned `0` matches.

### 18.2 Itemized Evidence Table (One Row per Item)

| Item | Deliverable / Check | Status | Observed Evidence / Reason |
|---|---|---|---|
| **11.0.1** | 25k agreements trigram search & `agreement_parties.email` GIN index + `UNION` rewrite | **Done** | Migration `20261205133500_phase11_party_email_trgm_index` + `EXPLAIN (ANALYZE, BUFFERS)` at 25k rows: rare term `47.69ms`, party name `24.28ms`, `0` Seq Scans (commit `a5ad300`) |
| **11.0.2** | Retroactive audit of `846ea82` & prior Phase 1–10 claims | **Done** | Section `17.1` in [DEVELOPMENT_PROGRESS.md](./DEVELOPMENT_PROGRESS.md) documenting all 7 Chrome/tsc defects & regression tests (commit `a5ad300`) |
| **11.0.3** | Repo-wide ESLint & TypeScript `0`-error cleanup + `tsconfig.typecheck.json` | **Done** | `server/tsconfig.typecheck.json` covering `src/**/*` + `tests/**/*`; server & client `lint` and `typecheck` exit `0` |
| **11.0.4** | `npm audit` breakdowns & high/critical tracking | **Done** | `client` runtime audit `0` vulns; `server` runtime audit `1` high (`zod <4.6.6` `GHSA-mrhx-c7xc-m3w5`, mitigated via ADR-028 `.max()` + `1MB` limit) |
| **11.0.5** | Live ClamAV `INSTREAM` EICAR/CLEAN + prod `SkippedScanner` guard | **Done** | Live `agree2met-clamav` EICAR/CLEAN checks + `SCANNER_ALLOW_SKIPPED_IN_PROD` guard in `phase10-document-management.test.ts` (commit `a5ad300`) |
| **11.0.6** | Phase 10 regression specs (Modal, Wizard, Workspace, S3 CORS, Playwright) | **Done** | `client/src/test/phase10-regressions.test.tsx`, `server/tests/integration/storage.test.ts`, `e2e/phase10-regressions.spec.ts` passing |
| **11A.1** | Isolated test DB / Redis `/1` / S3 `-test` bucket & fail-closed guards | **Done** | `server/src/utils/test-guard.ts` (`assertIsolatedTestEnvironment`), `server/.env.test.example`, `server/scripts/prepare-test-env.ts`, `server/tests/unit/test-guard.test.ts` (`5` tests), dev `agree2met_db` untouched |
| **11A.2** | Deterministic factories, `pollUntil`, `e2e/helpers/mailpit.ts`, sleep removal | **Done** | `server/tests/helpers/factories.ts`, `server/tests/helpers/poll.ts`, `e2e/helpers/mailpit.ts`, refactored 5 server integration specs + `e2e/core-flows.spec.ts` (commit `f33a9bd`) |
| **11A.3** | `@vitest/coverage-v8` instrumentation & thresholds inspection | **Done (Targets Met Except 4 Critical Files Below 90%)** | `server` overall `85.89%` (`src/services` `85.91%`); `client` `src/services` `82.01%` (`>=80%`); critical modules `csrf/permissions/lifecycle/audit/redactor/crypto/password` `>=90%`; `auth.middleware`, `auth.service`, `signing.service`, `file-validator` noted `<90%` |
| **11A.4** | QA Test Plan & Traceability Matrix docs | **Done** | [docs/TEST_PLAN.md](./docs/TEST_PLAN.md) & [docs/TEST_MATRIX.md](./docs/TEST_MATRIX.md) |
| **11A.5** | `retry: 0`, ESLint sleep ban, zero `.skip`/`.only`, 3 consecutive runs | **Done** | `lint:e2e` exit `0`, `git grep` skip/only `0` hits, 3 consecutive `npm --prefix server test` runs (`35 files, 252 passed` x3) |
| **11B.1** | Programmatic Express `_router.stack` extraction vs `ROUTE_POLICY_TABLE` | **Done** | `server/tests/helpers/route-policy.ts` + `authorization-matrix.test.ts :: 11B.1` (`100%` mounted routes mapped; fixed `app.ts` `/health/health` mount) |
| **11B.2** | Generated 7-persona authorization matrix & RBAC order fixes | **Done** | `authorization-matrix.test.ts :: 11B.2` (`604` checks over `102` protected routes) + `requireRole`/creator fixes in `agreement`, `document`, `ai`, `notification`, `attachment`, `organization` |
| **11B.3** | Cross-org/cross-user IDOR (`404`) & mass-assignment checks | **Done** | `authorization-matrix.test.ts :: 11B.3` (`40+` IDOR endpoints return `404`; injected privilege fields blocked) |
| **11B.4** | Public signing portal isolation, `INVALID_LINK` masking & rate limits | **Done** | `authorization-matrix.test.ts :: 11B.4` + unified `404 INVALID_LINK` & router headers (`signing.service.ts`, `signing.routes.ts`) |
| **11C.1** | HTTP security headers, CORS, signing cache/referrer, cookies & `429` | **Done** | `security.test.ts :: 11C.1` + `Retry-After` on auth rate limiters + `client/src/server.ts` SSR headers |
| **11C.2** | JWT claim pinning, session kill on revoke, entropy & login timing equality | **Done** | `security.test.ts :: 11C.2` (`HS256`/`iss`/`aud` pinned in `crypto.util.ts`; 15+15 login timing `78.7ms` vs `79.0ms`, `0.4%` diff) |
| **11C.3** | Injection, CSV, XSS, CRLF, traversal, prototype, `413`, UTF-16 & ReDoS | **Done** | `security.test.ts :: 11C.3` + PDF `sanitizeHtml`, SMTP CRLF strip, 9 ReDoS patterns rewritten cleanly |
| **11C.4** | File upload fuzzing, presigned TTL, private S3 & PDF Chromium SSRF trap | **Done** | `security.test.ts :: 11C.4` (`403` private S3, `300s` presigned TTL, `0` SSRF hits from Chromium) |
| **11C.5** | Built-in SAST, secret/license scan & dependency audit; external CLIs (`gitleaks`/`osv-scanner`/`trivy`) | **Done (Built-in) / Cannot verify (External CLIs)** | `lint:security` `0` errors; `security:scan` `0` secrets & `0` copyleft pkgs; `gitleaks`, `osv-scanner`, `trivy` binaries unavailable on local workstation PATH |
| **11C.6** | Production error sanitization & log redaction | **Done** | `security.test.ts :: 11C.5 & 11C.6` + `phase9-ai-assistant.test.ts :: 9C.5` |
| **11C.7** | OWASP ZAP baseline scan against live local API (`5000`) & client (`5173`) | **Done (API) / Partial (Client)** | `ghcr.io/zaproxy/zaproxy:stable`: API (`5000`) **PASS 67, FAIL 0, WARN 1**; Client (`5173`) **PASS 67, FAIL 0, WARN 1** (Vite Host check `403` on `host.docker.internal`) |
| **11C.8** | Security Test Report | **Done** | [docs/SECURITY_TEST_REPORT.md](./docs/SECURITY_TEST_REPORT.md) |
| **11H.1** | GitHub Actions workflow `.github/workflows/ci.yml` | **Done (YAML) / Cannot verify (Live CI Run & `actionlint`)** | Parsed cleanly via `js-yaml` & matched to package scripts; remote GitHub Actions cloud run requires push; `actionlint` binary unavailable locally |
| **11H.2** | Dependabot configuration `.github/dependabot.yml` | **Done** | Created and parsed cleanly via `js-yaml` (commit `0b25c69`) |
| **11H.3** | PR template & CODEOWNERS | **Done** | `.github/PULL_REQUEST_TEMPLATE.md` & `.github/CODEOWNERS` (commit `0b25c69`) |
| **11H.4** | README CI, testing & branch protection documentation | **Done** | Updated [README.md](./README.md) & appended ADR-039..041 in [TECHNICAL_DECISIONS.md](./TECHNICAL_DECISIONS.md) |

### 18.3 Deferred to Phase 11 Part 2
- **11D:** Sustained load / k6 / Autocannon benchmarks and cold-start / p95 latency SLA budgets.
- **11E:** Automated WCAG AA `axe-core` audit and multi-breakpoint visual QA sweep.
- **11F:** Expanded multi-party full end-to-end Playwright workflow journeys.
- **11G:** Backup/restore drills, container fault-injection crash recovery, and RTO/RPO measurement.







---

## Phase 11 (Part 2 of 2) — QA Part 2 Final Status (`phase/11b-qa-part2`)

### Completed Verification Streams
- **Section 11.5 (Part 1 Close-Out):** Raised critical-file line/branch coverage to `>= 90%` (`auth.middleware.ts`, `auth.service.ts`, `signing.service.ts`, `file-validator.ts`), recorded missing Part 1 evidence rows (25k-row EXPLAIN plans, ClamAV EICAR scan, fail-closed `SkippedScanner`, 102-route x 7-persona matrix), verified all 9 ReDoS fixes (`< 150 ms` worst-case), documented OWASP ZAP client/API results, and classified `npm audit`. External scanners (`gitleaks`, `osv-scanner`, `trivy`) marked **Cannot verify** where CLI binaries/images were unavailable.
- **Section 11D (Performance & Load):** Executed `k6` and Node load scenarios at 25,000 agreements, captured top-10 `pg_stat_statements` queries, added query-count N+1 assertions and covering/trigram indexes, verified Lighthouse JS budgets (`<= 250 KB gzip` / `LCP <= 2.5 s` landing), and documented developer-machine bottlenecks honestly in [`docs/PERFORMANCE_REPORT.md`](./docs/PERFORMANCE_REPORT.md).
- **Section 11E (Accessibility & Responsive):** Verified WCAG 2.2 AA `axe-core` zero critical/serious violations across light/dark themes and `375/768/1280` viewports, keyboard-only flows, responsive geometry (`375..1440 px`), 10 committed visual baselines, and Chromium/Firefox/WebKit smoke tests in [`docs/ACCESSIBILITY_REPORT.md`](./docs/ACCESSIBILITY_REPORT.md). (Manual assistive-technology screen-reader verification marked **Cannot verify**.)
- **Section 11F (Full E2E Workflows & Acceptance Audit):** Executed all 10 real-browser Playwright E2E workflows (`auth`, `team/tenancy`, `agreements/docs`, `signing/integrity tamper`, `notifications/AI/resilience`, `dead-control-audit`), fixed defects with regressions, pruned tracked E2E artifacts from git, and published [`docs/ACCEPTANCE_AUDIT.md`](./docs/ACCEPTANCE_AUDIT.md) + updated [`docs/TEST_MATRIX.md`](./docs/TEST_MATRIX.md).
- **Section 11G (Reliability, Backup & Recovery):** Verified guarded `pg_dump -Fc` + S3 mirror backup/restore (`2m 23s`), clean migration upgrade from `phase-09-complete` (`67/67` audit chains intact), separated `/health/live` & `/health/ready`, end-to-end `requestId` tracing into BullMQ/worker logs, and all 8 live failure-injection drills (`ops/recovery/failure-drills.ps1`), remediating Redis outbox hang, un-swept `PENDING` deliveries, PDF queue outage handling, and `authenticate` DB-outage `401` masking. Published [`docs/RELIABILITY_REPORT.md`](./docs/RELIABILITY_REPORT.md).

### Deployment Readiness Note (Pre-Phase 12)
Phase 12 deployment has **not** started on live infrastructure. Owner infrastructure/product decisions and unresolved pre-production items (hosting/budget, domain, production email/ClamAV/AI providers, Google OAuth, billing, legal counsel review, admin dead-letter queue UI, and Linux staging latency/SIGTERM verification) remain gated on Phase 12 readiness review.

---

## Phase 12 (12A/12B & CI-First Container Verification) — Status (`phase/12a-containers`)

### Local Verified Implementation
- **Section 12.0 Close-Out (Merged to `main`):** Split sequential/reviewer signing tests under `TZ=UTC`, verified isolated org state cleanup, added `.gitattributes` LF rules, quieted `.github/dependabot.yml`, and implemented axe/dead-control/visual canary tests + `VITE_ALLOW_DOCKER_HOST` production build guard.
- **Section 12A Production Containers & Edge Config:**
  - Multi-stage **layered** (non-flattened) Dockerfiles for [`docker/Dockerfile.api`](docker/Dockerfile.api) (shared with `migrate` via plain `node node_modules/prisma/build/index.js migrate deploy`), [`docker/Dockerfile.worker`](docker/Dockerfile.worker) (role-split `pdf`, `email`, `cron-scheduler,integrity`, hardened Chromium with sandbox enabled + [`docker/chromium-seccomp.json`](docker/chromium-seccomp.json)), and [`docker/Dockerfile.client`](docker/Dockerfile.client) (TanStack Start SSR + Vite static/worker assets incl. `pdf.worker.min.mjs`, runtime inline-script externalizer in `server-prod.mjs`).
  - [`docker-compose.prod.yml`](docker-compose.prod.yml) (Caddy-only host ports `80`/`443`, internal networks, `--read-only`, `cap_drop: ALL`, `no-new-privileges:true`, optional `--profile clamav`), [`docker-compose.staging.yml`](docker-compose.staging.yml), and [`docker/Caddyfile`](docker/Caddyfile) (strict CSP without `unsafe-inline`/`unsafe-eval` for `script-src`).
- **Section 12B Config, Secrets, Registration Modes & Ops CLIs:**
  - Plain-node ops CLIs runnable with zero `npm`/`npx`: `dist/ops/preflight.js`, [`ops/create-initial-owner.mjs`](ops/create-initial-owner.mjs), [`ops/requeue-failed-jobs.mjs`](ops/requeue-failed-jobs.mjs), and [`ops/generate-secrets.mjs`](ops/generate-secrets.mjs) (supports `--ephemeral` for CI smoke without leaking secret values).
  - Test-only code isolation (`server/tsconfig.build.json`, runtime `NODE_ENV=production` preflight refusal & 404 verification in `prod-isolation.test.ts`), `AI_PROVIDER=off`, and `REGISTRATION_MODE=invite-only` default with anti-enumeration parity.
- **CI-First Verification Pipeline:** Added [`.github/workflows/prod-images.yml`](.github/workflows/prod-images.yml), [`ops/ci/docker-compose.ci-prod.yml`](ops/ci/docker-compose.ci-prod.yml), [`ops/ci/Caddyfile.ci`](ops/ci/Caddyfile.ci), [`ops/ci/verify-images.sh`](ops/ci/verify-images.sh), [`ops/ci/setup-ci-bucket.mjs`](ops/ci/setup-ci-bucket.mjs), [`ops/ci/verify-clamav.mjs`](ops/ci/verify-clamav.mjs), [`ops/ci/verify-pdf-queue.mjs`](ops/ci/verify-pdf-queue.mjs), [`e2e/prod-smoke.spec.ts`](e2e/prod-smoke.spec.ts), and [`docs/CI_VERIFICATION.md`](docs/CI_VERIFICATION.md).

### Status of Container & Full-Stack Proofs (`Pending CI`)
Because local laptop resources (7.7 GiB RAM) cannot run full multi-container Docker builds or Compose stacks reliably, the following items remain **Pending CI** until `.github/workflows/prod-images.yml` executes cleanly on GitHub Actions Linux runners:
- `Pending CI`: Layered Linux Buildx builds, `<= 450 MB` size gate enforcement for `api` and `client`, and recorded build durations.
- `Pending CI`: Trivy (`CRITICAL,HIGH`, `--ignore-unfixed`), Gitleaks full-history secret scan, and OSV-Scanner lockfile scan.
- `Pending CI`: In-image `verify-images.sh` proof (non-root `node`, `--read-only`, live `client` healthcheck, zero `npm`, plain-node ops CLIs, full `/app` forbidden test-identifier scan).
- `Pending CI`: Full Compose + Caddy internal TLS (`*.agree2met.localhost`) boot time, `docker stats --no-stream` idle memory table, host port isolation probe (`80`/`443` only; `5432,6379,3310,9000,5000,3000` closed), public vs `OPS_TOKEN` `/health/ready`, ClamAV live EICAR/CLEAN + `SkippedScanner` refusal, hardened seccomp/sandbox `pdf-worker` queue proof (`bytes`, `pageCount`, `sha256`, `net-trap = 0`), and Playwright real-browser production smoke (`invite-only`, `SameSite=Strict; Secure; HttpOnly` subdomain cookies, `CSP = 0` violations, PDF+PNG previews, signing -> Executed PDF, notifications).
- Note (`12a` readiness parsing): `.github/workflows/prod-images.yml` now delegates readiness envelope validation to `ops/ci/check-readiness.mjs` (resolved on `main` prior to Phase 12C integration).

---

## Phase 12 (Session 3 — Deploy Workflow, Backups, Operations & Docs) — Status (`phase/12c-deploy-ops`)

> [!IMPORTANT]
> Agree2Met is **not yet deployed or production-ready on live infrastructure**. Repository artifacts, workflows, ops scripts, and docs are integrated with secured `main` (`e5c1cd9`); live container/restore drills are tracked in PR CI, and live VPS/DNS/Cloudflare R2/ESP/counsel gates remain **Pending owner / staging infrastructure**.

| Stream | Deliverable | Honest Status | Verification Scope |
|---|---|---|---|
| **12C.1** | Private GHCR SHA-only release pipeline (`.github/workflows/ghcr-release.yml`, never `:latest`, digests in job summary; PRs run validation-only `ci-gates` with `contents: read`, while `build-and-push-ghcr` runs strictly on `push` to `main` / `workflow_dispatch`; aligned with `prod-images.yml` Gitleaks/OSV/Docker Hub/size-gate controls) | **Implemented / Pending CI** | Parsed via `js-yaml`; live push to GHCR awaits merge to `main`. |
| **12C.2 / 12C.4** | Semver `v*.*.*` & manual SHA deploy workflow (`.github/workflows/deploy.yml`, excludes `phase-*`, base64-encoded SSH stdin script avoiding shell/secret interpolation), SSH deploy script with `flock`, `mktemp` & container-image rollback note (`ops/deploy.sh`), `X-API-Version` header (`server/src/app.ts`), and `ops/*.sh` + YAML + `ops/**/*.mjs` ShellCheck CI (`.github/workflows/shellcheck.yml`) | **Implemented / Pending CI / Pending owner VPS** | Workflow YAML + `bash -n` + `shellcheck -S warning` + `node --check` passed locally; live SSH deploy requires owner server & GitHub Environment secrets. |
| **12C.3** | Post-deploy staging OWASP ZAP baseline job (`zap-baseline-staging` in `deploy.yml`) | **Pending staging server (needs owner)** | Configured cleanly in `deploy.yml`; executes after staging deploy once `STAGING_APP_URL` exists. |
| **12D.1 / 12D.2 / 12D.3** | Nightly encrypted Restic backup/restore (`ops/backup.sh`, `ops/restore.sh` with guaranteed temp dump cleanup, `ops/backup-storage.mjs` with `STORAGE_SEND_ACL` R2 compatibility, `ops/backup.env.example`, `ops/systemd/` 7d/4w/6m + >26h alert), CI drill (`.github/workflows/backup-restore-drill.yml` with authenticated Docker Hub pulls, `backup-restore-ci-verify.ts`), R2 durability docs | **Implemented / Pending CI / Pending owner R2** | `node --check` + `bash -n` + `shellcheck` + YAML parse pass locally; live encrypted backup/wipe/restore + `auditService.verifyChain` + S3 SHA-256 verification executes in CI `backup-restore-drill.yml`; R2 versioning/purge rules verified against docs only. |
| **12E.1** | Minimal public `/health/ready` (`{ status: 'ready' }` / empty 503 details) vs timing-safe `OPS_TOKEN` diagnostics | **Implemented / Unit & Integration Tested** | Unit tests include empty-token fail-closed & mismatched-length token regression cases (`tests/unit/health-ready-ops-token.test.ts`); `tests/integration/health.test.ts` updated. |
| **12E.2 / 12E.3 / 12E.4** | Host/TLS/queue monitor (`ops/monitor.sh`, `ops/monitor.env.example`, `--counts` in `requeue-failed-jobs.ts`), idempotent Ubuntu 24.04 hardening (`ops/hardening/harden-ubuntu.sh`), systemd timers, request-ID log tracing docs | **Implemented / Pending CI / Pending owner VPS** | `requeue-failed-jobs.test.ts`, `bash -n`, `shellcheck` verified locally; live VM execution awaits owner VPS. |
| **12G** | Operator & pre-launch guides (`docs/DEPLOYMENT.md`, `docs/RUNBOOK.md`, `docs/LAUNCH_CHECKLIST.md`, `docs/PRELAUNCH_LEGAL.md`), ADRs `047`–`048`, `README.md`, `DEVELOPMENT_PROGRESS.md` | **Done (Docs)** | All procedures verified against actual script flags, plain-`node` container paths (zero `npm`), and honest gate statuses. |
