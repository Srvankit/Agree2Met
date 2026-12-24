# Agree2Met — Agreement Creation & Detail Workflow Data-Source Matrix (UI Phase 6)

Verified directly against `server/src/api/routes/agreement.routes.ts`, `server/src/validators/agreement.validator.ts`, `server/src/services/attachment.service.ts`, `client/src/pages/Wizard.jsx`, and `client/src/pages/Detail.jsx` (zero backend code modified in Phase 6).

---

## 1. Agreement Lifecycle State Machine (Verified Backend Contract)

| Current Status | Permitted Transitions / Actions | Endpoint | Edit Locked? |
|---|---|---|---|
| `DRAFT` | Save/autosave, mark `PENDING_REVIEW`, `SEND` for signature, `CANCELLED`, duplicate, archive, soft-delete | `PUT /:id`, `PATCH /:id/autosave`, `PATCH /:id/status`, `POST /:id/send`, `DELETE /:id` | No |
| `PENDING_REVIEW` | Edit, reopen `DRAFT`, `SEND` for signature, `CANCELLED`, duplicate, archive | Same as above | No |
| `SENT` / `AWAITING_SIGNATURES` | Resend/revoke invitation, `POST /:id/cancel`, duplicate, view signing status | `POST /:id/invitations/:partyId/resend`, `DELETE /:id/invitations/:partyId`, `POST /:id/cancel` | **Yes** |
| `PARTIALLY_SIGNED` | View progress, resend/revoke pending, `POST /:id/cancel` *(executed PDF strictly hidden until `COMPLETED` + `READY`)* | `GET /:id/signing-status` | **Yes** |
| `COMPLETED` | Download executed PDF (only when `status=COMPLETED` & `executedDocumentStatus=READY`), duplicate, archive, verify audit chain & integrity | `GET /:id/documents/:documentId/download`, `POST /:id/integrity-check` | **Yes** |
| `CANCELLED` / `REJECTED` / `EXPIRED` | Duplicate, archive, inspect audit trail | `POST /:id/duplicate`, `POST /:id/archive` | **Yes** |

---

## 2. Wizard Stages & API Contracts (`/app/new`)

| Stage | Supported Fields / Controls | Endpoint | Key Validations |
|---|---|---|---|
| **1. Details** | Title, category (`categoryId`), deadline/expiration date, signing order (`PARALLEL` / `SEQUENTIAL`), description | `GET /agreement-categories`, `GET /agreement-categories/:id/template-clauses` | Title required; valid expiration date |
| **2. Parties** | Name, email, role (`PRIMARY`, `COUNTERPARTY`, `REVIEWER`, `VIEWER`), signing sequence | Mapped via `mapPartyForApi()` | Valid email; >= 1 `SIGNER`; unique emails |
| **3. Terms & conditions** | Section number, title, content, reorder, add/remove, optional AI clause helper | `POST /:id/autosave` / AI endpoints | Non-empty content; max 200 clauses |
| **4. Payment** | Payment schedule (`LUMP_SUM`, `MONTHLY`, `MILESTONE`, `NET_30`, `NET_60`), total value, milestones | Included in draft payload | Max 50 milestones; non-negative amounts |
| **5. Review** | Full summary + live `Document` paper preview | Client-side validation + live preview | Highlights missing required fields |
| **6. Finalization** | Mandatory review confirmation checkbox (`finalConfirmed`), Save as draft / Mark ready for review / Send for signature | `POST /agreements`, `PUT /agreements/:id`, `PATCH /:id/status`, `POST /:id/send` | **Hard guard:** `if (actionType === 'SEND' && !finalConfirmed)` |

### Optimistic Locking & Draft Persistence
- Repeated saves send `expectedRowVersion`.
- On HTTP `409 CONFLICT`, `Wizard.jsx` opens the **3-path Conflict Resolution Modal**: (1) *Keep my version as new draft*, (2) *Reload latest…*, (3) *Overwrite server version…*.
- Unsaved-change protection warns on browser unload (`beforeunload`) when edits are dirty.

---

## 3. Agreement Detail Workspace (`/app/agreements/$id`)

| Tab | Backend Source | Key Security / UX Rules |
|---|---|---|
| `Overview` | `GET /agreements/:id` | Value (`—` if absent), deadline, signing progress bar, clauses with AI Explain, reviewer feedback, lifecycle action panel |
| `Document` | In-memory rendered `Document` component | Crisp serif paper preview clearly distinguished from executed PDF |
| `Documents` | `GET /agreements/:id/documents`, `POST /agreements/:id/documents/pdf` | Polls PDF rendering; executed PDF download strictly gated on `COMPLETED` + `READY` |
| `Parties` | `GET /agreements/:id/signing-status` | Role, sequence, status, resend cooldown, revoke invitation; **never exposes raw signing tokens** |
| `Activity & Audit` | `auditTrail` from `GET /agreements/:id` | Sequential SHA-256 hash chain verification |
| `Versions` | `GET /agreements/:id/versions`, `/compare`, `POST /:v/restore` | Word-level diff & restore to draft |
| `Files` | `GET/POST/DELETE /agreements/:id/attachments` | Streamed Busboy multipart (`field: 'file'`), magic-byte check, malware scan, `pdfjs-dist` (`isEvalSupported: false`), `INFECTED` blocked |
| `Reminders` | `GET/POST /agreements/:id/reminders` | Permission-gated reminder scheduling & cancellation |

---

## 4. Confirmed Upload Contract Alignment (Phase 5 Audit)
Verified `server/src/services/attachment.service.ts`:
- Backend streams `multipart/form-data` directly via `Busboy`, validates magic bytes, enforces `maxUploadBytes` & org quota, scans malware via `getMalwareScanner()`, streams to S3, and persists metadata in **one atomic POST request** (`201 Created`).
- Matches Phase 5 `attachmentsService.uploadAttachment` XHR contract 100% (`field: 'file'`, `withCredentials: true`, `X-CSRF-Token`, `X-Organization-ID`, real `xhr.upload.onprogress`, `AbortSignal` cancel).

---

## 5. Unresolved Security Blocker (Unchanged)
- **`getCategoryTemplateClauses(categoryId)` (`server/src/services/agreement.service.ts:1738`):** Still lacks caller `organizationId` verification on the backend. Remains tracked as a production release blocker outside UI phases.
