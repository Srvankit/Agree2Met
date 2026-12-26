# Agree2Met — External Signing Portal Security Review (UI Phase 7)

> **Scope:** Security properties verified in code across `client/src/pages/Signing.jsx`, `client/src/services/signingService.ts`, `client/src/components/signing/*`, `server/src/api/routes/signing.routes.ts`, and `server/src/services/signing.service.ts`.  
> **Policy:** No backend security checks were relaxed. Zero fabricated certifications or legal guarantees are displayed in the UI.

---

## 1. Token Handling & Exposure Controls

| Control | Implementation | Verification |
|---|---|---|
| URL hash token extraction | `Signing.jsx` reads `window.location.hash`, stores token in React state only, and immediately strips the fragment via `window.history.replaceState(null, '', window.location.pathname)`. | Prevents token leaking in browser history exports, screenshots, or HTTP `Referer` headers. |
| Anti-caching & referrer headers | `signing.routes.ts:8-13` sets `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`, `Expires: 0`, and `Referrer-Policy: no-referrer` on all responses including errors. | Verified in `server/src/api/routes/signing.routes.ts`. |
| Never cached in TanStack Query / `localStorage` | Public signing session state lives exclusively in component-local React state (`useState`). Zero signing tokens or session snapshots are written to `localStorage`, `sessionStorage`, or QueryClient caches. | Verified by architecture and unit tests (`phase7-signing-templates.test.tsx`). |
| Zero raw token / stack trace rendering | Error screens render `GENERIC_INVALID_LINK_MESSAGE` or sanitized backend error text only. Raw tokens, database IDs, and stack traces are never displayed. | Verified in `SigningSessionState.tsx`. |

---

## 2. Anti-Enumeration & Rate Limiting

- Unknown tokens, revoked invitations, cancelled agreements, and soft-deleted agreements all return the identical HTTP `404` `INVALID_LINK` response with `GENERIC_INVALID_LINK_MESSAGE`.
- All `/api/v1/signing/*` routes are protected by both `signingRateLimiter` (per IP) and `signingTokenRateLimiter` (per token hash).
- Access-code verification locks after 5 invalid attempts (`429 ACCESS_CODE_LOCKED`) and dispatches a security alert email to the agreement creator (`signing.service.ts:227-249`).

---

## 3. Consent, Signature Integrity & Duplicate Prevention

| Threat | Defense |
|---|---|
| Pre-checked or bypassed consent | Electronic consent checkbox initializes to `false`. Continue CTA is disabled until checked, and backend rejects `/signing/sign` with `422 CONSENT_REQUIRED` if `consentedAt` is null. |
| Concurrent / double signature submission | Frontend disables submit button immediately via `busy` state guard. Backend locks the agreement row (`SELECT ... FOR UPDATE`), checks `status === 'SIGNED'` (`409 ALREADY_SIGNED`), and enforces sequential turn checks. |
| Tampered document content between review & sign | Client passes `documentHash: session.contentHash`; backend rejects mismatches with `409 DOCUMENT_HASH_MISMATCH`. |
| Unsafe signature upload | Client validates MIME type (`image/png`, `image/jpeg`) and size (≤ 300 KB). Backend re-validates magic bytes and sanitizes image buffers via `validateAndSanitizeSignatureImage` before S3 upload. |
| Premature executed PDF access | UI renders `Download Executed PDF` strictly when `agreementStatus === 'COMPLETED' && !finalizingDocument`. Backend enforces `status === 'COMPLETED'` and `documentType: 'EXECUTED_PDF', status: 'READY'` before returning a 5-min presigned URL. |
| External attachment access before verification | Backend rejects `/signing/attachments/:attachmentId/download` with `401` on access-code-gated sessions lacking consent, and only serves `CLEAN`/`SKIPPED` scan-verified attachments. |

---

## 4. Layout & Tenant Isolation

- **No authenticated `AppShell`:** `/sign` and `/sign/$token` render exclusively inside `SigningPortalLayout.tsx` — zero workspace sidebar, org switcher, search palette, notifications, or links to `/app/*`.
- **Safe document rendering:** Agreement text renders via React JSX text nodes (never `dangerouslySetInnerHTML`), zero `<iframe>`, `<object>`, or `<embed>`.
- **External links:** Attachment & PDF download links open with `noopener,noreferrer`.

---

## 5. Accurate Legal & Trust Disclosure

The portal displays the backend-provided `identityNotice` and `signatureRecordNotice` verbatim (falling back to the exact matching constants):
- **Identity notice:** Explains identity is established via access to the email invitation (and access code where used); Agree2Met does not independently verify identity.
- **Signature record notice:** Explains this is a basic electronic signature record, not a certificate-based digital signature; legal validity depends on jurisdiction and document type.
- **No fabricated claims:** Zero badges or claims referencing eIDAS, ESIGN, UETA, SOC 2, ISO 27001, HIPAA, or GDPR compliance.

---

## 6. Tracked Release Blocker (Separate Backend Issue)

- **`getCategoryTemplateClauses(categoryId)` (`server/src/services/agreement.service.ts:1738`)** lacks caller `organizationId` verification. Unmodified in this UI-only phase; **must be resolved before public deployment.**
