# AGREE2MET — Architecture Decision Records (ADRs)

**Document Version:** 1.0.0  
**Phase:** Phase 0 — Technical Architecture Decisions  
**Status:** Draft — Awaiting User Approval  

---

## Index of Decisions

- [ADR-001: Backend Technology Stack Selection](#adr-001-backend-technology-stack-selection)
- [ADR-002: Frontend Technology Stack & Styling Architecture](#adr-002-frontend-technology-stack--styling-architecture)
- [ADR-003: Relational Database & ORM Selection](#adr-003-relational-database--orm-selection)
- [ADR-004: Authentication, Session, Cookie Delivery & CSRF Defense](#adr-004-authentication-session-cookie-delivery--csrf-defense)
- [ADR-005: Electronic Signature Workflow & Tamper-Evident Audit Model](#adr-005-electronic-signature-workflow--tamper-evident-audit-model)
- [ADR-006: Server-Side PDF Generation Pipeline & Worker Sandboxing](#adr-006-server-side-pdf-generation-pipeline--worker-sandboxing)
- [ADR-007: Background Processing & Queuing Architecture](#adr-007-background-processing--queuing-architecture)
- [ADR-008: AI Assistant Architecture & Safety Guardrails](#adr-008-ai-assistant-architecture--safety-guardrails)
- [ADR-009: File Storage Strategy & Access Control](#adr-009-file-storage-strategy--access-control)
- [ADR-010: Frontend Stack Migration to Lovable (React 19 + TypeScript + Vite + TanStack Start + Tailwind CSS + shadcn/ui)](#adr-010-frontend-stack-migration-to-lovable-react-19--typescript--vite--tanstack-start--tailwind-css--shadcnui)
- [ADR-011: Refresh Token Family Rotation & Reuse Detection](#adr-011-refresh-token-family-rotation--reuse-detection)
- [ADR-012: Incremental Real Service Integration & Mock Switching](#adr-012-incremental-real-service-integration--mock-switching)
- [ADR-013: Cryptographic Audit Hash Chaining & Row-Level Locking](#adr-013-cryptographic-audit-hash-chaining--row-level-locking)
- [ADR-014: High-Performance In-Database SQL Aggregations for Dashboard & Analytics](#adr-014-high-performance-in-database-sql-aggregations-for-dashboard--analytics)
- [ADR-015: CSV Formula Injection Mitigation (RFC 4180)](#adr-015-csv-formula-injection-mitigation-rfc-4180)
- [ADR-016: Dual Logging Strategy — Activity Feed vs. Tamper-Evident Audit Ledger](#adr-016-dual-logging-strategy--activity-feed-vs-tamper-evident-audit-ledger)
- [ADR-017: Atomic Sequential Reference Number Generation via Database-Level Upsert](#adr-017-atomic-sequential-reference-number-generation-via-database-level-upsert)
- [ADR-018: Optimistic Concurrency Control & Version Snapshotting Architecture](#adr-018-optimistic-concurrency-control--version-snapshotting-architecture)
- [ADR-019: Hardened Headless Chromium PDF Generation Pipeline & Sandboxing](#adr-019-hardened-headless-chromium-pdf-generation-pipeline--sandboxing)
- [ADR-020: PostgreSQL Trigram GIN Search & Bulk Mutation Isolation](#adr-020-postgresql-trigram-gin-search--bulk-mutation-isolation)
- [ADR-021: Public Guest Signing Portal, Token URL Fragment Stripping & Concurrency Row-Locking](#adr-021-public-guest-signing-portal-token-url-fragment-stripping--concurrency-row-locking)
- [ADR-022: Outbox-Style Notification Delivery & Post-Commit Worker Dispatch](#adr-022-outbox-style-notification-delivery--post-commit-worker-dispatch)
- [ADR-023: Concurrent Reminder Claiming via `SELECT ... FOR UPDATE SKIP LOCKED`](#adr-023-concurrent-reminder-claiming-via-select--for-update-skip-locked)
- [ADR-024: Notification Deduplication & Idempotent Delivery Keys](#adr-024-notification-deduplication--idempotent-delivery-keys)
- [ADR-025: Quiet Hours Deferral, Daily Digest Batching & Security Email Bypass](#adr-025-quiet-hours-deferral-daily-digest-batching--security-email-bypass)
- [ADR-026: Signer Token Rotation & 10-Minute Cooldown on Automated Reminders](#adr-026-signer-token-rotation--10-minute-cooldown-on-automated-reminders)
- [ADR-027: Visibility/Focus-Aware ETag Unread Polling vs. WebSockets/SSE](#adr-027-visibilityfocus-aware-etag-unread-polling-vs-websocketssse)
- [ADR-028: Zod v3 Defense-in-Depth Against GHSA-mrhx-c7xc-m3w5 (Collection/String .max() + Body Limit)](#adr-028-zod-v3-defense-in-depth-against-ghsa-mrhx-c7xc-m3w5-collectionstring-max--body-limit)
- [ADR-029: AI Provider Adapter Interface (`GeminiProvider` + `FakeProvider`), Configuration Guard & Resilience](#adr-029-ai-provider-adapter-interface-geminiprovider--fakeprovider-configuration-guard--resilience)
- [ADR-030: Pre-Provider PII Redaction, Secret Exclusion & Delimited Prompt Framing](#adr-030-pre-provider-pii-redaction-secret-exclusion--delimited-prompt-framing)
- [ADR-031: Deterministic Code-Computed Category Completeness Checklists](#adr-031-deterministic-code-computed-category-completeness-checklists)
- [ADR-032: AI Hard-Delete Privacy Cascade & Metadata-Only Logging Policy](#adr-032-ai-hard-delete-privacy-cascade--metadata-only-logging-policy)
- [ADR-039: Fail-Closed Test Environment Isolation, Deterministic Factories & Sleep-Ban Policy](#adr-039-fail-closed-test-environment-isolation-deterministic-factories--sleep-ban-policy)
- [ADR-040: Programmatic Express Route-Policy Matrix & Cross-Tenant Anti-Enumeration](#adr-040-programmatic-express-route-policy-matrix--cross-tenant-anti-enumeration)
- [ADR-041: Linear ReDoS-Free Sanitization, Pinned JWT Claims & Automated CI Security Gates](#adr-041-linear-redos-free-sanitization-pinned-jwt-claims--automated-ci-security-gates)
- [ADR-042: Phase 11 Part 2 Verification Tooling, Load Targets & Visual Snapshot Policy](#adr-042-phase-11-part-2-verification-tooling-load-targets--visual-snapshot-policy)
- [ADR-043: Separated Liveness/Readiness Probes, End-to-End RequestId Context & DB Outage 503 Semantics](#adr-043-separated-livenessreadiness-probes-end-to-end-requestid-context--db-outage-503-semantics)
- [ADR-044: Guarded Recovery Drills, Fast-Fail Outbox Recovery & Proposed Phase 12 RPO/RTO Targets](#adr-044-guarded-recovery-drills-fast-fail-outbox-recovery--proposed-phase-12-rporto-targets)
- [ADR-045: Standardize Runtime & CI on Node.js 24 LTS](#adr-045-standardize-runtime--ci-on-nodejs-24-lts)
- [Shared Contracts Plan & API Synchronization](#shared-contracts-plan--api-synchronization)
- [Frontend Service to Backend API Mapping](#frontend-service-to-backend-api-mapping)

---

## ADR-001: Backend Technology Stack Selection

### Context
Agree2Met requires a secure, high-throughput backend capable of handling RESTful API interactions, database transactions with row-level locks, asynchronous job queuing, PDF document rendering, and external AI service calls. The frontend is built with React 18 using JavaScript.

### Evaluated Alternatives
1. **Node.js (v20 LTS) + Express.js + TypeScript (Selected)**
2. Python 3.11 + FastAPI + Pydantic
3. Go + Gin + GORM

### Decision
Adopt **Node.js (v20 LTS) with Express.js and TypeScript** for the backend service.

### Rationale & Contract Validation Strategy
- **Ecosystem Parity:** Leveraging the Node.js runtime unifies tooling across the full-stack JavaScript ecosystem and provides mature libraries for PDF generation (Puppeteer) and queuing (BullMQ).
- **Interface Contracts Across JavaScript Frontend & TypeScript Backend:** Because the frontend is authored in JavaScript, compile-time TypeScript type sharing across the entire stack is not possible. Instead, interface contracts are enforced via **Zod schemas on the backend API layer** to validate all incoming payloads and query parameters strictly at runtime. On the frontend, JavaScript modules maintain matching client-side validation rules, and the complete REST API catalogue (`API_DOCUMENTATION.md`) serves as the single source of truth for contract synchronization.
- **Battle-Tested Security Middleware:** Express provides standard middleware (`helmet`, `cors`, `express-rate-limit`, `cookie-parser`).

### Consequences
- CPU-intensive tasks (e.g. PDF rendering) must be offloaded to dedicated background worker processes via BullMQ to avoid blocking the Express event loop.

---

## ADR-002: Frontend Technology Stack & Styling Architecture

### Context
The platform needs a responsive, modern SaaS dashboard with multi-step creation wizards, live document previews, and signature pads. Per the architectural mandate, Tailwind CSS and PostCSS are disallowed unless explicitly approved.

### Evaluated Alternatives
1. **React 18 + Vite (JavaScript) + CSS Modules + CSS Custom Properties (Selected)**
2. Next.js 14 App Router + Tailwind CSS
3. React 18 + Styled-Components (CSS-in-JS)

### Decision
Adopt **React 18 with Vite (JavaScript), React Router DOM, and standard CSS Modules paired with CSS Custom Properties** for the design system.

### Rationale
- **Ultra-Fast Development Experience:** Vite provides instantaneous HMR and clean production rollups.
- **Zero-Runtime Modular CSS:** CSS Modules eliminate class-name collisions without introducing runtime overhead or third-party CSS utility compilers.
- **Clean Theming Engine:** CSS custom properties (`var(--color-bg-primary)`, `var(--color-accent)`) allow instant, flicker-free Light/Dark theme switching via a simple `data-theme` attribute toggle.

### Consequences
- Component styles must be authored directly in modular `*.module.css` files, enforcing disciplined styling practices and clean HTML markup.

> [!NOTE]
> **Status Update (Superseded by ADR-010 for Client UI):**
> Following user authorization for the Frontend Import phase, the client application was migrated to the Lovable-produced stack (React 19 + TypeScript + Vite + TanStack Start + Tailwind CSS v4 + shadcn/ui) documented in ADR-010. The legacy CSS Modules implementation remains preserved in `client-legacy-backup/` for reference.

---

## ADR-003: Relational Database & ORM Selection

### Context
Agreement management involves strictly structured relationships: organizations, users, agreements, multiple parties, clauses, payment terms, signatures, and chained audit logs. Relational consistency and ACID transactions are paramount.

### Evaluated Alternatives
1. **PostgreSQL 16 + Prisma ORM (Selected)**
2. PostgreSQL 16 + TypeORM
3. MongoDB 7 + Mongoose

### Decision
Adopt **PostgreSQL 16 with Prisma ORM**.

### Rationale
- **Relational Integrity & ACID Compliance:** Complex state transitions across multi-party contracts require atomic transactions.
- **Prisma Developer Velocity & Type Safety:** Prisma provides compile-time TypeScript types synchronized with the database schema, minimizing runtime data mismatches.
- **Native JSONB & Full-Text Search:** PostgreSQL handles structured clause metadata in JSONB while providing high-speed GIN-indexed full-text search across agreement titles and terms.
- **Consistent UUID Primary Keys:** All tables use PostgreSQL `gen_random_uuid()` exclusively.

### Consequences
- Prisma interactive transactions (`$transaction`) must be used for concurrency-sensitive operations like simultaneous multi-party signing and audit event appending with row-level locks.

---

## ADR-004: Authentication, Session, Cookie Delivery & CSRF Defense

### Context
Agree2Met must protect sensitive legal documents and personal data from unauthorized access, session hijacking, CSRF, and XSS vulnerabilities.

### Decision
Implement a **Dual-Token System (Short-lived JWT Access Token + Stateful Refresh Token Rotation)** delivered **strictly via `HttpOnly`, `Secure`, `SameSite=Strict` cookies**. Passwords are hashed with **Argon2id**.

### Key Rules & Strategies:
1. **No Tokens in JSON Response Bodies:** Access tokens and refresh tokens are never returned in response bodies or query parameters. Browser clients do not use `Authorization: Bearer` headers.
2. **Hashed Token Storage:** Refresh tokens, email verification tokens, password reset tokens, and guest signing tokens are stored strictly as **SHA-256 hashes** in the database (`refresh_token_hash`, `verification_token_hash`, `password_reset_token_hash`, `invitation_token_hash`).
3. **Explicit CSRF Strategy:** Mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`) require a custom request header (`X-Requested-With: XMLHttpRequest`) and validate a double-submit CSRF cookie (`X-CSRF-Token`). Browsers do not attach custom headers to cross-origin requests without an explicit CORS preflight check that respects origin whitelisting.
4. **SameSite Deployment Context:** The frontend application (`app.agree2met.com`) and API (`api.agree2met.com`) share a parent same-site domain (`agree2met.com`), ensuring cookies are included on same-site fetches.
5. **Handling Email Deep Links:** External deep links from emails (e.g. `/sign/:token`, `/verify-email?token=...`) route to the frontend SPA via standard top-level browser GET navigation. The client SPA then issues same-site API queries with custom headers.

---

## ADR-005: Electronic Signature Workflow & Tamper-Evident Audit Model

### Context
The platform must support electronic signatures and evidentiary audit trails without making unsubstantiated claims of statutory compliance or Qualified Electronic Signatures (QES).

### Decision
Implement a **workflow designed to support Basic Electronic Signatures (SES)** backed by a **Tamper-Evident Cryptographic Hash-Chained Audit Trail**.

### Rationale & Signature Record Notices:
- **Signer Identity Notice:** Signer identity is established by access to the invitation sent to their email address (and an access code where used). Agree2Met does not independently verify identity.
- **Signature Record Notice:** This is a basic electronic signature record, not a certificate-based digital signature; legal validity depends on jurisdiction and document type.
- **Legal Counsel Review:** Users should have agreements and workflows reviewed by qualified legal counsel.
- **Affirmative Electronic Consent:** Signers must check an explicit confirmation:  
  *"I consent to transact electronically and to apply my electronic signature to this document."*
- **Tamper-Evident Audit Chaining:** Each audit event references the SHA-256 hash of the preceding event:
  $$\text{Hash}_n = \text{SHA256}(\text{AgreementID} + \text{Timestamp} + \text{EventType} + \text{ActorEmail} + \text{IPAddress} + \text{Hash}_{n-1})$$
- **Technical Limitations of Hash Chaining:** While hash chaining makes unauthorized alterations detectable, a privileged actor with direct, unrestricted write access to the PostgreSQL database could theoretically recompute and overwrite the entire chain.
- **Per-Agreement Serialization:** Appending audit events requires acquiring a row-level lock on the agreement record (`SELECT id FROM agreements WHERE id = $1 FOR UPDATE`) within an interactive transaction to prevent chain forks under concurrent actions.
- **Audit Immutability & Retention:** `audit_events.agreement_id` uses `ON DELETE RESTRICT`. Agreements with audit records cannot be deleted; they must be archived.
- **Future Hardening:** The architecture supports optional periodic external anchoring of the latest agreement hash digest (e.g., to an RFC 3161 Timestamping Authority).

---

## ADR-006: Server-Side PDF Generation Pipeline & Worker Sandboxing

### Context
Agreement documents must be compiled into high-resolution, pixel-perfect PDF files with exact page breaks, headers, footers, page numbering, and digital signature stamps.

### Decision
Adopt a **Headless Chromium (Puppeteer) + pdf-lib compilation pipeline** running within a dedicated BullMQ background worker, hardened against security vulnerabilities.

### Mandatory Security Constraints:
1. **Server-Sanitized HTML Only:** User-provided clause content is sanitized and rendered strictly as text nodes; raw user HTML or embedded script execution is forbidden.
2. **Outbound Network Blocking:** Puppeteer request interception (`page.setRequestInterception(true)`) aborts all external HTTP/HTTPS requests and resource loads, eliminating SSRF and data exfiltration risks.
3. **Unprivileged Sandbox Execution:** Chromium processes execute under a dedicated, unprivileged non-root OS user with standard Chrome sandbox flags enabled (`--no-sandbox` disallowed in production).
4. **Execution & Memory Limits:** Strict execution timeout (10 seconds max per document) and worker memory limits (512MB max per process).

---

## ADR-007: Background Processing & Queuing Architecture

### Context
Asynchronous tasks like PDF compilation, sending transactional emails, processing scheduled expiration alerts, and long-running AI queries must not block HTTP request cycles. Furthermore, avatars, PDFs, and invitation emails in earlier phases must not depend on infrastructure introduced later.

### Decision
Initialize **Redis 7 with BullMQ and Nodemailer (SMTP/Ethereal local)** in **Phase 1** as foundational infrastructure.

### Rationale
- Setting up BullMQ queues (`transactional-email-queue`, `pdf-generation-queue`, `cron-scheduler-queue`) in Phase 1 ensures Phase 3 (email verification), Phase 6 (PDF compilation), and Phase 7 (invitation emails) operate on real infrastructure without forward dependency gaps.

---

## ADR-008: AI Assistant Architecture & Safety Guardrails

### Context
The AI assistant provides clause drafting, summarization, and explanation capabilities. Legal technology requires rigorous safeguards to avoid hallucinations and unauthorized practice of law.

### Decision
Integrate the **Google Gemini API** strictly via the **Node.js backend service**, enforcing structured JSON output schemas and non-negotiable legal disclaimers.

### Rationale
- **Credential Protection:** Frontend never has access to AI API keys.
- **Output Structuring:** Leveraging structured JSON mode ensures predictable, parseable responses for clause insertion.
- **Legal Safeguards:** System prompts and server-owned response fields mandate an immutable, un-overridable legal disclaimer:  
  *“Agree2Met AI provides informational assistance only and does not constitute legal advice. Consult a qualified legal professional.”* plus an explicit source-text grounding note on explain/summarize/review outputs.

---

## ADR-009: File Storage Strategy, S3 Engine Selection & Access Control

### Context
Agreement PDFs, signature assets, and user avatars must be stored securely, encrypted at rest, and protected from unauthorized public access without forward dependency issues.

### Decision
Provision an **S3-Compatible Object Storage Abstraction** in **Phase 1** using **Private Buckets and Time-Limited Presigned URLs**:
- **Local Development:** Scality CloudServer (`zenko/cloudserver:latest`).
- **Production Environments:** AWS S3 or Cloudflare R2.

### Local S3 Implementation: Why `zenko/cloudserver` instead of MinIO
- **Registry Availability & Licensing:** The official `minio/minio` image on Docker Hub has been restricted and quay.io images intermittently require authenticated pull credentials, causing pipeline fragility. `zenko/cloudserver` is a fully open-source, robust S3 API server that pulls without authentication, initializes instantly, and adheres to the AWS S3 REST specification.
- **SDK Compatibility:** Tested and verified against `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` with `forcePathStyle: true`.

### Behavioral Differences & Production Considerations (AWS S3 vs. Cloudflare R2 vs. Zenko)
1. **ACL Handling & Bucket Creation:**
   - *Zenko:* Accepts standard `CreateBucket` and `PutBucketAcl` commands locally.
   - *AWS S3:* Recommended setting is "Bucket Owner Enforced" (ACLs disabled). Object privacy is enforced via AWS Block Public Access and IAM bucket policies. The `storage.service.ts` gracefully ignores ACL command rejections.
   - *Cloudflare R2:* Does not implement S3 ACL APIs (`PutBucketAcl` returns an unsupported operation error). Buckets are private by default, and access is governed by Cloudflare API tokens.
2. **Addressing Style (Path-Style vs. Virtual-Hosted):**
   - *Zenko / Local:* Requires `forcePathStyle: true` (`http://localhost:9000/agree2met-dev/<key>`).
   - *AWS S3:* Uses virtual-hosted URLs (`https://<bucket>.s3.<region>.amazonaws.com/<key>`).
   - *Cloudflare R2:* Uses account-scoped endpoints (`https://<account-id>.r2.cloudflarestorage.com/<bucket>/<key>`).
3. **Presigned URL Signatures & Expiration:**
   - Both AWS S3, Cloudflare R2, and Zenko CloudServer support AWS SigV4 signed URLs (`getSignedUrl`). Expiration (default 300 seconds / 5 minutes) is enforced by the storage engine on request.
4. **Egress & Economics:**
   - AWS S3 imposes outbound data transfer fees; Cloudflare R2 features zero data egress fees, which may be advantageous for high-volume agreement viewing and downloads.

### Rationale & Security Rules
- Initializing S3 storage in Phase 1 allows Phase 3 user avatar uploads, Phase 6 compiled PDFs, and Phase 7 signature images to persist immediately to permanent object storage.
- Private buckets prevent unauthorized scraping or search engine indexing of confidential legal agreements.
- Access is granted exclusively through short-lived (5-minute) signed download URLs or backend streaming proxy following strict tenant authorization checks. All tokens are omitted from URL query strings.

---

## ADR-010: Frontend Stack Migration to Lovable (React 19 + TypeScript + Vite + TanStack Start + Tailwind CSS + shadcn/ui)

### Context
To accelerate product realization and enable comprehensive review of all visual screens, state flows, and interaction models across the Agree2Met SaaS platform, the complete user interface was designed and prototyped using Lovable. The generated application uses React 19, TypeScript, TanStack Start / Router (file-based routing), Tailwind CSS v4, and Radix UI / shadcn/ui component primitives. By user directive, this stack was approved to replace the vanilla CSS Modules client (`client/`), overriding ADR-002 for the frontend repository.

### Evaluated Alternatives
1. **Manual conversion to React 18 + CSS Modules:** High friction, manual labor to rewrite dozens of complex Radix-based UI components, losing Tailwind v4 theming tokens.
2. **Direct Adoption of Lovable Stack (Selected):** Retain React 19 + TypeScript + Vite + TanStack Start + Tailwind CSS v4 + shadcn/ui, clean out proprietary vendor dependencies, and integrate Agree2Met's security, API adapter, and mock store.

### Decision
Adopt the **Lovable-produced frontend stack (React 19, TypeScript 5, Vite, TanStack Start / TanStack Router, Tailwind CSS v4, and shadcn/ui)** for `client/`. Move the original Phase 1 client to `client-legacy-backup/` for complete historical preservation.

### Architecture & De-vendorization
1. **Purge Proprietary Vendor Tooling:** Removed `@lovable.dev/vite-tanstack-config`, `@lovable.dev/component-tagger`, and `lovable-tagger` Vite plugins. Standardized on native `@tanstack/react-start/plugin/vite`, `@vitejs/plugin-react`, and `@tailwindcss/vite`.
2. **Supabase Decoupling:** Completely deleted all Supabase client libraries (`@supabase/supabase-js`, `client/supabase/`, `client/drizzle/`, `src/integrations/supabase/`). Replaced all authentication, workspace, and data queries with native Agree2Met domain services.
3. **Self-Hosted Typography (No CDN / CSP Friendly):** Embedded `@fontsource-variable/inter`, `@fontsource/jetbrains-mono`, and `@fontsource/source-serif-4` directly into CSS bundles. Removed external Google Fonts links and inline theme scripts from HTML to ensure strict Content Security Policy (CSP) compliance.
4. **Preserved Core Infrastructure:** Maintained Vite dev server port at `5173`, integrated standard Agree2Met `apiClient` (`credentials: 'include'`, `X-Requested-With: XMLHttpRequest`, CSRF token reflection), and rebuilt the `/status` system diagnostic health dashboard.

### Mock-Adapter Strategy & Defensive State Handling
To guarantee high fidelity and zero crashes during frontend-first reviews:
- **Mock Store Versioning (`MOCK_STORE_VERSION = 4`):** Stored under localStorage key `agree2met-demo-v4`. On initialization, if the stored version does not match `4`, the store discards stale data and re-seeds cleanly from the canonical domain fixtures.
- **Array Invariant Enforcement:** Helper `normalizeAgreement()` ensures that collections (`parties`, `clauses`, `history`, `audit_events`, `activity`) are always initialized as arrays (`[]`), completely eliminating `"Cannot read properties of undefined (reading 'map')"` runtime errors.
- **Toggleable Transport Layer:** The API client operates with `VITE_USE_MOCK=true` (default), reading and mutating local state synchronously. Switching `VITE_USE_MOCK=false` dynamically connects the application to the Express backend (`http://localhost:5000/api/v1`).

### Consequences
- Frontend is authored in TypeScript, bringing full compile-time static type checking to components, props, hooks, and services.
- Tailwind CSS v4 provides token-driven Light/Dark mode styling via CSS variables and `.dark` class toggling.
- Full parity with backend roadmap: backend phases (Phases 2-10) remain decoupled and unblocked.

---

## ADR-011: Refresh Token Family Rotation & Reuse Detection

### Context
Single-Page Applications require long-lived user sessions without exposing permanent tokens to Cross-Site Scripting (XSS) via `localStorage` or `sessionStorage`. While storing tokens in `HttpOnly`, `SameSite=Strict` cookies eliminates JavaScript readability, refresh tokens are still vulnerable to theft if an attacker intercepts cookies or accesses an active machine. To mitigate token hijacking, modern security standards (OAuth 2.0 Security BCP and RFC 6749) mandate refresh token rotation paired with family reuse detection.

### Decision
Implement **Cryptographically Bound Refresh Token Rotation with Token Family Reuse Detection**:
1. **Cookie-Only Delivery:**
   - `access_token`: 15-minute lifetime, `HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` in production.
   - `refresh_token`: 14-day rolling lifetime, `HttpOnly`, `SameSite=Strict`, `Path=/api/v1/auth`, `Secure` in production.
   - Tokens are **strictly excluded** from JSON response bodies.
2. **Hashed Persistence & Family Tracking:**
   - Raw tokens are 64-character random hex strings (`crypto.randomBytes(32)`).
   - The database persists only the SHA-256 hash in the `user_sessions` table (`refresh_token_hash`).
   - Every session is assigned a persistent `family_id` (UUID).
3. **Single-Use Rotation:**
   - Upon invoking `POST /api/v1/auth/refresh-token`, the presented token hash is looked up in `user_sessions`.
   - If valid and active, a new raw refresh token is generated, its hash is recorded in `user_sessions`, `last_used_at` is updated, and both `access_token` and `refresh_token` cookies are rotated. The `family_id` is retained.
4. **Token Family Reuse Detection:**
   - If an expired or already-rotated token hash is presented, it indicates that a previous token has been stolen or replayed.
   - The server triggers an immediate security alert: **all sessions belonging to the same `family_id` are revoked instantly** (`is_revoked = true`).
   - The request is terminated with HTTP 401 `REFRESH_TOKEN_REUSE_DETECTED`.

### Consequences
- Legitimate users whose refresh tokens are compromised are logged out across that session tree, preventing ongoing unauthorized access.
- Race conditions during rapid parallel requests from the client are mitigated by the frontend `apiClient`'s single-flight promise deduplication.

---

## ADR-012: Incremental Real Service Integration & Mock Switching

### Context
Phase 2 imported a complete, high-fidelity frontend with 42 accessible UI components and 14 mock service adapters. The backend, however, is implemented iteratively across Phases 3 through 10. Attempting a monolithic "all-or-nothing" switch from mock to live backend would cause application-wide breakages while subsequent backend domains (e.g., Agreements, AI, Signing) are still under construction.

### Decision
Adopt an **Incremental Service Mode Adapter Strategy** governed by configuration:
1. **Fine-Grained Configuration (`VITE_REAL_SERVICES`):**
   - Controlled via environment variable `VITE_REAL_SERVICES` (comma-separated list, e.g. `auth,users,organizations`).
   - Centralized check in `client/src/services/serviceMode.ts`:
     ```typescript
     export function isServiceReal(serviceName: string): boolean {
       if (import.meta.env.VITE_USE_MOCK === 'false') return true;
       const list = (import.meta.env.VITE_REAL_SERVICES || '').split(',').map((s: string) => s.trim().toLowerCase());
       return list.includes(serviceName.toLowerCase());
     }
     ```
2. **Dual-Mode Service Implementations:**
   - Phase 3 services (`authService.ts`, `userService.ts`, `organizationsService.ts`) check `isServiceReal('service_name')`.
   - When `true`, requests execute via `apiClient` against live Express endpoints (`/api/v1/...`).
   - When `false`, requests execute against `mockStore.ts` using localStorage state.
3. **Single-Flight 401 Token Refresh with Queue Re-play:**
   - The `apiClient` transparently captures 401 responses, queues concurrent requests, triggers a single `POST /api/v1/auth/refresh-token`, and replays failed requests once refreshed.
4. **CSRF Reflection:**
   - `apiClient` automatically reads the `csrf_token` cookie and mirrors it into the `X-CSRF-Token` header on mutating methods (`POST`, `PUT`, `PATCH`, `DELETE`), alongside `X-Requested-With: XMLHttpRequest`.

### Consequences
- Enables testing and verifying real Phase 3 authentication, user management, and team RBAC in the live browser while keeping the remainder of the UI fully interactive and functional via mock domain models.
- Future phases (Phase 4, 5, 6, etc.) can be activated individually by adding their service names to `VITE_REAL_SERVICES`.

---

## ADR-013: Cryptographic Audit Hash Chaining & Row-Level Locking

### Context
Agreement management requires a tamper-evident audit log that records every lifecycle milestone (creation, invitation, viewing, signing, cancellation, expiration) with non-repudiable integrity. Concurrent actions on an agreement (such as two counterparties signing simultaneously) must not fork or corrupt the hash chain.

### Decision
Implement **canonical SHA-256 hash chaining** with **strict row-level locking (`SELECT ... FOR UPDATE`)** inside interactive Prisma transactions (`AuditService.appendEvent`).

### Key Rules & Architecture:
1. **Row-Level Lock:**
   Before appending any audit event, an interactive transaction acquires an exclusive row lock on the parent agreement:
   ```sql
   SELECT id FROM agreements WHERE id = $1::uuid FOR UPDATE;
   ```
   This serializes all concurrent operations for that specific agreement while allowing concurrent operations across different agreements to proceed in parallel.
2. **Canonical Hash Computation:**
   The digest is calculated over deterministic, sorted JSON serialization including the sequence number:
   $$\text{Hash}_n = \text{SHA256}(\text{CanonicalJSON}(\{ \text{agreementId}, \text{seq}, \text{createdAt}, \text{eventType}, \text{actorType}, \text{actorId}, \text{actorEmail}, \text{payload}, \text{previousHash} \}))$$
3. **Genesis Anchor:**
   The first event for an agreement references the genesis hash:
   $$\text{Hash}_0 = \text{"0"}\times 64$$
4. **Sequence Numbering (`seq`) & True Event Timestamps:**
   Replaces artificial monotonic millisecond timestamp offsets with a deterministic integer sequence key (`seq`, starting at 1, unique per agreement). Event timestamps (`createdAt`) represent the true, unmanipulated wall-clock time of the event.
5. **Database Immutability:**
   `audit_events.agreement_id` is defined with `ON DELETE RESTRICT`. Agreements with audit records cannot be hard deleted; they must be archived.
6. **Chain Verification (`verifyChain`):**
   Re-computes every hash from genesis through the latest event, verifying sequence continuity (`seq === i + 1`), uniqueness, and hash link continuity.

---

## ADR-014: High-Performance In-Database SQL Aggregations for Dashboard & Analytics

### Context
Generating metrics for total agreements, completion rates, status breakdowns, upcoming deadlines, and historical turnaround percentiles by loading raw agreement rows into Node.js application memory would cause high heap consumption, latency degradation, and scalability bottlenecks as data grows.

### Decision
Execute all aggregation, filtering, percentile calculations, and time series bucket generation **directly inside PostgreSQL using raw SQL queries** via `prisma.$queryRaw`.

### Implementation Details:
1. **Single-Query Dashboard Stats:**
   Uses conditional aggregation `COUNT(*) FILTER (WHERE ...)` and `ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - created_at)) / 3600.0) ...)` to calculate all dashboard metrics in a single database round-trip (2.8ms execution time).
2. **Standardized Completion Rate Formula:**
   $$\text{CompletionRate} = \frac{\text{Completed}}{\text{Completed} + \text{Rejected} + \text{Cancelled} + \text{Expired}} \times 100$$
   Returns 0 when the resolved terminal denominator is 0, excluding ongoing drafts and running agreements.
3. **Zero-Filled Time Series:**
   Uses PostgreSQL `generate_series()` combined with `LEFT JOIN` on date intervals (`day`, `week`, `month`, `quarter`) to guarantee continuous chart series without missing date gaps.
4. **Exact Turnaround Percentiles:**
   Uses PostgreSQL ordered-set aggregate `PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (completed_at - created_at)) / 3600.0)` to compute true median turnaround durations without outliers skewing the metric.
5. **Multi-Tenant Index Coverage:**
   Composite indexes (`idx_agreements_org_status`, `idx_agreements_org_created_at`, `idx_agreements_expiration`) ensure high selectivity and index-only scans under tenant filtering.

---

## ADR-015: CSV Formula Injection Mitigation (RFC 4180)

### Context
When exporting analytics and agreement reports to CSV, malicious or user-controlled input (e.g., an agreement title or counterparty name beginning with `=`, `+`, `-`, `@`, `\t`, or `\r`) could be interpreted as executable formulas or DDE macros by spreadsheet software (Microsoft Excel, LibreOffice Calc, Google Sheets), leading to Formula Injection / Remote Code Execution.

### Decision
Implement strict **formula injection prefix escaping** adhering to RFC 4180 recommendations in `AnalyticsService.exportCsv`.

### Escaping Rules:
1. If any field value begins with `=`, `+`, `-`, `@`, `\t`, or `\r`, prepend a single quote `'` to the cell content before CSV serialisation.
2. Standard RFC 4180 escaping applies: wrap fields containing commas, double quotes, or newlines in double quotes, and escape internal double quotes by doubling them (`""`).
3. Set HTTP headers: `Content-Type: text/csv; charset=utf-8` and `Content-Disposition: attachment; filename="agree2met-analytics-YYYY-MM-DD.csv"`.

---

## ADR-016: Dual Logging Strategy — Activity Feed vs. Tamper-Evident Audit Ledger

### Context
Agree2Met serves two distinct operational and evidentiary logging requirements:
1. **User-Facing Activity Stream (`activity_logs`):** A high-level, human-readable notification feed displayed on the organization dashboard for team collaboration (e.g. "Sarah invited Alex", "Agreement exported to CSV"). It is organization-scoped, filterable, and soft-referenced (`user_id` `ON DELETE SET NULL`).
2. **Cryptographically Chained Audit Trail (`audit_events`):** A formal, legally significant, tamper-evident ledger proving exact evidentiary facts regarding agreement lifecycle events (creation, invitation, viewing, consent, signature, cancellation). It is agreement-scoped, sequential (`seq`), SHA-256 hash-chained, and immutable (`agreement_id` `ON DELETE RESTRICT`).

### Decision
Maintain **two independent relational tables**, but **enforce dual writes within the same interactive database transaction (`$transaction`)** whenever an agreement undergoes a mutation or status transition.

### Operational Separation & Guarantees:
| Dimension | `activity_logs` (User Feed) | `audit_events` (Evidentiary Ledger) |
|---|---|---|
| **Scope** | Organization workspace level | Per-Agreement contract level |
| **Integrity Model** | Standard append-only relational rows | SHA-256 canonical hash chained with monotonic `seq` |
| **Referential Action** | `user_id ON DELETE SET NULL` | `agreement_id ON DELETE RESTRICT` (Never deleted) |
| **Visibility** | Dashboard feed, team notifications | Agreement detail "Audit Trail" tab, legal verification |
| **Concurrency Lock** | None (standard insert) | Serialized under `SELECT ... FOR UPDATE` |
| **Atomic Transaction** | Written in same `$transaction` as agreement mutation | Written in same `$transaction` as agreement mutation |

### Consequences:
- If either logging write fails, the entire interactive transaction aborts and rolls back, ensuring the user feed and cryptographic ledger never drift out of synchronization.
- Allows user accounts to be anonymized or soft-deleted under GDPR data export/deletion workflows (`user_id = NULL` in `activity_logs`) without breaking the evidentiary integrity of the agreement's chained audit trail.

---

## ADR-017: Atomic Sequential Reference Number Generation via Database-Level Upsert

### Context
Every agreement requires a human-readable, non-gapping, sequential reference identifier in the format `A2M-YYYY-NNNN` (e.g. `A2M-2026-0001`), scoped per organization and calendar year. Under concurrent agreement creation, naive application-level generation (`MAX(reference_number) + 1`) suffers from race conditions, causing duplicate key violations or numbering gaps.

### Decision
Implement atomic sequence generation via a dedicated table `organization_reference_counters` (`organization_id`, `year`, `last_number`) using PostgreSQL atomic `INSERT ... ON CONFLICT (organization_id, year) DO UPDATE SET last_number = organization_reference_counters.last_number + 1 RETURNING last_number`.

### Concurrency Guarantees
- The PostgreSQL row-level lock on the `(organization_id, year)` counter row serializes concurrent counter increments with zero application-level distributed locks.
- Formatting uses zero-padded 4-digit formatting (`A2M-YYYY-` + `last_number.padStart(4, '0')`).
- If an agreement creation transaction aborts, the counter remains monotonic and gap-free for committed agreements.

---

## ADR-018: Optimistic Concurrency Control & Version Snapshotting Architecture

### Context
Agreement drafts may be accessed and edited by multiple collaborators or across multiple browser tabs. Uncoordinated overwrites result in lost updates. Furthermore, legal compliance requires immutable historical snapshots whenever significant content modifications occur.

### Decision
1. **Optimistic Locking (`row_version`):**
   - Every agreement maintains an integer `row_version` starting at `1`.
   - Mutating operations (`PUT /agreements/:id` and `PATCH /agreements/:id/autosave`) require `expectedRowVersion`.
   - If `expectedRowVersion !== agreement.row_version`, the server immediately rejects the update with HTTP 409 Conflict (`CONCURRENT_MODIFICATION`).
   - The frontend wizard catches 409 conflicts and displays a non-destructive conflict resolution modal allowing the user to either reload the latest server changes or rebase their current draft.
2. **Autosave vs. Version Snapshots:**
   - Debounced autosaves (`PATCH /agreements/:id/autosave`) update draft fields in-place without capturing a version snapshot, ensuring fast, typing-friendly persistence.
   - Explicit full updates (`PUT /agreements/:id`) create an immutable snapshot in `agreement_versions` containing:
     - `version_number`: monotonically incrementing integer.
     - `content`: full structured JSON snapshot (title, description, parties, clauses, payment terms).
     - `content_hash`: SHA-256 hash of canonical content JSON.
     - `change_summary`: user-supplied or auto-generated change description.
     - `created_by`: user who committed the version snapshot.
   - Version snapshots allow side-by-side visual diff inspection and rollbacks.

---

## ADR-019: Hardened Headless Chromium PDF Generation Pipeline & Sandboxing

### Context
Agreement documents must be rendered as professional, print-ready A4 PDF documents with running page footers ("Page X of Y"), distinct status watermarks ("DRAFT — NOT FOR EXECUTION"), formatted payment milestones, and sequential legal clauses. Rendering untrusted HTML inside headless browser instances presents critical security vulnerabilities:
1. Server-Side Request Forgery (SSRF) to internal metadata or service endpoints.
2. Arbitrary local filesystem reads (`file://`).
3. JavaScript execution and execution loops causing worker Denial of Service (DoS).
4. Memory exhaustion from unbounded concurrent browser instances.

### Decision
1. **Isolated Asynchronous Worker Architecture:**
   - PDF generation is decoupled from the synchronous HTTP request cycle using a dedicated BullMQ queue (`pdf-generation-queue`) processed by `pdf.worker.ts` with a fixed concurrency limit of 2 workers.
   - HTTP clients receive a 202 Accepted status with the `AgreementDocument` model in `PENDING` or `PROCESSING` state, allowing clients to poll `GET /api/v1/documents/:id` until `READY`.
   - Idempotency is enforced via a database unique constraint `uq_agreement_version_doc (agreement_id, agreement_version_id, document_type, template_version)` ensuring identical compile requests reuse existing documents without duplicate worker runs.
2. **Puppeteer Process Hardening & Environment Sandboxing:**
   - **Environment Flags:** Governed by `PDF_ALLOW_NO_SANDBOX` (default: `false`) and `PDF_ALLOW_NO_SANDBOX_IN_PROD` (default: `false`).
   - **Windows Dev Environment:** Chromium relies on OS-level isolation (setuid sandbox / user namespaces on Linux or AppContainer on Windows). In local developer sessions on Windows without elevated administrator credentials, `--no-sandbox` is required to avoid OS child process creation errors.
   - **Compensating Controls:** When `--no-sandbox` is active, defense-in-depth is enforced by:
     - `page.setJavaScriptEnabled(false)`: JavaScript execution is strictly disabled in the rendering context to prevent DOM manipulation or malicious script loops.
     - Request Interception (`page.setRequestInterception(true)`): All outbound HTTP, HTTPS, data, and websocket requests are aborted with `request.abort('blockedbyclient')`. All fonts, styles, and SVG branding assets are bundled inline.
     - Hard execution timeout of 10,000ms enforced via `Promise.race()`.
   - **Production Requirement (Phase 12 DevOps):** In Linux production containers, Chromium must run with sandbox enabled under a non-root unprivileged user with appropriate Linux seccomp/capabilities. If `NODE_ENV=production` and `PDF_ALLOW_NO_SANDBOX=true`, the worker logs a critical error and refuses execution unless `PDF_ALLOW_NO_SANDBOX_IN_PROD=true` is set.
3. **Storage & Verification:**
   - Generated PDF buffers are analyzed with `pdf-lib` to extract the true post-compilation page count.
   - SHA-256 cryptographic checksum is computed over the buffer.
   - Uploaded to private S3 bucket under `documents/${organizationId}/${agreementId}/v${version}-pdf-${template}.pdf`.
   - State updated to `READY` and an immutable `DOCUMENT_GENERATED` event is appended to the agreement's cryptographic audit chain.

---

## ADR-020: PostgreSQL Trigram GIN Search & Bulk Mutation Isolation

### Context
Users require instant fuzzy search across thousands of agreements by title, reference number, counterparty legal name, and company name. Sequential `LIKE '%...%'` scans cause unacceptable performance degradation as data volume grows (from 93ms+ down to <1ms). Furthermore, repository managers need bulk operations (archive, unarchive, delete-drafts) that must isolate item-level failures (e.g., trying to delete a non-draft agreement) without aborting the entire batch.

### Decision
1. **PostgreSQL Trigram Search (`pg_trgm`):**
   - Enabled `pg_trgm` extension and created GIN trigram indexes on `agreements.title`, `agreements.reference_number`, `agreement_parties.name`, and `agreement_parties.company_name`.
   - Special SQL wildcard characters (`%`, `_`, `\`) are strictly escaped before passing to query filters.
   - Prisma queries with `contains: term, mode: 'insensitive'` automatically leverage PostgreSQL GIN bitmap index scans, reducing search query latency from 90ms+ to 0.36ms at 25,000 records.
2. **Bulk Mutation Semantics with Partial Failure Isolation:**
   - `POST /api/v1/agreements/bulk` processes array of up to 100 agreement IDs per request.
   - Rather than rolling back the entire batch if one item fails validation (e.g. attempting to delete an agreement with status `AWAITING_SIGNATURES`), each agreement is processed in an isolated transaction.
   - The response envelope returns `{ successCount, failureCount, successful: string[], failed: Array<{ id, reason }> }`, providing granular feedback to frontend action bars.

---

## ADR-021: Public Guest Signing Portal, Token URL Fragment Stripping & Concurrency Row-Locking

### Context
Electronic signing requires counterparties (frequently guest users without Agree2Met accounts) to view agreements, provide affirmative electronic consent, submit signatures (drawn, typed, or uploaded), and complete documents. This workflow introduces specific architectural requirements:
1. Public signing links must not leak sensitive tokens in server access logs or HTTP `Referer` headers.
2. Signers submitting signatures concurrently must not cause race conditions, duplicate status transitions, or corrupt sequential signing queues.
3. Hardened Puppeteer PDF worker prevents external HTTP requests, requiring offline signature asset injection.
4. Final executed agreements must contain an immutable Certificate of Completion detailing signers, timestamps, IPs, and cryptographic digests.

### Evaluated Alternatives
1. **Query Parameter Token Delivery (`/sign?token=xyz`):**
   - *Drawback:* Query parameters are sent over the wire to servers, recorded in web server and CDN access logs, and leaked via `Referer` headers when clicking external links.
2. **Optimistic Locking via `rowVersion` for Signing:**
   - *Drawback:* If two signers submit concurrently in parallel signing, one signer will receive an HTTP 409 conflict, requiring a manual page reload and re-signing.
3. **External S3 URLs in Puppeteer Template:**
   - *Drawback:* Puppeteer runs in an offline hardened mode (`page.setRequestInterception(true)` aborting all non-data requests). External S3 image fetches would be blocked by the client sandbox.

### Decision
1. **URL Fragment Token Delivery & Immediate Client Stripping:**
   - Signing invitation links are formatted as `https://app.agree2met.com/sign#<32_byte_hex_token>`.
   - Browser URL fragments are never transmitted to web servers in HTTP request lines.
   - Upon page mount, the frontend reads `window.location.hash`, immediately strips it from the browser URL bar via `window.history.replaceState(null, '', window.location.pathname)`, and passes the token exclusively via request body or `X-Signing-Token` header.
   - The database stores only SHA-256 hashes of invitation tokens (`invitationTokenHash`), protecting links even in the event of database snapshot exposure.
2. **Pessimistic Concurrency Row-Locking on Final Sign Step:**
   - The `signDocument` transaction executes `SELECT id FROM agreements WHERE id = ... FOR UPDATE` before inspecting signature requests and calculating completed signers.
   - Serializes concurrent signature submissions without throwing 409 conflicts to end users.
3. **Offline In-Memory Signature Embedding:**
   - Puppeteer renders PDFs with `javaScriptEnabled: false` and external network interception aborting all network traffic.
   - The PDF background worker fetches signature images from private S3 storage directly in Node.js, converting them to `data:image/png;base64,...` data URIs prior to HTML template compilation.
4. **Certificate of Completion:**
   - Completed agreements compile an executed PDF featuring signature blocks followed by a dedicated Certificate of Completion.
   - The certificate contains document SHA-256 digests, participant verification log (viewed, consented, signed timestamps, IP addresses, user agents, signature hashes), cryptographic audit trail head hash, and the standard identity and basic electronic signature record notices.

---

## ADR-022: Outbox-Style Notification Delivery & Post-Commit Worker Dispatch
- **Status:** Accepted (Phase 8)
- **Context:** Enqueuing Redis/BullMQ jobs directly inside a PostgreSQL transaction risks dispatching emails for transactions that later roll back, or losing emails if enqueueing fails after commit.
- **Decision:** Domain mutations record `Notification` and `NotificationDelivery` rows inside the active Prisma transaction using `notificationService.recordInTx(..., tx)` (`createMany({ skipDuplicates: true })` so conflicts never abort the PostgreSQL transaction). Only after `prisma.$transaction(...)` commits does the service call `dispatchOutboxItems(...)` to push immediate/delayed jobs to `transactional-email-queue` with `jobId: notif-delivery-${delivery.id}`. Missed jobs are recovered by the minute-level `sweep-deferred-notifications` sweep.

---

## ADR-023: Concurrent Reminder Claiming via `SELECT ... FOR UPDATE SKIP LOCKED`
- **Status:** Accepted (Phase 8)
- **Context:** Multiple BullMQ worker replicas running the minute-level reminder scheduler must never claim or dispatch the same due reminder twice.
- **Decision:** `reminderService.processDueReminders()` first unlocks crashed `PROCESSING` rows whose `locked_at` is older than 5 minutes, then executes `SELECT id FROM reminders WHERE status = 'PENDING' AND scheduled_for <= $1 AND (next_retry_at IS NULL OR next_retry_at <= $1) ORDER BY scheduled_for ASC LIMIT 25 FOR UPDATE SKIP LOCKED`, transitions claimed IDs to `PROCESSING`, commits, and delivers each reminder independently. Transient failures retry with exponential backoff up to 3 attempts before transitioning to `FAILED` with sanitized `lastError`.

---

## ADR-024: Notification Deduplication & Idempotent Delivery Keys
- **Status:** Accepted (Phase 8)
- **Context:** Worker retries, duplicate webhook/signing retries, and scheduled sweeps must not produce duplicate in-app rows or repeated emails.
- **Decision:** Enforce composite unique constraints `uq_notifications_user_dedupe(user_id, dedupe_key)` and `uq_delivery_channel_key(channel, delivery_key)` alongside `reminders(agreement_id, auto_key)`. Email workers execute `executeDeliveryById()` which re-checks `delivery.status === 'SENT'` before calling Nodemailer. External signers are strictly email-only and never write rows into `notifications`.

---

## ADR-025: Quiet Hours Deferral, Daily Digest Batching & Security Email Bypass
- **Status:** Accepted (Phase 8)
- **Context:** Users need timezone-aware quiet hours and daily email summaries without suppressing urgent security notices.
- **Decision:** Using standard `Intl.DateTimeFormat` IANA calculations (`server/src/utils/timezone.ts`), non-security emails triggered during quiet hours are persisted with `status: 'DEFERRED'` and `send_after` at the local quiet-hours end instant (handling overnight ranges and DST transitions); `DAILY_DIGEST` users accumulate `DIGEST_EMAIL` rows dispatched once per local day at/after `digestHour`. Security emails (verification, password resets, access-code lockouts) bypass user opt-outs, quiet hours, and digest batching via `sendSecurityEmail()`.

---

## ADR-026: Signer Token Rotation & 10-Minute Cooldown on Automated Reminders
- **Status:** Accepted (Phase 8)
- **Context:** Automated signing nudges should provide a valid invitation link without enabling signer spam or leaking older compromised links.
- **Decision:** Signer reminder delivery enforces a per-signer daily cap (`maxDailyPerSigner`) plus the shared 10-minute `lastResentAt` cooldown (deferring due nudges smoothly instead of failing), generates a fresh 32-byte random token delivered exclusively in `/sign#<token>` URL fragments, stores only the new SHA-256 hash on `signature_requests`, and cancels pending reminders immediately once a party signs/declines/revokes or the agreement reaches any terminal state.

---

## ADR-027: Visibility/Focus-Aware ETag Unread Polling vs. WebSockets/SSE
- **Status:** Accepted (Phase 8)
- **Context:** Live notification badges need low server overhead without introducing stateful WebSocket connection affinity across multi-instance Node deployments yet.
- **Decision:** `Shell.jsx` polls `GET /api/v1/notifications/unread-count` every 45 seconds ONLY when `document.visibilityState === 'visible'` and `document.hasFocus()` are true, sending `If-None-Match` (`ETag`) so unchanged counts return lightweight `304 Not Modified` responses. Organization switches immediately clear cached ETag/counts and refetch for the new tenant.

---

## ADR-028: Zod v3 Defense-in-Depth Against `GHSA-mrhx-c7xc-m3w5` (Collection/String `.max()` + Body Limit)
- **Status:** Accepted (Sub-Phase 9.0 / Phase 8 Close-Out)
- **Context:** `npm audit` reports `GHSA-mrhx-c7xc-m3w5` on `zod < 4.6.6` (memory exhaustion while validating oversized constrained collections). Upgrading directly to Zod v4 is a major breaking API change across route validators, env parsing, and error formatters.
- **Decision:** Retain `zod@^3.24.2` while making the memory-exhaustion vector unreachable through layered bounds:
  1. Express global body parsers (`express.json({ limit: '1mb' })`, `express.urlencoded({ extended: true, limit: '1mb' })`) reject oversized payloads with `413 PAYLOAD_TOO_LARGE` (`entity.too.large` in `error.middleware.ts`) before Zod executes.
  2. Explicit `.max()` upper bounds on **every** `z.array(...)` and `z.string(...)` field across all validator schemas (`agreement.validator.ts`, `analytics.validator.ts`, `auth.validator.ts`, `dashboard.validator.ts`, `organization.validator.ts`, `user.validator.ts`, `notification.validator.ts`, and all new Phase 9 AI schemas).
  3. Automated boundary tests (`server/tests/unit/zod-bounds.test.ts`) verifying rejection of oversized collections, oversized strings, and `>1MB` HTTP bodies.
- **Consequences:** Preserves stable Zod v3 runtime behavior across all server tests while bounding input cardinality and payload bytes strictly below exhaustion thresholds. Re-evaluate Zod v4 upgrade alongside Express/Prisma major dependency bumps.

---

## ADR-029: AI Provider Adapter Interface (`GeminiProvider` + `FakeProvider`), Configuration Guard & Resilience
- **Status:** Accepted (Phase 9)
- **Decision:** Abstract model invocation behind `AIProvider` (`generate({ system, messages, jsonSchema, maxOutputTokens, temperature, timeoutMs, signal })`) with two concrete implementations: `GeminiProvider` (official `@google/genai` SDK, zero tools/functions, no hard-coded model names in code) and `FakeProvider` (deterministic testing & `AI_PROVIDER=fake` local dev). Calls enforce a 45s `AbortController` timeout, client-disconnect propagation, 1 retry with backoff on 429/5xx/timeout only, 1 JSON repair prompt retry on malformed model output before returning `502 AI_BAD_OUTPUT`, a 5-failure circuit breaker (`503 AI_CIRCUIT_OPEN`), and `503 AI_NOT_CONFIGURED` when key/model are missing.

---

## ADR-030: Pre-Provider PII Redaction, Secret Exclusion & Delimited Prompt Framing
- **Status:** Accepted (Phase 9)
- **Decision:** Before building AI prompts, `buildSafeAgreementContext()` selects only non-secret agreement metadata/clauses (never querying `SignatureRequest` invitation tokens, access codes, `AuditEvent` hashes, or S3 storage keys) and strips party names/emails. `redactText()` strips emails, phone numbers, SSNs, and labeled government IDs into `[REDACTED_EMAIL]`, `[REDACTED_PHONE]`, and `[REDACTED_GOV_ID]`. All user inputs and agreement bodies are enclosed inside `<UNTRUSTED_USER_INPUT>` / `<UNTRUSTED_AGREEMENT_DATA>` XML delimiters with system instructions to treat them as inert data only, and structured outputs are stripped/escaped against HTML/XSS and `javascript:` Markdown links.

---

## ADR-031: Deterministic Code-Computed Category Completeness Checklists
- **Status:** Accepted (Phase 9)
- **Decision:** Expected sections for each default agreement category are stored in `category_checklists` and evaluated deterministically in application code (`checklist.ts`) via keyword matching against normalized agreement clauses before calling the AI provider. The model receives only the pre-computed missing list to explain rationale and suggest sample clauses; it cannot alter checklist completeness status.

---

## ADR-032: AI Hard-Delete Privacy Cascade & Metadata-Only Logging Policy
- **Status:** Accepted (Phase 9)
- **Decision:** Unlike soft-deleted business agreements, `DELETE /ai/conversations/:id` and user account deletion (`DELETE /users/account`) permanently hard-delete `ai_conversations` and child `ai_messages` (`ON DELETE CASCADE`). Backend Pino logs record ONLY operational metadata (`organizationId`, `userId`, `agreementId`, `conversationId`, `mode`, `provider`, `model`, `latencyMs`, `inputTokens`, `outputTokens`, `status`, `errorCode`) and never log prompt text, agreement clauses, or AI replies.

---

## ADR-033: Streamed `busboy` Upload Pipeline & Partial Cleanup vs. Memory Buffering
- **Status:** Accepted (Phase 10)
- **Context:** Buffering arbitrary user uploads in `req.body` or `multer.memoryStorage()` permits RAM spikes and OOM DoS under concurrent multipart uploads.
- **Decision:** Use streaming `busboy` parsing in `attachment.service.ts` enforcing single-file field limits (`maxUploadBytes + 1` truncation detection -> `413 FILE_TOO_LARGE`) with active request abort cleanup (`req.on('aborted')`), early magic-byte inspection before downstream validation/S3 upload, and explicit `storageService.deleteObject()` cleanup whenever validation, DB insertion, quota check, or scanning fails.

---

## ADR-034: Multi-Layer File Validation & Content Sanitization (OOXML, PDF, Raster Images)
- **Status:** Accepted (Phase 10)
- **Context:** MIME headers and extensions are attacker-controlled. Active content (`.svg` XSS, OOXML macros/XXE/external `.rels`/embedded OLE, PDF `/JavaScript`/`/OpenAction`/`/Launch`/encryption, zip bombs) poses server and viewer risks.
- **Decision:** Reject `.svg`, double extensions, path traversal, and RTL overrides; verify genuine magic bytes; inspect `.docx`/`.xlsx` archives via `yauzl` enforcing compressed entry caps (max 50MB uncompressed, max 50:1 ratio, `<=500` entries), blocking `vbaProject.bin`, `TargetMode="External"`, `<!DOCTYPE`/`<!ENTITY`, and `oleObject*` entries; reject encrypted or active-action PDFs; and re-encode `.png`/`.jpg`/`.jpeg` uploads through `sharp` to strip EXIF/metadata and neutralize polyglot trailing payloads.

---

## ADR-035: Pluggable `MalwareScanner` Interface (`ClamAvScanner` TCP `INSTREAM` vs. Local Dev `SkippedScanner`)
- **Status:** Accepted (Phase 10)
- **Context:** Antivirus scanning is mandatory in production deployments while keeping local laptops lightweight without always requiring a 1GB+ virus database container.
- **Decision:** Abstract scanning behind `MalwareScanner` with `ClamAvScanner` (`SCANNER_MODE=clamav`, streaming chunks over TCP `INSTREAM` to `CLAMAV_HOST:CLAMAV_PORT`) and `SkippedScanner` (`SCANNER_MODE=skipped` default in local dev/CI, persisted visibly as `scan_status='SKIPPED'`). `docker-compose.yml` isolates ClamAV under `profiles: ["scan"]`. Any `INFECTED` result immediately deletes the object from S3 and returns `422 MALWARE_DETECTED`; failed ClamAV reachability in `clamav` mode fails closed with `503 SCANNER_UNAVAILABLE`.

---

## ADR-036: Presigned CORS S3 Delivery & Local `pdfjs-dist` (`isEvalSupported: false`) Preview
- **Status:** Accepted (Phase 10)
- **Context:** Streaming S3 binaries inline through Express creates Node event-loop bottlenecks and widens XSS/MIME-sniffing surface; meanwhile CDN-hosted PDF.js workers conflict with offline/CSP hardening.
- **Decision:** Serve both previews and downloads via short-lived (`<= 300s`) AWS SigV4 presigned S3 URLs carrying forced `ResponseContentType` and `ResponseContentDisposition` (`inline` for safe PDF/image/text previews, `attachment` otherwise) paired with S3 bucket CORS (`StorageService.ensureCorsBestEffort` configuring `PutBucketCors` for allowed app origins). `AttachmentPreviewModal.jsx` bundles `pdfjs-dist` with a self-hosted `/pdf.worker.min.mjs` (`0` external requests) and `isEvalSupported: false`, alongside `<img>` (`referrerPolicy="no-referrer"`) and plain `<pre>` text views.

---

## ADR-037: Snapshot Canonical Hashing v2 (`canonicalVersion: 2`) Backwards-Compatibility
- **Status:** Accepted (Phase 10)
- **Context:** Sealing supporting attachment manifests (`id`, `sanitizedFilename`, `sha256`, `fileSizeBytes`) into `AgreementVersion.contentHash` must not invalidate legacy Phase 5–9 versions computed without attachments.
- **Decision:** Introduce `canonical_version` on `agreement_versions` (`1` default, `2` when an attachment manifest is present at version creation or when frozen on send). Snapshot verification switches canonical payload construction on `canonicalVersion === 2`, guaranteeing lossless cryptographic continuity for every historical Phase 5–9 row.

---

## ADR-038: Non-Mutating Version Restore, Composite `btree_gin` Trigram Indexes & Phase 12 Controls
- **Status:** Accepted (Phase 10)
- **Decision:** Restoring version `vN` (`POST /agreements/:id/versions/:versionNumber/restore`) always spawns a new independent `DRAFT` agreement (new ID, new reference number, optional `Idempotency-Key`, omitting attachments/signatures/audit chain) rather than mutating historical versions or signed state. To restore sub-10ms 25k-row search after Phase 7 dropped standalone GIN indexes, declare `btree_gin` + `pg_trgm` in Prisma and add composite `(organization_id, title/reference_number gin_trgm_ops)` indexes. **Phase 12 Production Controls:** require `NODE_ENV=production` to terminate TLS at Nginx/CDN (`TRUST_PROXY`), enforce WAF/upload body ceilings, store KMS-managed S3 SSE keys, enable strict `SCANNER_MODE=clamav`, and enable Chromium sandbox (`PDF_ALLOW_NO_SANDBOX=false`).

---

## ADR-039: Fail-Closed Test Environment Isolation, Deterministic Factories & Sleep-Ban Policy
- **Status:** Accepted (Phase 11 Part 1 — Section 11A)
- **Context:** Shared dev resources (`agree2met_db`, Redis DB `/0`, S3 bucket `agree2met-dev`) risked destructive resets during test and E2E execution, and `@prisma/client` auto-loading `.env` could silently hijack test runners if `.env.test` was not prioritized before client construction. Meanwhile, fixed `setTimeout` and Playwright `waitForTimeout` calls introduced avoidable flakiness.
- **Decision:** Enforce fail-closed test isolation via `assertIsolatedTestEnvironment()` (`server/src/utils/test-guard.ts`) requiring `NODE_ENV=test`, `*_test` DB name, `*-test` bucket, and Redis DB `>= 1` / `_test` key prefix across Vitest setup, Playwright `global-setup.ts`, `test:prepare`, and BullMQ queues (`getBullmqPrefixOption()`). Load `server/.env.test` ahead of Prisma initialization, centralize entity creation in `server/tests/helpers/factories.ts`, ban `setTimeout`/`waitForTimeout` in tests via ESLint `no-restricted-syntax`, and instrument coverage via `@vitest/coverage-v8` with `retry: 0` locally.

---

## ADR-040: Programmatic Express Route-Policy Matrix & Cross-Tenant Anti-Enumeration
- **Status:** Accepted (Phase 11 Part 1 — Section 11B)
- **Context:** Route-by-route hand-written authorization tests can miss newly added endpoints, and subtle middleware ordering differences (e.g., running Zod body validation before role checks or returning `403` vs `404` across tenants) risk tenant/resource enumeration and confusing failure modes.
- **Decision:** Extract every registered HTTP method and path live from `app._router.stack` (`extractExpressRoutes`) and fail CI if any route lacks an entry in `ROUTE_POLICY_TABLE` (`server/tests/helpers/route-policy.ts`), verifying 7 personas, IDOR boundaries, mass-assignment rejection, and public signing isolation across all protected endpoints. Require role enforcement (`OWNER`/`ADMIN`/creator) before multipart or body validation on org/agreement write routes, mask cross-tenant and revoked/cancelled signing link accesses uniformly with `404` (`NotFoundError` / `INVALID_LINK`), and reject stale `/health/health` double-mounting in `app.ts`.

---

## ADR-041: Linear ReDoS-Free Sanitization, Pinned JWT Claims & Automated CI Security Gates
- **Status:** Accepted (Phase 11 Part 1 — Sections 11C & 11H)
- **Context:** Security static analysis (`eslint-plugin-security`) and runtime testing identified catastrophic backtracking risks (`security/detect-unsafe-regex`) in tag-stripping/redaction regexes, unpinned JWT `verify` claims, raw clause HTML interpolation in the PDF template (`agreement-pdf.template.ts`), missing `Retry-After` on auth limiters, and unguarded CRLF/SSR header paths.
- **Decision:** Replace nested/backtracking regexes in `sanitize.ts`, `redactor.ts`, and `notification-events.ts` with linear bounded parsers (`stripTagWithBodyLinear` and non-overlapping patterns), pin JWT `algorithms: ['HS256']`, `issuer: 'agree2met-auth'`, and `audience: 'agree2met-api'`, sanitize clause HTML inside PDF templates, enforce `Retry-After` + router-level signing portal cache/referrer headers + CRLF stripping on mail headers, and gate PRs in `.github/workflows/ci.yml` (`lint`, `lint:e2e`, `lint:security`, `security:scan`, runtime audit, client/server v8 coverage, and Playwright E2E).

---

## Shared Contracts Plan & API Synchronization

With both the backend (`server/`) and frontend (`client/`) utilizing TypeScript, Agree2Met establishes a robust shared contract strategy to guarantee schema parity without code duplication:

### 1. Contract Strategy & Single Source of Truth
- **Zod Schema Authoring:** All data models, request payloads (body, params, query), and response envelopes are formally defined using Zod schemas.
- **Static Type Extraction:** TypeScript types are derived directly from the Zod schemas via `z.infer<typeof Schema>`, eliminating dual-maintenance overhead:
  ```typescript
  export const CreateAgreementSchema = z.object({
    title: z.string().min(3).max(120),
    category_id: z.string().uuid(),
    parties: z.array(PartySchema).min(1),
  });
  export type CreateAgreementDto = z.infer<typeof CreateAgreementSchema>;
  ```
- **Monorepo / Shared Package Architecture:** In Phase 2/3, shared schemas will reside in `shared/contracts/` (or a workspace package `@agree2met/contracts`), consumed directly by both `server/src/validators/` and `client/src/services/`.

### 2. Runtime & Compile-Time Boundary Defense
- **Backend Entrypoint Defense:** Express validation middleware validates all incoming HTTP requests (`validateBody(Schema)`), rejecting invalid payloads with structured 400 Bad Request responses before reaching controller handlers.
- **Frontend Type Safety:** The client-side `apiClient` enforces return types corresponding to the standard API envelope: `ApiResponse<T> = { success: boolean; data: T; meta?: Record<string, unknown> }`.

---

## Frontend Service to Backend API Mapping

The following table maps the frontend service layer (`client/src/services/`) to the target REST API endpoints defined in `API_DOCUMENTATION.md`:

| Service Module | Function | HTTP Method | Endpoint Path | Request Payload / Params | Response Data | Current Status |
|---|---|---|---|---|---|---|
| **api.ts** | `getHealth()` | `GET` | `/api/v1/health` | None | `{ status, uptime, dependencies: { database, redis, storage, smtp } }` | **Implemented (Phase 1)** |
| **api.ts** | `sendTestEmail()` | `POST` | `/api/v1/dev/test-email` | `{ to: string, subject: string, text: string }` | `{ messageId, accepted: string[] }` | **Implemented (Phase 1)** |
| **authService.ts** | `login()` | `POST` | `/api/v1/auth/login` | `{ email, password }` | `{ user: { id, email, isEmailVerified, profile } }` | **Implemented (Phase 3)** |
| **authService.ts** | `register()` | `POST` | `/api/v1/auth/register` | `{ email, password, firstName, lastName, organizationName }` | `{ message }` | **Implemented (Phase 3)** |
| **authService.ts** | `logout()` | `POST` | `/api/v1/auth/logout` | None | `{ message: "Session terminated successfully." }` | **Implemented (Phase 3)** |
| **authService.ts** | `getCurrentUser()` | `GET` | `/api/v1/auth/me` | None | `{ user: UserProfile, organization: OrgSummary }` | **Implemented (Phase 3)** |
| **authService.ts** | `refreshToken()` | `POST` | `/api/v1/auth/refresh-token` | None (HttpOnly cookie) | Sets rotated cookies | **Implemented (Phase 3)** |
| **authService.ts** | `verifyEmail()` | `POST` | `/api/v1/auth/verify-email` | `{ token }` | `{ message }` | **Implemented (Phase 3)** |
| **authService.ts** | `forgotPassword()`| `POST` | `/api/v1/auth/forgot-password` | `{ email }` | `{ message }` | **Implemented (Phase 3)** |
| **authService.ts** | `resetPassword()` | `POST` | `/api/v1/auth/reset-password` | `{ token, password }` | `{ message }` | **Implemented (Phase 3)** |
| **authService.ts** | `getSessions()` | `GET` | `/api/v1/auth/sessions` | None | `{ sessions: SessionItem[] }` | **Implemented (Phase 3)** |
| **authService.ts** | `revokeSession()` | `DELETE`| `/api/v1/auth/sessions/:id` | Route param: `id` | `{ message }` | **Implemented (Phase 3)** |
| **userService.ts** | `getProfile()` | `GET` | `/api/v1/users/profile` | None | `{ profile: UserProfile }` | **Implemented (Phase 3)** |
| **userService.ts** | `updateProfile()` | `PUT` | `/api/v1/users/profile` | `{ displayName, jobTitle, timezone, ... }` | `{ profile: UserProfile }` | **Implemented (Phase 3)** |
| **userService.ts** | `uploadAvatar()` | `POST` | `/api/v1/users/avatar` | Multipart FormData: `avatar` | `{ avatarUrl }` | **Implemented (Phase 3)** |
| **userService.ts** | `changePassword()`| `PUT` | `/api/v1/users/password` | `{ currentPassword, newPassword }` | `{ message }` | **Implemented (Phase 3)** |
| **userService.ts** | `exportData()` | `POST` | `/api/v1/users/export-data` | None | `{ export: UserExportData }` | **Implemented (Phase 3)** |
| **userService.ts** | `deleteAccount()` | `DELETE`| `/api/v1/users/account` | `{ confirmation: "DELETE", password }` | `{ message }` | **Implemented (Phase 3)** |
| **organizationsService**| `getOrgSettings()`| `GET` | `/api/v1/organizations/:id` | Route param: `id` | `{ organization: OrgDetails }` | **Implemented (Phase 3)** |
| **organizationsService**| `getMembers()` | `GET` | `/api/v1/organizations/:id/members` | Route param: `id` | `{ members: MemberItem[], invitations: InvitationItem[] }` | **Implemented (Phase 3)** |
| **organizationsService**| `inviteMember()` | `POST` | `/api/v1/organizations/:id/members` | `{ email, role }` | `{ invitation: InvitationItem }` | **Implemented (Phase 3)** |
| **organizationsService**| `updateMemberRole()`| `PATCH`| `/api/v1/organizations/:id/members/:memberId`| `{ role }` | `{ member: MemberItem }` | **Implemented (Phase 3)** |
| **organizationsService**| `removeMember()` | `DELETE`| `/api/v1/organizations/:id/members/:memberId`| Route param: `memberId` | `{ message }` | **Implemented (Phase 3)** |
| **dashboardService.ts**| `getStats()` | `GET` | `/api/v1/dashboard/stats` | None | `{ total, completed, running, completionRate, ... }` | **Implemented (Phase 4)** |
| **dashboardService.ts**| `getActivity()` | `GET` | `/api/v1/dashboard/activity` | Query: `?limit=&type=&cursor=` | `{ activities: ActivityItem[], nextCursor, hasMore }`| **Implemented (Phase 4)** |
| **dashboardService.ts**| `getDeadlines()` | `GET` | `/api/v1/dashboard/deadlines` | Query: `?days=14` | `{ count, deadlines: DeadlineItem[] }` | **Implemented (Phase 4)** |
| **dashboardService.ts**| `getRecent()` | `GET` | `/api/v1/dashboard/recent` | Query: `?limit=5` | `{ agreements: AgreementListItem[] }` | **Implemented (Phase 4)** |
| **analyticsService.ts**| `getOverview()` | `GET` | `/api/v1/analytics/overview` | Query: `?from=&to=&granularity=` | `{ summary, timeSeries, statusDistribution, ... }` | **Implemented (Phase 4)** |
| **analyticsService.ts**| `exportCsv()` | `GET` | `/api/v1/analytics/export.csv` | None | Stream text/csv attachment with formula defense | **Implemented (Phase 4)** |
| **agreementsService.ts**| `getCategories()` | `GET` | `/api/v1/agreement-categories` | None | `{ categories: CategoryItem[] }` | **Implemented (Phase 4)** |
| **agreementsService.ts**| `getAgreements()` | `GET` | `/api/v1/agreements` | Query: `?status=&categoryId=&search=&page=&limit=`| `{ agreements: AgreementListItem[], meta }` | **Implemented (Phase 4)** |
| **agreementsService.ts**| `getAgreementById()`| `GET` | `/api/v1/agreements/:id` | Route param: `id` | `{ agreement: AgreementDetail, auditTrail }` | **Implemented (Phase 4)** |
| **agreementsService.ts**| `createAgreement()` | `POST` | `/api/v1/agreements` | Agreement DTO | `{ agreement: AgreementDetail }` | **Implemented (Phase 5)** |
| **agreementsService.ts**| `updateAgreement()` | `PUT` | `/api/v1/agreements/:id` | Agreement DTO | `{ agreement: AgreementDetail }` | **Implemented (Phase 5)** |
| **agreementsService.ts**| `transitionState()`| `PATCH`| `/api/v1/agreements/:id/status` | `{ status }` | `{ agreement: AgreementDetail }` | **Implemented (Phase 5)** |
| **agreementsService.ts**| `archiveAgreement()`| `POST`| `/api/v1/agreements/:id/archive`| None | `{ agreement: AgreementDetail }` | **Implemented (Phase 5)** |
| **agreementsService.ts**| `bulkAction()` | `POST` | `/api/v1/agreements/bulk` | `{ action, agreementIds }` | `{ action, successCount, failureCount, successful, failed }` | **Implemented (Phase 6)** |
| **documentsService.ts** | `requestPdf()` | `POST` | `/api/v1/agreements/:id/documents/pdf` | `{ versionNumber, templateVersion }` | `{ data: AgreementDocumentItem }` | **Implemented (Phase 6)** |
| **documentsService.ts** | `downloadDocument()`| `GET` | `/api/v1/documents/:id/download` | None | `{ downloadUrl, filename }` | **Implemented (Phase 6)** |
| **documentsService.ts** | `listOrganizationDocuments()`| `GET` | `/api/v1/documents` | Query: `?page=&limit=&status=&search=` | `{ documents: AgreementDocumentItem[], pagination }` | **Implemented (Phase 6)** |
| **agreementsService.ts**| `sendAgreementForSignature()`| `POST`| `/api/v1/agreements/:id/send` | `{ expiryDays, message }` | `{ agreement, invitationsSent, totalSigners }` | **Implemented (Phase 7)** |
| **agreementsService.ts**| `getSigningStatus()` | `GET` | `/api/v1/agreements/:id/signing-status` | Route param: `id` | `{ agreementId, status, participants: [...] }` | **Implemented (Phase 7)** |
| **agreementsService.ts**| `resendInvitation()` | `POST` | `/api/v1/agreements/:id/invitations/:partyId/resend` | Route params: `id`, `partyId` | `{ invitation }` | **Implemented (Phase 7)** |
| **agreementsService.ts**| `revokeInvitation()` | `DELETE`| `/api/v1/agreements/:id/invitations/:partyId` | Route params: `id`, `partyId` | `{ success: true }` | **Implemented (Phase 7)** |
| **agreementsService.ts**| `cancelAgreement()` | `POST` | `/api/v1/agreements/:id/cancel` | `{ reason }` | `{ agreement }` | **Implemented (Phase 7)** |
| **signingService.ts**   | `openSigning()` | `POST` | `/api/v1/signing/open` | `{ token, accessCode }` | `{ session: SigningSession }` | **Implemented (Phase 7)** |
| **signingService.ts**   | `giveConsent()` | `POST` | `/api/v1/signing/consent` | `{ token }` | `{ success: true, consentedAt }` | **Implemented (Phase 7)** |
| **signingService.ts**   | `signDocument()` | `POST` | `/api/v1/signing/sign` | `{ token, signatureType, signatureImageBase64, ... }` | `{ success: true, status, signedAt }` | **Implemented (Phase 7)** |
| **signingService.ts**   | `declineDocument()` | `POST` | `/api/v1/signing/decline` | `{ token, reason }` | `{ success: true, status, declinedAt }` | **Implemented (Phase 7)** |
| **signingService.ts**   | `submitReview()` | `POST` | `/api/v1/signing/review` | `{ token, decision, comment }` | `{ success: true, decision }` | **Implemented (Phase 7)** |
| **notificationsService.ts** | `list()` / `pollUnreadCount()` / `markRead()` / `markUnread()` / `markAllRead()` / `remove()` | `GET`, `POST`, `DELETE` | `/api/v1/notifications*` | Cursor pagination, `If-None-Match` (`ETag`), read/delete mutations | Paginated items, `{ unreadCount }` / `304 Not Modified` | **Implemented (Phase 8)** |
| **preferencesService.ts** | `getPreferences()` / `updatePreferences()` | `GET`, `PUT` | `/api/v1/notifications/preferences` | `{ settings, events }` | 14-event matrix, settings & security email policy | **Implemented (Phase 8)** |
| **remindersService.ts** | `listAgreementReminders()` / `createAgreementReminder()` / `cancelReminder()` / `listOrgReminders()` / `getOrgDefaults()` / `updateOrgDefaults()` | `GET`, `POST`, `PUT`, `DELETE` | `/api/v1/agreements/:id/reminders`, `/api/v1/reminders*`, `/api/v1/organizations/:id/reminder-defaults` | Manual schedule / calendar range / org reminder policy | Reminder items & org reminder defaults | **Implemented (Phase 8)** |
| **aiService.ts** | `draftClause()`, `explainClause()`, `summarize()`, `reviewRisks()`, `chat()`, `listConversations()`, `getOrgAiSettings()`, `updateOrgAiSettings()` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | `/api/v1/ai/*`, `/api/v1/organizations/:id/ai-settings` | Prompt / clause / redacted agreement context (`AbortSignal`) | Structured JSON per mode, immutable disclaimer, deterministic checklist gaps | **Implemented (Phase 9)** |
| **attachmentsService.ts** | `listAttachments()`, `uploadAttachment()`, `getDownloadUrl()`, `deleteAttachment()`, `listUnifiedLibrary()`, `getStorageUsage()`, `getOrgStorageSettings()`, `updateOrgStorageSettings()` | `GET`, `POST`, `PUT`, `DELETE` | `/api/v1/agreements/:id/attachments*`, `/api/v1/documents/library`, `/api/v1/documents/storage-usage`, `/api/v1/organizations/:id/storage-settings` | Streamed multipart file (`XHR` progress + abort), query filters, quota DTO | Attachment manifests, `<=300s` presigned URLs, unified library & storage usage | **Implemented (Phase 10)** |
| **integrityService.ts** | `triggerCheck()`, `listChecks()`, `pollUntilComplete()`, `computeFileSha256Browser()` | `POST`, `GET` | `/api/v1/agreements/:id/integrity-check`, `/api/v1/agreements/:id/integrity-checks` | Agreement ID / client `File` (`crypto.subtle`) | Queued & completed `IntegrityCheck` records + browser SHA-256 checksum | **Implemented (Phase 10)** |
| **agreementsService.ts** | `compareVersions()`, `restoreVersion()` | `GET`, `POST` | `/api/v1/agreements/:id/versions/compare`, `/api/v1/agreements/:id/versions/:versionNumber/restore` | `?v1=&v2=` / `Idempotency-Key` | Structured clause word diff & new independent `DRAFT` agreement | **Implemented (Phase 10)** |
| **signingService.ts** | `downloadAttachment()` | `POST` | `/api/v1/signing/attachments/:attachmentId/download` | `{ token }` | Presigned `<=300s` URL for signer attachment download | **Implemented (Phase 10)** |

---

## ADR-042: Phase 11 Part 2 Verification Tooling, Load Targets & Visual Snapshot Policy

### Context
Section 11D–11F requires reproducible performance baselines at 25,000 agreements, frontend Core Web Vitals budgets, WCAG 2.2 AA accessibility sweeps, and cross-browser E2E workflows.

### Decision
1. **Load Generation (`k6`):** Standardized on Grafana `k6` (Docker `grafana/k6` or local binary) orchestrated by `server/scripts/perf/run-k6-all.ts`, supplemented by Node scripts (`bench-scenarios.ts`) for BullMQ PDF concurrency, 10,000 due reminders, and 10 MB concurrent uploads where multi-step DB/queue instrumentation is required. Rate limits use dedicated bypass/separate keys during load benchmarks plus one explicit rate-limit enforcement verification pass.
2. **Performance & Bundle Targets (Local Developer Baselines):** p95 `< 300 ms` reads, `< 500 ms` writes, `< 400 ms` public signing, `< 0.5%` errors at 50 VUs (`70/30` read/write); Lighthouse budgets: landing initial JS `<= 250 KB gzip` and `LCP <= 2.5 s` with route-level `React.lazy()` code splitting.
3. **Accessibility & Visual Baselines:** Use `@axe-core/playwright` across Chromium + responsive geometry checks across `375/768/1024/1280/1440` px in light/dark themes, plus cross-browser smoke on Chromium, Firefox, and WebKit. Commit Playwright screenshot baselines selectively for 10 representative pages with bounded pixel tolerance (`ops/visual` / `e2e/a11y-responsive.spec.ts-snapshots/`), updated deliberately via `--update-snapshots`.

---

## ADR-043: Separated Liveness/Readiness Probes, End-to-End RequestId Context & DB Outage 503 Semantics

### Context
Container orchestrators and load balancers must distinguish a wedged event loop from transient backing-service outages (especially Redis or SMTP degradation), and operators must correlate slow/failed async jobs back to originating HTTP requests.

### Decision
1. **Probe Split:** Keep `/health` (`GET /api/v1/health`) as the full dependency check, and add `/health/live` (zero-I/O process alive response) and `/health/ready` (checks `database && redis && storage` with a `2500ms` timeout, treating `smtp` non-fatally as `200 ready_degraded_smtp`).
2. **Request ID Context Propagation:** Bind `req.id` (`X-Request-Id`) via `AsyncLocalStorage` (`server/src/utils/request-context.ts`) mixed automatically into Pino JSON logs, attached to BullMQ job payloads (`enqueueTransactionalEmail`, `enqueuePdfGeneration`, `enqueueIntegrityCheck`), and restored in all 4 BullMQ workers via `runWithRequestId()`.
3. **Availability vs Auth Error Separation:** `authenticate` must forward `isDatabaseAvailabilityError(err)` (`PrismaClientInitializationError`, `P1001`/`P1002`/`P1008`/`P1017`/`P2024`/`57P01`) to `errorHandlerMiddleware` (`503 SERVICE_UNAVAILABLE`) instead of masking database outages as `401 UNAUTHORIZED`.

---

## ADR-044: Guarded Recovery Drills, Fast-Fail Outbox Recovery & Proposed Phase 12 RPO/RTO Targets

### Context
Backup/restore, failure-injection, and historical schema upgrade scripts run destructive actions (`DROP DATABASE`, bucket purge, container stops) that must never reach non-test environments, and Redis outages must neither stall API writes nor silently orphan Postgres outbox rows.

### Decision
1. **Fail-Closed Ops Scripts (`ops/recovery/`):** All recovery drills validate `_test` / `-test` naming and non-zero Redis DB index in both PowerShell wrappers and `assertIsolatedTestEnvironment()`, refusing execution on non-test targets unless `-AllowNonTest` / `--allow-non-test` is explicitly supplied.
2. **Fast-Fail Queueing & Outbox Catch-Up:** Bound BullMQ producer enqueue calls (`enqueueWithFastFail`, `2500ms` timeout + disconnected status check) so Redis outages commit notification outbox rows cleanly without stalling HTTP requests, while `sweepDueDeferredEmails()` recovers stale `PENDING` (`attemptCount: 0`) rows newest-first once Redis returns.
3. **Phase 12 Recovery Targets:** Based on Section 11G drill timings (2m 23s full restore of 25k agreements + 5,467 objects), adopt **RPO <= 15 minutes** (continuous PostgreSQL WAL/PITR + object versioning) and **RTO <= 30 minutes** (infrastructure restore + smoke check), and track an admin dead-letter inspection UI as a Phase 12 operational deliverable.

---

## ADR-045: Standardize Runtime & CI on Node.js 24 LTS

### Context
CI workflows originally targeted Node.js 20, which reached End-of-Life (and triggers deprecation warnings from `@aws-sdk/client-s3` requiring Node `>= 22`), while local development and QA verification run on Node.js `24.14.1` LTS. Running different major Node versions between developer machines and GitHub Actions introduces avoidable runtime and dependency divergence.

### Evaluated Alternatives
1. **Node.js 24 LTS across local, `.nvmrc`, `engines`, and CI (Selected)**
2. Node.js 22 LTS across local and CI

### Decision
Standardize on **Node.js 24 LTS** (`>=24.0.0`) across `.nvmrc`, root/client/server `package.json` `engines`, and all GitHub Actions `actions/setup-node` steps (superseding the `Node.js v20 LTS` baseline in ADR-001).

### Consequences
- All local lint, typecheck, build, unit, and Playwright E2E gates execute on the exact same Node major (`24`) as GitHub Actions.
- Any future container base images must use `node:24-alpine` / `node:24-slim` (or `mcr.microsoft.com/playwright` matching the Playwright package version).

---

## ADR-046: Hardened Headless Chromium PDF Worker Sandbox & Seccomp Profile

### Context
The PDF generation worker renders user-authored HTML snapshots into executed PDFs using headless Chromium (`puppeteer`). Running Chromium inside an unprivileged container (`USER node`, `--cap-drop=ALL`, `--security-opt no-new-privileges:true`, `--read-only`) fails under Docker's default seccomp profile because Docker's default profile restricts `clone`/`unshare`/`setns` user-namespace creation without `CAP_SYS_ADMIN`, and `--no-zygote` conflicts with Chromium's sandboxed Zygote launcher.

### Evaluated Alternatives
1. **Chromium user-namespace sandbox ENABLED with a dedicated allowlist seccomp profile (`docker/chromium-seccomp.json`), Zygote active, non-root user, read-only rootfs, all capabilities dropped (Selected)**
2. Disable Chromium sandbox via `PDF_ALLOW_NO_SANDBOX=true` + `PDF_ALLOW_NO_SANDBOX_IN_PROD=true` (Fallback only for host kernels with AppArmor/userns restrictions disabled)

### Decision
- Keep Chromium sandbox **enabled by default** (`PDF_ALLOW_NO_SANDBOX=false`, `--no-zygote` omitted unless `--no-sandbox` is enabled).
- Run `pdf-worker` with `USER node`, `read_only: true`, bounded `tmpfs` (`/tmp` and `/dev/shm`), `cap_drop: [ALL]`, `no-new-privileges:true`, CPU/memory/`pids_limit` caps, `seccomp: docker/chromium-seccomp.json` (`defaultAction: SCMP_ACT_ERRNO`), JS execution disabled (`setJavaScriptEnabled(false)`), and network request interception (`abort` on non-`data:`/`about:blank` URLs).
- Keep the fail-closed production guard requiring `PDF_ALLOW_NO_SANDBOX_IN_PROD=true` if `--no-sandbox` is ever enabled. If deployed on a Linux kernel that blocks unprivileged user namespaces (e.g., restrictive Ubuntu AppArmor userns), `--no-sandbox` is permitted ONLY alongside all compensating controls above plus internal-network/storage-only egress restrictions.

### Consequences
- Verified empirically inside `agree2met-worker:phase12` that Chromium sandbox + Zygote launches and renders PDFs under `--read-only --cap-drop=ALL --security-opt no-new-privileges:true --security-opt seccomp=docker/chromium-seccomp.json`.
- Any residual risk when falling back to `--no-sandbox` on restricted kernels is mitigated by non-root execution, read-only rootfs, zero Linux capabilities, dropped privileges, PIDs/resource limits, disabled JS, and egress isolation.

---

## ADR-047: Private GHCR Commit-SHA Releases, Expand/Contract Migrations & Auto-Rollback Deploys

### Context
Mutable Docker tags such as `:latest` make rollbacks ambiguous and allow unreviewed rebuilds to drift into production, while automated container rollback cannot safely downgrade destructive SQL schema changes. Existing repository milestone tags (`phase-*`) must also never accidentally trigger live deployments.

### Evaluated Alternatives
1. **Commit-SHA-only GHCR image tags triggered strictly by `main` release workflow (`ghcr-release.yml`) and deployed exclusively via `v*.*.*` tags or explicit 40-char SHA `workflow_dispatch` (`deploy.yml` + `ops/deploy.sh`) with expand/contract backward-compatible migrations (Selected)**
2. Rolling `:latest` tags with manual SSH docker compose pulls

### Decision
- `.github/workflows/ghcr-release.yml` runs on `push` to `main`, executes client/server lint/typecheck/unit checks + `VITE_APP_MODE=real` bundle verification + Gitleaks + OSV-Scanner + Trivy (`CRITICAL,HIGH`, `--ignore-unfixed`) + `verify-images.sh`, and pushes private GHCR images tagged exclusively with `${GITHUB_SHA}`, recording immutable `@sha256:` digests in the Job Summary.
- `.github/workflows/deploy.yml` triggers only on `v*.*.*` semantic tags or manual `workflow_dispatch` requiring a validated 40-char hex SHA (`phase-*` tags never trigger deploys). Staging runs an automated post-deploy OWASP ZAP baseline scan (`zap-baseline-staging` artifact); production is gated behind GitHub Environment `production` manual approval.
- `ops/deploy.sh` acquires `flock` lock `/var/lock/agree2met-deploy.lock`, enforces pinned SSH `known_hosts` (`StrictHostKeyChecking=yes` from CI), runs preflight (`node dist/ops/preflight.js`) + `prisma migrate deploy` (never `migrate dev` or seed), gates on `/health/ready` + `OPS_TOKEN` checks + login/`X-API-Version`/owner API smoke tests, tracks state in `/var/lib/agree2met/current-<env>.sha` and `deploy-history-<env>.jsonl`, and automatically rolls back to the previous SHA if readiness or smoke fails.
- All database migrations must follow **expand/contract** backward compatibility across adjacent releases so automatic container rollback remains safe.

### Consequences
- Deployments and rollbacks are deterministic and auditable down to exact image digests.
- Breaking schema contractions require a two-release deploy cycle (expand first, contract only after rollback window closes).

---

## ADR-048: Encrypted Restic Off-Bucket Backups, Minimal Public `/health/ready` & Idempotent Host Hardening

### Context
Production backups must protect both PostgreSQL state and S3/R2 document inventory in an encrypted, off-bucket location without silently degrading past unnoticed failures, while public `/health/ready` probes must remain minimal to avoid exposing backend infrastructure topology externally.

### Evaluated Alternatives
1. **Nightly encrypted `pg_dump -Fc` + S3 manifest/mirror to a SEPARATE R2 bucket via Restic (7d/4w/6m retention, `restic check`, 26h staleness alert, optional WAL archiving trade-off documented), `OPS_TOKEN`-gated `/health/ready` diagnostics, and idempotent Ubuntu host hardening + monitoring scripts (Selected)**
2. Single-bucket snapshots with unauthenticated detailed readiness JSON

### Decision
- `ops/backup.sh` and `ops/restore.sh` store client-side encrypted Restic archives in a strictly separate bucket (`RESTIC_REPOSITORY != PRIMARY_STORAGE_BUCKET`), enforce `7` daily / `4` weekly / `6` monthly retention, verify integrity via `restic check`, track `/var/lib/agree2met/last-backup-status.json`, alert via webhook/email on failure or age `> 26h`, and are validated in CI via `.github/workflows/backup-restore-drill.yml`.
- **Honest RPO/RTO disclosure:** Nightly dumps establish an **RPO of up to 24 hours** and **RTO <= 30 minutes**. Reaching **RPO <= 15 minutes** requires adding PostgreSQL continuous WAL archiving (WAL-G / pgBackRest), documented in `docs/RUNBOOK.md` with its operational/API cost trade-offs.
- `readinessController` (`GET /health/ready` and `/api/v1/health/ready`) returns strictly `{ status: 'ready' }` (or `503 SERVICE_UNAVAILABLE` with empty details) unless a timing-safe matching `OPS_TOKEN` (`Authorization: Bearer` or `X-Ops-Token`) is supplied.
- `ops/monitor.sh` monitors disk, memory, container restarts, backup age, TLS cert expiry, and plain-`node` BullMQ queue depth/failed jobs (`ops/requeue-failed-jobs.mjs --counts --json`); `ops/hardening/harden-ubuntu.sh` configures non-root `deploy` user, key-only SSH, UFW (`22/80/443`), `fail2ban`, `unattended-upgrades`, Docker `json-file` limits, NTP, swap, and weekly Docker image pruning.

### Consequences
- Automated CI (`backup-restore-drill.yml` and `shellcheck.yml`) continuously verifies backup/restore integrity and shell script safety without requiring a persistent server, while live server/R2/email checks stay gated on owner infrastructure provisioning.
