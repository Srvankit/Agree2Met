# Agree2Met — Verified Frontend ↔ Backend Capability Gaps

> **Status:** Read-only investigation completed during UI Phase 1 (`feat/frontend-transformation`, baseline `d71dff0`).
> **Policy:** No backend routes, controllers, services, or Prisma models were modified during UI Phase 1. Do NOT simulate unsupported capabilities with `localStorage` in real mode.

---

## Gap 1 — Organization Renaming / Metadata Update

- **Requested UI Capability:** Edit organization name (and optionally metadata) from `/app/settings` → `Organization` tab in real mode.
- **Verified Existing Backend (`server/src/api/routes/organization.routes.ts`):**
  - `GET /api/v1/organizations`
  - `POST /api/v1/organizations`
  - `POST /api/v1/organizations/invitations/accept`
  - `GET /api/v1/organizations/:id`
  - `GET /api/v1/organizations/:id/members`
  - `POST /api/v1/organizations/:id/members`
  - `PATCH /api/v1/organizations/:id/members/:memberId`
  - `DELETE /api/v1/organizations/:id/members/:memberId`
  - `POST /api/v1/organizations/:id/invitations/:invitationId/resend`
  - `DELETE /api/v1/organizations/:id/invitations/:invitationId`
  - `GET/PUT /api/v1/organizations/:id/reminder-defaults`
  - `GET/PUT /api/v1/organizations/:id/ai-settings`
  - `GET/PUT /api/v1/organizations/:id/storage-settings`
- **Gap:** **No `PATCH /api/v1/organizations/:id` or `PUT /api/v1/organizations/:id` handler exists** in `organization.routes.ts` or `organization.controller.ts`.
- **Current Frontend Behavior (`Settings.jsx:653–674`):** Saves to demo `localStorage` (`data.organization`) even in real mode — misleading.
- **Recommended Resolution:**
  - *Backend:* Add `PATCH /api/v1/organizations/:id` gated by `requireRole(['OWNER', 'ADMIN'])`, Zod-validating `{ name }` (min 2, max 120 chars), recording an audit log entry.
  - *Frontend (UI Phase 8):* Until that endpoint exists, render the organization name **read-only** in real mode with a clear explanatory hint rather than writing to `localStorage`.

---

## Gap 2 — Agreement Sorting by Total Value (`totalAmount`)

- **Requested UI Capability:** Sort agreements by `"Highest value"` / `"Lowest value"` on `/app/agreements`.
- **Verified Existing Backend:**
  - `server/src/validators/agreement.validator.ts:13`:
    ```ts
    sortBy: z.enum(['createdAt', 'title', 'status', 'expirationDate', 'referenceNumber', 'relevance']).default('createdAt')
    ```
  - `server/src/services/agreement.service.ts:288–290`:
    ```ts
    const sortBy = query.sortBy === 'relevance' ? (rawSearch ? 'title' : 'createdAt') : (query.sortBy || 'createdAt');
    orderBy[sortBy] = sortOrder;
    ```
- **Gap:** **`totalAmount` is NOT a supported `sortBy` value**, and lives on the related `AgreementPaymentTerm` table rather than directly on `Agreement`.
- **Current Frontend Behavior (`Agreements.jsx`):** Silently falls back to `createdAt` when the user chooses `"Highest value"`.
- **Recommended Resolution:**
  - *Backend:* Add `'totalAmount'` to `sortBy` enum and map it to Prisma relation sort `{ paymentTerms: { totalAmount: sortOrder } }` (or raw SQL `NULLS LAST` for agreements without payment terms).
  - *Frontend (UI Phase 5):* Remove or hide the `"Highest value"` sort option in real mode until the backend supports it accurately.

---

## Gap 3 — Agreement Templates Domain Model vs Categories

