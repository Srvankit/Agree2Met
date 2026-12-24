# Agree2Met — Agreement Detail Workspace Architecture (UI Phase 6)

## 1. Design Strategy
Preserves 100% of Phase 1–10 integrations inside [`client/src/pages/Detail.jsx`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/pages/Detail.jsx) (`Overview`, `Document`, `Documents`, `Parties`, `Activity & Audit`, `Versions` diff/restore, `Files` upload/preview/delete, `Reminders`, AI `Review risks`/`Summarize`/`Explain`, cryptographic audit hash chain verification, `update` destructuring with zero `data.update`), while upgrading its visual hierarchy and responsive ergonomics onto modular strict-TypeScript components.

## 2. Modular Components (`client/src/components/workflow/`)
- **`AgreementDetailHeader.tsx`:** Breadcrumb back link (`← All agreements`), H1 title, monospace `referenceNumber` badge, category, created date, shared `StatusBadge`, and responsive contextual actions slot.
- **`AgreementOverviewStrip.tsx`:** Balanced 3-column summary (`Agreement value` displaying `—` when absent, `Deadline`, and `Signing progress` with accessible `role="progressbar"`).
- **`DetailTabs.tsx`:** Scrollable horizontal `role="tablist"` with semantic Lucide icons preserving every existing tab label and E2E selector.

## 3. Server-State Query Keys
Extended [`client/src/lib/queryKeys.ts`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/lib/queryKeys.ts) with user- and organization-scoped keys:
- `queryKeys.agreements.detail(userId, orgId, agreementId)`
- `queryKeys.agreements.attachments(userId, orgId, agreementId)`
- `queryKeys.agreements.versions(userId, orgId, agreementId)`
- `queryKeys.agreements.integrity(userId, orgId, agreementId)`

## 4. Security & Lifecycle Guarantees
- Document edits are strictly locked once status enters `AWAITING_SIGNATURES`, `PARTIALLY_SIGNED`, `COMPLETED`, `CANCELLED`, `REJECTED`, or `EXPIRED`.
- Executed PDF download remains strictly gated on `status === 'COMPLETED'` and `executedDocumentStatus === 'READY'`.
- `Files` tab continues reusing `AttachmentPreviewModal` (`pdfjs-dist` with `isEvalSupported: false`, `<img>` `referrerPolicy="no-referrer"`, `<pre>` text, zero unsafe `<iframe>`/`<object>`/`<embed>`).
- Raw signing tokens are never exposed in UI panels.
