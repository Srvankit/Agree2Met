# Agree2Met — Agreement Repository & Document Management Data-Source Matrix (UI Phase 5)

Verified directly against `server/src/validators/agreement.validator.ts`, `server/src/api/routes/document.routes.ts`, `client/src/services/agreementsService.ts`, `client/src/services/documentsService.ts`, and `client/src/services/attachmentsService.ts` (zero backend code modified in Phase 5).

---

## 1. Agreements & Archive Endpoints (`/app/agreements`, `/app/archive`)

| Operation | Endpoint | Verified Query / Body Fields | Permission / Guard | Notes |
|---|---|---|---|---|
| **List / Search / Filter / Paginate** | `GET /agreements` | `page`, `limit` (`<=100`), `search` / `q`, `status` (comma-separated allowed), `categoryId` (UUID), `archived` (`true`/`false`), `from` / `to` (ISO offset datetime), `sortBy` (`createdAt`, `title`, `status`, `expirationDate`, `referenceNumber`, `relevance`), `sortOrder` (`asc`/`desc`) | `authenticate`, `requireOrgMember` | **NO** `totalAmount` sorting; **NO** `party` or `owner` filter |
| **Categories lookup** | `GET /agreement-categories` | — | `requireOrgMember` | Populates Category filter dropdown |
| **Duplicate** | `POST /agreements/:id/duplicate` | — | `canWrite` (`OWNER`/`ADMIN`/`MEMBER`) | Creates new `DRAFT` copy |
| **Archive / Restore** | `POST /agreements/:id/archive` & `/unarchive` | — | `canWrite` | Toggles `isArchived`; distinct from `CANCELLED`/`REJECTED`/`EXPIRED` |
| **Delete draft** | `DELETE /agreements/:id` | — | `canWrite` + `canDelete(status)` (`DRAFT` only) | Soft-delete on backend; requires `ConfirmDialog` |
| **Bulk actions** | `POST /agreements/bulk` | `{ action: 'archive' \| 'unarchive' \| 'delete-draft', agreementIds: uuid[] }` (`1..100`) | `canWrite` | Returns per-item `{ successCount, failureCount, failed[] }` |
| **Export CSV** | `GET /analytics/export.csv` | `from`, `to` | `requireOrgMember` | Formula-injection escaped CSV |

### Legacy Defects Found in `Agreements.jsx`
1. Hardcoded fake `value: 25000` and `deadline: '2026-12-31'` when backend returned null/absent fields.
2. Exposed unsupported `'Highest value'` sort option (silently fell back to `createdAt` in real mode).
3. Exposed `'Last 7 days'` date filter that was **never sent** to `GET /agreements` in real mode.
4. Used `canWrite(data.demoRole)` instead of `usePermissions().canWrite`.
5. Missing `ConfirmDialog` on bulk `Delete selected drafts`.
6. Raw `useState`/`useEffect` with no TanStack Query caching, stale-request protection, or cross-page invalidation (`dashboard`, `sidebar`, `analytics`).

---

## 2. Document Management Endpoints (`/app/documents`)

| Operation | Endpoint | Verified Contract | Permission / Guard | Notes |
|---|---|---|---|---|
| **Unified Library** | `GET /documents/library` | `page`, `limit`, `kind` (`ALL` \| `PDF` \| `ATTACHMENT`), `status`, `search` | `requireOrgMember` | Returns `{ items: UnifiedLibraryItem[], pagination }` |
| **Org PDFs fallback** | `GET /documents` | `page`, `limit`, `status`, `search` | `requireOrgMember` | Used when `documents-library` flag is off |
| **Storage Usage & Quota** | `GET /documents/storage-usage` | Returns `usedBytes`, `attachmentsBytes`, `documentsBytes`, `attachmentCount`, `documentCount`, `quotaBytes`, `maxUploadBytes`, `purgeRetentionDays`, `percentUsed` | `requireOrgMember` | Genuine backend quota — not fabricated! |
| **Upload Attachment** | `POST /agreements/:agreementId/attachments` | XHR `multipart/form-data`, real `xhr.upload.onprogress`, `AbortSignal` cancel, CSRF + `X-Organization-ID` headers | `canWrite` + agreement status check | Magic-byte check, SHA-256 checksum, malware scan (`PENDING`, `CLEAN`, `INFECTED`, `ERROR`, `SKIPPED`) |
| **Preview / Download PDF** | `GET /documents/:id/download` | Returns `{ downloadUrl, filename }` (presigned, short-lived) | `requireOrgMember` | Previewed safely via `pdfjs-dist` (`isEvalSupported: false`); **no unsafe iframe/object/embed** |
| **Preview / Download Attachment** | `GET /agreements/:agId/attachments/:id/download?disposition=inline\|attachment` | Returns `{ downloadUrl, filename, mimeType, fileSizeBytes, sha256 }` | `requireOrgMember` + scan check | Blocks preview/download of `INFECTED` files cleanly |
| **Delete Attachment** | `DELETE /agreements/:agId/attachments/:id` | Soft delete returning `{ id, deletedAt, purgeAfter }` | `canWrite` | Requires `ConfirmDialog` |

### Legacy Defects Found in `Supporting.jsx` Documents Tab
1. Swallowed fetch errors with `console.warn` — zero `ErrorState` or retry button.
2. Card-only layout (no structured table view, no toggle).
3. No upload dialog on `/app/documents` (forced users into an individual agreement detail tab).
4. No inline delete action with `ConfirmDialog` for attachments.
5. Raw inline styles instead of Tailwind/OKLCH tokens and `StatusBadge`.

---

## 3. Unsupported Capabilities (Not Simulated in Real Mode)

- Sorting agreements by `totalAmount` (hidden in real mode).
- Filtering agreements by `party` or `owner`.
- Folders, tags, favorites, document version trees, or archive retention countdowns.
- **Unchanged Production Release Blocker:** Potential tenant-isolation issue in `getCategoryTemplateClauses(categoryId)` (`server/src/services/agreement.service.ts:1738`).
