# Agree2Met Frontend 2.0 — Final Backend Integration Gaps (UI Phase 10)

| # | Gap / Finding | Classification | Affected Files / Endpoints | Impact & Proposed Remediation |
|---|---|---|---|---|
| 1 | Category clause authorization check (pre-RC-1 historical finding) | **Resolved** | `server/src/services/agreement.service.ts` | Security remediation has been integrated and verified. The coordinated disclosure process remains pending. |
| 2 | No `PATCH`/`PUT /api/v1/organizations/:id` for org renaming | **Unsupported (Correctly Represented)** | `server/src/api/routes/organization.routes.ts`, `client/src/pages/Settings.jsx` | UI displays real-mode org name **read-only** with clear notice (zero fake `localStorage` save). Optional future enhancement. |
| 3 | No `totalAmount` sorting or `party`/`owner` filtering on `GET /agreements` | **Non-blocking Enhancement** | `server/src/validators/agreement.validator.ts:13`, `client/src/pages/Agreements.tsx` | Unsupported sort hidden in real mode. |
| 4 | No standalone `AgreementTemplate` model or `PUT`/`DELETE` for starter clauses | **Unsupported (Correctly Represented)** | `server/prisma/schema.prisma`, `category.routes.ts`, `Templates.tsx` | UI honestly represents Categories & append-only Starter Clauses. |
| 5 | No AI SSE streaming or live remaining-credit counter endpoint | **Non-blocking Enhancement** | `server/src/api/routes/ai.routes.ts`, `client/src/pages/AI.jsx` | UI uses non-streaming JSON POST with AbortController & static org limits pill. |
| 6 | No `PUT`/`PATCH` reminder edit or mark-complete endpoint | **Non-blocking Enhancement** | `server/src/api/routes/reminder.routes.ts`, `client/src/pages/Deadlines.tsx` | UI supports list, create, and cancel (`DELETE`). |
| 7 | No leave-organization or transfer-ownership endpoint | **Non-blocking Enhancement** | `server/src/api/routes/organization.routes.ts`, `client/src/pages/Team.tsx` | UI does not expose fake buttons. |
| 8 | `GET /dashboard/deadlines` filters `expiration_date >= CURRENT_DATE` | **Non-blocking Enhancement** | `server/src/services/dashboard.service.ts` | Overdue active agreements require a separate query/filter if desired org-wide. |
| 9 | Privacy & Terms routes contain beta placeholder copy | **Requires Owner Decision** | `client/src/routes/privacy.tsx`, `client/src/routes/terms.tsx` | Must be replaced with legal-counsel-reviewed documents prior to public launch. |
| 10 | `playwright.config.ts` sets `reuseExistingServer: false` on `:5000` | **Test-Infra Note** | `playwright.config.ts` | Expects its own spawned Express process using `agree2met_test` DB. Run full E2E suite in dedicated CI or after stopping the dev server. |
| 11 | Premature `Download Executed PDF` (Phase 1) | **Resolved** | `Signing.jsx`, `SigningCompletion.tsx`, `signingService.ts` | Strictly gated to `COMPLETED && !finalizingDocument`. |
| 12 | `Detail.jsx` `data.update` crash (Phase 1) & 500 mislabelled `"Agreement not found"` (Phase 8) | **Resolved** | `Detail.jsx`, `DetailErrorState.tsx` | Fixed & covered by regression tests. |
| 13 | `AI.jsx`/`Deadlines.tsx` `getAgreements()` response shape `{ data, meta }` (Phase 8) | **Resolved** | `AI.jsx`, `Deadlines.tsx` | Fixed to read `res?.data`. |
