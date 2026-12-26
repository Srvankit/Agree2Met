# Agree2Met — Signing Portal & Template Library Data Source Matrix

> **Audit Basis:** UI Phase 7 (`feat/frontend-transformation`, baseline `46041b9`).  
> **Scope:** Read-only inspection of `server/src/api/routes/signing.routes.ts`, `server/src/api/controllers/signing.controller.ts`, `server/src/services/signing.service.ts`, `server/src/api/routes/category.routes.ts`, `server/src/api/controllers/agreement.controller.ts`, `server/src/services/agreement.service.ts`, `server/src/validators/agreement.validator.ts`, and `server/src/app.ts`.  
> **Policy:** No backend routes, controllers, services, or Prisma schemas were modified during UI Phase 7. Do **not** fabricate unsupported features or simulate template persistence in `localStorage` in real mode.

---

## 1. External Signing Portal Endpoints

**Router mount:** `/api/v1/signing` (`server/src/app.ts:109`)  
**Middleware (`server/src/api/routes/signing.routes.ts`):**
- Security headers on **every** response (including errors): `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`, `Expires: 0`, `Referrer-Policy: no-referrer`.
- Dual rate limiters: `signingRateLimiter` (per IP) + `signingTokenRateLimiter` (per token hash).
- Token accepted via `req.body.token` or `X-Signing-Token` header (`signing.controller.ts:15`). Client sends both.

| # | UI Action | Method & Endpoint | Request Payload | Key Response Fields (`res.data`) | Error Codes / Statuses |
|---|---|---|---|---|---|
| 1 | Open signing session / verify access code | `POST /api/v1/signing/open` | `{ token, accessCode? }` | Access code gate: `{ requiresAccessCode: true, partyName, companyName, agreementTitle }` · Open session: `{ requiresAccessCode: false, agreementId, versionNumber, title, referenceNumber, status, finalizingDocument, contentHash, effectiveDate, expirationDate, parties[], clauses[], paymentTerms, attachments[], participant { id, name, companyName, email, role, signingSequence, status, consentedAt, signedAt }, consentText, identityNotice, signatureRecordNotice, consentTextVersion, consentTextSha256 }` | `404 INVALID_LINK` (unknown, deleted, revoked, or cancelled — unified anti-enumeration message), `410 INVITATION_EXPIRED`, `410 INVITATION_DECLINED`, `409 WAITING_FOR_PREVIOUS_SIGNER` (with `details[0]`), `401` (invalid access code), `429 ACCESS_CODE_LOCKED` (after 5 failed attempts; creator security email sent), `429` (rate limit) |
| 2 | Record affirmative electronic consent | `POST /api/v1/signing/consent` | `{ token, consentTextVersion?: 'v1' }` | `{ success: true, consentedAt, consentTextSha256 }` | `404 INVALID_LINK`, `410 INVITATION_EXPIRED`, `409 ALREADY_SIGNED` |
| 3 | Submit electronic signature | `POST /api/v1/signing/sign` | `{ token, signatureType: 'DRAWN' \| 'TYPED' \| 'UPLOADED', typedName?, signatureData?, documentHash?, fontId? }` | `{ agreementId, partyId, status: 'PARTIALLY_SIGNED' \| 'COMPLETED', signedAt }` | `422 VALIDATION_ERROR` (typed name < 2 chars or missing image), `422 CONSENT_REQUIRED`, `409 ALREADY_SIGNED`, `409 DOCUMENT_HASH_MISMATCH`, `409 SEQUENTIAL_ORDER_CONFLICT`, `410 INVITATION_INVALID`, `410 AGREEMENT_UNAVAILABLE`, `404 INVALID_LINK` |
| 4 | Decline to sign | `POST /api/v1/signing/decline` | `{ token, reason }` (`reason.trim().length >= 5`) | `{ success: true, status: 'REJECTED', declinedAt }` | `400` (reason < 5 chars), `404 INVALID_LINK`, `409 ALREADY_SIGNED` |
| 5 | Submit reviewer decision (`role === 'REVIEWER'` only) | `POST /api/v1/signing/review` | `{ token, decision: 'APPROVED' \| 'CHANGES_REQUESTED', comment? }` (comment >= 5 chars when requesting changes) | `{ success: true, decision }` | `400` (non-reviewer or short comment on changes requested), `404 INVALID_LINK` |
| 6 | Download executed PDF | `POST /api/v1/signing/download` | `{ token }` | `{ downloadUrl, filename, fileSizeBytes, sha256 }` (5-min presigned URL) | `400` (agreement not `COMPLETED`), `409 DOCUMENT_FINALIZING` (no `READY` `EXECUTED_PDF` yet), `404 INVALID_LINK` |
| 7 | Download/preview supporting attachment | `POST /api/v1/signing/attachments/:attachmentId/download` | `{ token, disposition: 'inline' \| 'attachment' }` | `{ downloadUrl, filename, mimeType, fileSizeBytes, sha256 }` (5-min presigned URL) | `401` (access-code session without consent), `404 INVALID_LINK`, `404` (attachment not found/clean) |

### Explicitly Unsupported Signing Capabilities (Do Not Fabricate)
- **No OTP / SMS / email verification-code resend endpoint** exists — only optional sender-set `accessCode` verified on `POST /signing/open`.
- **No standalone invitation resend action** for external signers — users must contact the agreement sender.
- **No signature-pad image persistence** across sessions or auto-generated signature graphics.
- **No `APPROVER` dedicated decision endpoint** — `submitReview` explicitly restricts to `sigReq.role === 'REVIEWER'` (`signing.service.ts:1164`).
- **No certificate-based PKI digital signature / eIDAS / ESIGN / UETA compliance claim** — backend returns explicit `SIGNATURE_RECORD_NOTICE` stating it is a basic electronic signature record.

