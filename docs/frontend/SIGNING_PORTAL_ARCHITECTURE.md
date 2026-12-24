# Agree2Met — External Signing Portal Architecture (UI Phase 7)

## 1. Design Goal

Provide a dedicated, distraction-free, trustworthy external signing experience under `/sign` and `/sign/$token` aligned with Agree2Met's **Precision Legal Workspace** identity. External signers never see the authenticated `AppShell`, workspace sidebar, organization switcher, command palette, or unrelated `/app/*` routes.

---

## 2. Module Structure

| Component / File | Responsibility |
|---|---|
| `client/src/pages/Signing.jsx` | Session orchestration, URL hash token extraction & immediate stripping, consent/review/sign/decline/reviewer handlers, safe attachment downloads, and Radix `Dialog` wrappers for decline and review decisions. |
| `client/src/components/signing/SigningPortalLayout.tsx` | Focused external shell: Agree2Met `Logo` (linking to `/`), optional agreement reference pill, session badge, light/dark theme toggle (`lib/theme.ts`), centered `max-w-[960px]` main container, minimal footer (Privacy/Terms only). |
| `client/src/components/signing/SigningProgress.tsx` | Accessible 4-step indicator (`Consent → Review → Sign → Complete`, or `Consent → Review → Decision → Complete` for `REVIEWER`), using `aria-current="step"`. |
| `client/src/components/signing/SigningSessionState.tsx` | Dedicated state cards for `loading`, `access_code`, `waiting` (sequential order), `expired`, `declined`, `rate_limited`, `network_error`, and unified anti-enumeration `invalid`. Zero raw tokens or stack traces. |
| `client/src/components/signing/ConsentConfirmation.tsx` | Un-preselected affirmative consent gate displaying `consentText`, `identityNotice`, and `signatureRecordNotice`. |
| `client/src/components/signing/SignatureCapture.tsx` | Strictly the 3 backend-supported methods (`Draw`, `Type`, `Upload`) via accessible Radix `Tabs`, with high-contrast white ink canvas, keyboard fallback button, PNG/JPEG ≤ 300 KB validation, and clear/reset controls. |
| `client/src/components/signing/SigningCompletion.tsx` | Post-signature/post-review confirmation strictly gating `Download Executed PDF` behind `agreementStatus === 'COMPLETED' && !finalizingDocument`. |
| `client/src/components/signing/index.ts` | Clean barrel export. |

---

## 3. State & Cache Isolation

- Signing session state lives exclusively in component-local React `useState`.
- Zero signing tokens or document snapshots are stored in TanStack Query caches, `localStorage`, or `sessionStorage`.
- URL hash tokens (`#token`) are immediately scrubbed via `window.history.replaceState(null, '', window.location.pathname)`.

---

## 4. Document Rendering & Safety

- Agreement content renders via `Document.jsx` inside a paper-bordered surface using pure React JSX text nodes (zero `dangerouslySetInnerHTML`, zero `<iframe>`, `<object>`, or `<embed>`).
- Supporting attachments display sanitized filename, MIME type, size, and truncated SHA-256 checksum; downloads open via presigned URLs with `noopener,noreferrer`.
