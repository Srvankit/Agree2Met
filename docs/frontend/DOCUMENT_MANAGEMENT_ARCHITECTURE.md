# Agree2Met — Document Management Architecture (UI Phase 5)

## 1. Module Structure

- **Page:** [`client/src/pages/Documents.tsx`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Documents.tsx) — dedicated Document Library page extracted cleanly from `Supporting.jsx` and routed directly by `WorkspacePage.jsx` for `page === 'documents'`.
- **Reusable Components (`client/src/components/repository/`):**
  - `FileTypeIcon.tsx` — Semantic Lucide icons with OKLCH tint tokens for PDF, images, spreadsheets, text, and generic files.
  - `DocumentUploadDialog.tsx` — Accessible drag-and-drop & keyboard file picker, agreement selector dropdown, pre-upload extension & size validation (`storageUsage.maxUploadBytes`), **real XHR upload progress** (`xhr.upload.onprogress`), cancel button (`AbortController`), and security scan notice.
  - `DocumentPreviewDialog.tsx` — Safe Radix `Dialog` preview modal:
    - PDFs rendered onto `<canvas>` via `pdfjs-dist` (`isEvalSupported: false` passed defensively).
    - PNG/JPEG rendered via `<img>` with `referrerPolicy="no-referrer"`.
    - Plain text rendered inside `<pre>` (never `dangerouslySetInnerHTML`).
    - Unsupported Office formats render an honest download-only fallback.
    - Demo mode without `previewUrl` renders an explicit *"Preview unavailable in demo mode"* message rather than a blank canvas box.
    - **Zero unsafe `<iframe>`, `<object>`, or `<embed>` elements.**
- **Data Layer:**
  - `queryKeys.documents` (`all`, `library`, `storageUsage`) scoped strictly by `(userId, orgId)`.
  - `useDocumentsLibraryQuery` transparently supports both unified library (`GET /documents/library`) and org PDFs fallback (`GET /documents`).
  - `useStorageUsageQuery` displays verified backend storage quota (`usedBytes`, `quotaBytes`, `percentUsed`, `documentCount`, `attachmentCount`) in real mode only.
  - `invalidateDocumentCaches` refreshes only document-related queries after upload or delete.

## 2. Security & Malware Scan Guarantees

- Files flagged **`INFECTED`** are blocked from both inline preview and browser download with an explicit toast notice.
- `Delete` action is rendered strictly on **`ATTACHMENT`** rows (not generated/executed PDFs) and only when `usePermissions().canWrite` is true, protected by an accessible `ConfirmDialog`.
- Signed download URLs remain short-lived and are never persisted or logged.
- Upload validates allowed extensions (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.txt`, `.docx`, `.xlsx`) and max upload bytes client-side before sending; backend magic-byte verification, SHA-256 checksum, and malware scan remain authoritative.