---

## 2. Signing Session Lifecycle & Error Semantics

| Portal State | Trigger | User-Safe Copy / Action |
|---|---|---|
| `loading` | Initial fetch or access-code verification | Skeleton card + "Loading signing session…" |
| `access_code` | `openSigning` returns `{ requiresAccessCode: true }` or `401` | Access code form (zero attempt-bypass; 5-attempt lockout enforced server-side) |
| `waiting` | `409 WAITING_FOR_PREVIOUS_SIGNER` | Sequential signing notice showing current/your turn if returned in `details[0]` |
| `expired` | `410 INVITATION_EXPIRED` | Explain link expired; instruct signer to ask sender to resend |
| `declined` | `410 INVITATION_DECLINED` or `session.status === 'DECLINED'` | Confirmation that agreement was declined and sender notified |
| `rate_limited` | `429` or `429 ACCESS_CODE_LOCKED` | Lockout/rate-limit explanation; zero raw token or retry hammering |
| `network_error` | `statusCode === 0` | Offline notice + safe Retry button |
| `invalid` | Missing token, `404 INVALID_LINK` (revoked/cancelled/deleted/unknown), or unexpected `5xx` | Generic anti-enumeration message (`GENERIC_INVALID_LINK_MESSAGE`) |
| `ready` — Step 0 (`Consent`) | `status` in `SENT`/`VIEWED`, not yet consented | Un-preselected consent checkbox + `identityNotice` + `signatureRecordNotice` |
| `ready` — Step 1 (`Review`) | `hasConsented` or `status === 'CONSENTED'` | Agreement document snapshot + safe attachment download/preview + decline/review/continue |
| `ready` — Step 2 (`Sign`) | User clicks `Continue to signature` (`SIGNER`/`APPROVER`) | `Draw`, `Type`, `Upload` tabs (only these 3 supported methods) + notices |
| `ready` — Step 3 (`Complete`) | `hasSigned` or `status === 'SIGNED'` | Strictly distinguishes: (a) **Partial / awaiting others** (NO download button), (b) **Completed & finalizing PDF** (`Check PDF status` button only), (c) **Completed & READY** (`Download Executed PDF` button) |

---

## 3. Agreement Categories & Starter Clauses (Template Library Reality)

**Router mounts (`server/src/app.ts:106-107`):** Both `/api/v1/agreement-categories` and `/api/v1/categories` mount `categoryRouter`.  
**Auth middleware (`server/src/api/routes/category.routes.ts:7`):** `authenticate`, `requireOrgMember`. Mutations require `requireRole(['OWNER', 'ADMIN'])`.

| # | UI Action | Method & Endpoint | Request Payload | Key Response Fields (`res.data`) | Auth / Constraints |
|---|---|---|---|---|---|
| 1 | List categories (system defaults + org custom) | `GET /api/v1/categories` | — (header `X-Organization-ID`) | `Array<{ id, name, slug, iconName, description?, isSystemDefault, _count: { templateClauses } }>` | Org member |
| 2 | Create org category | `POST /api/v1/categories` | `{ name (2..100), slug (^[a-z0-9-]+$), description? (<=500), iconName? (default 'FileText') }` | Created `CategoryItem` (`201`) | `OWNER` / `ADMIN`; `409` on duplicate slug |
| 3 | Update org category | `PUT /api/v1/categories/:id` | `{ name?, description?, iconName? }` | Updated `CategoryItem` | `OWNER` / `ADMIN`; `403` on system defaults |
| 4 | Delete org category | `DELETE /api/v1/categories/:id` | — | Deleted `CategoryItem` | `OWNER` / `ADMIN`; `403` on system defaults; `409` if in use by active agreements |
| 5 | List starter clauses for a category | `GET /api/v1/categories/:id/template-clauses` | — | `Array<{ id, sectionNumber, title, content, isMandatory, displayOrder }>` | **RELEASE BLOCKER:** Backend does NOT verify caller `organizationId` (`agreement.service.ts:1738`) |
| 6 | Add starter clause to org category | `POST /api/v1/categories/:id/template-clauses` | `{ sectionNumber, title, content (sanitized server-side), isMandatory, displayOrder }` | Created `CategoryClauseItem` (`201`) | `OWNER` / `ADMIN`; `403` on system defaults |

### Explicitly Unsupported Template Capabilities (Do Not Fabricate)
- **NO standalone `AgreementTemplate` Prisma model** — only `AgreementCategory` and `AgreementCategoryClause`.
- **NO `PUT` or `DELETE` endpoints for individual starter clauses** — admins can append new clauses to org-owned categories, not edit/reorder/delete existing clauses.
- **NO multi-field template defaults** (no default payment schedule, milestones, party roles, signing order, or expiration offset).
- **NO template usage counts, popularity rankings, "verified by legal" badges, or template versions.**
- **NO `localStorage` fallback in real mode** — real mode queries and mutates the Express API exclusively.

---

## 4. Known Production Release Blocker (Unmodified)

- **`server/src/services/agreement.service.ts:1738` — `getCategoryTemplateClauses(categoryId)`** queries `prisma.agreementCategoryClause.findMany({ where: { categoryId } })` without verifying that the parent `AgreementCategory` belongs to the caller's `organizationId` or is a system default (`organizationId: null`).
- **Status:** Unmodified in backend during UI Phase 7 (frontend-only phase). Must be remediated in a dedicated backend security PR before public deployment.