- **Requested UI Capability:** Full reusable **Agreement Templates** library (`/app/templates`) allowing admins to create, edit, delete, preview, and launch agreements prefilled with clauses, description, signing order, and payment defaults.
- **Verified Existing Prisma Schema (`server/prisma/schema.prisma`):**
  - `AgreementCategory` (lines 188–206): `id`, `organizationId?`, `name`, `slug`, `description?`, `iconName`, `isSystemDefault`, `createdAt`.
  - `AgreementCategoryClause` (lines 394–409): `id`, `categoryId`, `sectionNumber`, `title`, `content`, `isMandatory`, `displayOrder`, `createdAt`, `updatedAt`.
  - **There is NO standalone `AgreementTemplate` model** (no default payment schedule/milestones, default party roles, default expiration window, draft/published state, or template versioning).
- **Verified Existing Endpoints (`server/src/api/routes/category.routes.ts`):**
  - `GET /api/v1/categories`
  - `POST /api/v1/categories` *(Admin/Owner)*
  - `PUT /api/v1/categories/:id` *(Admin/Owner; system defaults blocked)*
  - `DELETE /api/v1/categories/:id` *(Admin/Owner; fails if in use)*
  - `GET /api/v1/categories/:id/template-clauses`
  - `POST /api/v1/categories/:id/template-clauses` *(Admin/Owner; system defaults blocked)*
- **Additional Gaps Found During Audit:**
  1. **No `PUT` or `DELETE` endpoints for individual `AgreementCategoryClause` items** — admins can append clauses but cannot edit, reorder, or delete them via API.
  2. **Potential tenant-isolation gap in `agreement.service.ts:1738`:**
     ```ts
     public async getCategoryTemplateClauses(categoryId: string) {
       return prisma.agreementCategoryClause.findMany({
         where: { categoryId },
         orderBy: { displayOrder: 'asc' },
       });
     }
     ```
     Unlike `updateCategory`, `deleteCategory`, and `createCategoryTemplateClause`, **`getCategoryTemplateClauses` does NOT verify that `categoryId` belongs to the caller's `organizationId` or is a system default (`organizationId: null`).** Recommend fixing this in a dedicated backend security PR (do not modify backend during UI phases).
- **Recommended Resolution:**
  - *Short term (UI Phase 7):* Connect `/app/templates` to real **Categories & Starter Clauses** (`GET/POST/PUT/DELETE /categories` + `GET/POST /categories/:id/template-clauses`), accurately labelling them as category starter clauses (not full multi-field templates), with zero `localStorage` simulation in real mode.
  - *Long term (Backend Phase):* Add `PUT/DELETE /categories/:id/template-clauses/:clauseId`, fix `organizationId` check on `GET /categories/:id/template-clauses`, and optionally introduce a dedicated `AgreementTemplate` model if full payment/party/signing-order defaults are desired.

---

## Gap 4 — Minor Confirmed Signing Lifecycle Note (Backend Is Secure)

- `server/src/services/signing.service.ts:1325` strictly enforces `sigReq.agreement.status === 'COMPLETED'` before issuing a presigned download URL, and line 1330 requires `documentType: 'EXECUTED_PDF', status: 'READY'`.
- `openSigning` (`signing.service.ts:349`) already returns `status: sigReq.agreement.status` and `finalizingDocument: sigReq.agreement.status === 'COMPLETED' && !readyExecutedDoc`.
- **No backend defect found here.** The premature `Download Executed PDF` button was purely a frontend mapping/rendering bug in `client/src/services/signingService.ts` and `client/src/pages/Signing.jsx` — fixed in UI Phase 1.

---

## Gap 5 — Dashboard & Analytics Gaps (Verified in UI Phase 4)

- **`GET /dashboard/stats` (`server/src/services/dashboard.service.ts`):** Does not return `draft`, `rejected`, or `cancelled` counts individually. Phase 4 derives `draft` strictly from `GET /analytics/overview`'s `statusDistribution` rather than fabricating or omitting it.
- **`GET /dashboard/recent`:** Omits `updatedAt` and `totalAmount`. Phase 4 displays the verified `createdAt` timestamp column accurately instead of mislabelling it *Last updated*, and removes legacy hardcoded `value: 25000` / `deadline: '2026-12-31'`.
- **`GET /dashboard/deadlines`:** Filters strictly `expiration_date >= CURRENT_DATE`, so overdue active agreements are not returned separately in this endpoint.
- **`GET /dashboard/activity`:** Returns organization-level activity; does not provide a dedicated *assigned to current user* pending-action queue endpoint.
- **No backend code modified during UI Phase 4.** The `getCategoryTemplateClauses(categoryId)` tenant-isolation gap (Gap 3) remains tracked as a production release blocker.

---

## Gap 6 — Repository & Document Management Gaps (Verified in UI Phase 5)

- **`GET /agreements`:** Does not support filtering by `party` or `owner`, or sorting by `totalAmount` (Gap 2 remains active; Phase 5 hides `'Highest value'` sort in real mode).
- **`GET /documents/library`:** Does not support folders, tags, favorites, or multi-version attachment trees.
- **No backend code modified during UI Phase 5.** The `getCategoryTemplateClauses(categoryId)` tenant-isolation gap (Gap 3) remains tracked as a production release blocker.

---

## Gap 7 — Agreement Workflow Verification Note (UI Phase 6)

- Confirmed `POST /agreements/:id/attachments` streams `multipart/form-data` atomically via `Busboy` (`field: 'file'`), validates magic bytes, runs malware scanning, uploads to S3, and returns the finalized `AttachmentDto` in one response (100% compatible with Phase 5 XHR upload).
- **Unchanged Release Blocker:** `getCategoryTemplateClauses(categoryId)` (`server/src/services/agreement.service.ts:1738`) still lacks caller `organizationId` verification on the backend.

---

## Gap 8 — External Signing Portal & Template Library Notes (UI Phase 7)

- Verified both `/api/v1/categories` and `/api/v1/agreement-categories` mount `categoryRouter` (`server/src/app.ts:106-107`).
- Confirmed `/api/v1/signing/review` restricts decisions to `role === 'REVIEWER'` only; no dedicated `APPROVER` review endpoint exists.
- Confirmed no OTP/SMS verification-code resend endpoint exists; only optional sender-set `accessCode` verified on `POST /api/v1/signing/open` (5-attempt lockout).
- Confirmed starter clauses remain append-only (`GET`/`POST /categories/:id/template-clauses`; no `PUT`/`DELETE` for individual clauses).
- **Unchanged Release Blocker:** `getCategoryTemplateClauses(categoryId)` (`server/src/services/agreement.service.ts:1738`) remains unmodified on the backend and must be fixed before public deployment.

---

## Gap 9 — Remaining Feature Pages Audit Notes (UI Phase 8)

- **Gap 1 confirmed & mitigated in UI:** `PATCH`/`PUT /api/v1/organizations/:id` does not exist. `Settings.jsx` Organization tab now renders organization name **read-only** in real mode (zero localStorage saves).
- **AI streaming & live quota counter:** Backend exposes non-streaming JSON POST routes and static `limits` (`userPerHour`, `orgPerDay`, `maxInputChars`) only — no SSE stream or remaining-credit counter endpoint.
- **Reminders:** Backend supports `GET /reminders`, `DELETE /reminders/:id`, and `GET/POST /agreements/:id/reminders`. No `PUT`/`PATCH` reminder edit or mark-complete endpoint exists.
- **Team:** Added UI wiring for existing `resendInvitation` & `revokeInvitation` endpoints. No leave-organization or transfer-ownership endpoints exist.
- **Unchanged Release Blocker:** `getCategoryTemplateClauses(categoryId)` (`server/src/services/agreement.service.ts:1738`) remains unmodified on the backend.
