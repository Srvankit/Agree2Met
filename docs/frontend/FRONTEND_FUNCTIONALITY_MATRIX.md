# Agree2Met — Frontend Functionality & Integration Matrix (UI Phase 0)

> Every finding below is verified directly against source files in `client/src/` and backend routes in `server/src/api/routes/` (or observed in existing Playwright screenshots). Nothing is assumed working without evidence.

---

## 1. Critical Runtime Bugs & Crashes (`P0`)

| # | Defect | Exact Location | Classification | Impact |
|---|---|---|---|---|
| F-01 | **`Wizard.jsx` calls non-existent `agreementsService.sendForSignature(...)`** (real method is `sendAgreementForSignature` at `agreementsService.ts:662`). | `client/src/pages/Wizard.jsx:588` | **Frontend Defect** | Crashes with `TypeError: ... is not a function` whenever a user clicks **"Send for signature"** from the Wizard in real mode. |
| F-02 | **`Detail.jsx` calls `data.update(...)` instead of `update(...)`** (`update` is not destructured from `useWorkspace()` at line 56). | `client/src/pages/Detail.jsx:445`, `:470` | **Frontend Defect** | Crashes in demo mode when duplicating or deleting an agreement from Detail view. |
| F-03 | **Finalization confirmation checkbox is bypassed** — buttons use `onClick={() => save(...)}` (`type="button"`) inside `<form noValidate>`. | `client/src/pages/Wizard.jsx:1126–1145` | **Frontend Defect** | Users can send an agreement for signature without checking *"I have reviewed the agreement and confirm the details are correct."* |
| F-04 | **`<Badge tone="...">` prop mismatch on Landing page** — `ui.jsx` expects `{ status }`, not `{ tone, children }`. | `client/src/pages/Landing.jsx:222–224`, `components/demo/ui.jsx:11` | **Frontend Defect** | Renders empty/broken status badges inside the landing hero preview card. |
| F-05 | **Documents library preview/download contract mismatch** — passes `originalFilename` (modal expects `sanitizedFilename`), omits `scanStatus`, and `onDownload` checks `docKind === 'PDF'` instead of item kind. | `client/src/pages/Supporting.jsx:515–540`, `:1264`, `AttachmentPreviewModal.jsx:96,103` | **Frontend Defect** | Preview header falls back to `"Attachment Preview"`, `Scan:` renders blank, and downloading a PDF when filter is set to `All files` can invoke the wrong handler. |

---

## 2. Mock Data & Hardcoded Value Leaks in Real Mode

| # | Leak / Contradiction | Exact Location | Classification | Impact |
|---|---|---|---|---|
| M-01 | **Dashboard charts render mock `data.agreements` (`[]` in real mode)** — KPIs display `63` / `16` / `23`, charts display flat `0`. | `client/src/pages/Dashboard.jsx:84–86, 297, 309, 398` | **Frontend Integration Gap** | Directly confirmed in `03-dashboard-light` & `04-dashboard-dark` screenshots. Severely undermines user trust. |
| M-02 | **Analytics charts render mock `data.agreements` (`[]` in real mode)** — only KPI numbers use `realAnalytics`. | `client/src/pages/Supporting.jsx:1066–1089` | **Frontend Integration Gap** | Backend `GET /analytics/overview` already returns `timeSeries`, `statusDistribution`, and `categoryDistribution` — unused by charts! |
| M-03 | **Sidebar `Agreements` badge reads mock `data.agreements`** (always `0` in real mode). | `client/src/components/demo/Shell.jsx:255` | **Frontend Integration Gap** | Confirmed in `03-dashboard-light`, `06-agreements-desktop`, `09-agreement-detail`. |
| M-04 | **`⌘K` Command Palette searches mock `data.agreements` only.** | `client/src/components/demo/Shell.jsx:404–416` | **Frontend Integration Gap** | Returns zero agreements in real mode; should query `GET /agreements?q=...` debounced. |
| M-05 | **Templates page is 100% `localStorage` (`data.categories`) even in real mode.** | `client/src/pages/Supporting.jsx:640–750` | **Frontend Integration Gap** | Backend `category.routes.ts` exposes full `GET/POST/PUT/DELETE /categories` + `/template-clauses`, completely unused by Templates page! |
| M-06 | **Hardcoded fake `value: 25000` & `deadline: '2026-12-31'` fallbacks** on Dashboard recent rows and Agreements table. | `client/src/pages/Dashboard.jsx:186–195`, `Agreements.jsx:117–118` | **Frontend Defect** | Displays fabricated contract dollar values and deadlines whenever API fields are omitted/null. |
| M-07 | **Settings `Profile` & `Organization` forms save to demo `localStorage` even in real mode.** | `client/src/pages/Settings.jsx:272–297`, `:653–674` | **Frontend Integration Gap** | Real account changes live on unlinked `/account`; no backend PATCH/PUT call is made from `/app/settings`. |
| M-08 | **Hardcoded labels & placeholder copy:** `"Good morning"` (`Dashboard.jsx:124`), `"Pro workspace"` (`Shell.jsx:239`), `NEW` AI badge (`Shell.jsx:274`), `'alex@agree2met.com'` fallback (`Shell.jsx:288`), `"Nov ${i*4+1}"` (`Charts.jsx`), `"Agree2Met Phase 1 Infrastructure Verification"` + `http://localhost:5000 (run npm run dev:server)` (`StatusPage.tsx:101,113`), route `<head>` saying `"demo agreement"` (`sign.$token.tsx:4`), hardcoded `'32.5h'` & `metric.total * 15000` (`Supporting.jsx:1032`). | Multiple files | **Frontend Defect** | Erodes production polish and creates misleading states (e.g., AI `NEW` badge shown even when org AI is disabled). |

---

## 3. Incorrect, Missing, or Redundant API Integrations

| # | Issue | Frontend Location | Backend Endpoint Status | Classification |
|---|---|---|---|---|
| A-01 | **Redundant registration config fetches** — calls BOTH `getRegistrationMode()` and `getRegistrationConfig()` on mount. | `client/src/pages/Auth.jsx:103–106` | Both `GET /auth/registration-mode` and `GET /auth/registration-config` exist in `auth.routes.ts`. | **FE Redundancy** |
| A-02 | **Dead date-range toggles** (`This month` / `Last 7 days`) filter only mock `a.created >= '2026-11-20'`; never re-query backend. | `Dashboard.jsx:206–211`, `Supporting.jsx:1006–1014`, `Agreements.jsx:80–93` | `GET /analytics/overview?from=&to=&granularity=` and `GET /agreements?from=&to=` exist! | **Frontend Integration Gap** |
| A-03 | **`Highest value` sort silently falls back to `createdAt`.** | `client/src/pages/Agreements.jsx` | Verify whether `agreement.routes.ts` supports sorting by `totalAmount` before adding UI option. | **Needs Backend Check** |
| A-04 | **Missing `realCategories` dependency in `useCallback`** — stale category filter closure in real mode. | `client/src/pages/Agreements.jsx` | `GET /agreements?categoryId=` works. | **Frontend Defect** |
| A-05 | **Pending team invitations lack Resend & Revoke UI buttons.** | `client/src/pages/Supporting.jsx:1150–1165` | `organizationsService.resendInvitation` / `revokeInvitation` AND `POST /organizations/:id/invitations/:invitationId/resend`, `DELETE .../invitations/:invitationId` already exist! | **Frontend Integration Gap** |
| A-06 | **Un-debounced Documents search** fires `GET /documents/library` on every keystroke (`search` in `useEffect` deps). | `client/src/pages/Supporting.jsx:239` | Backend works; causes unnecessary API chatter & out-of-order race conditions. | **Frontend Defect** |
| A-07 | **`paymentType` silently remaps `'FIXED'` → `'LUMP_SUM'` and `'HOURLY'` → `'MILESTONE'`.** | `client/src/pages/Wizard.jsx:1049`, `mapPaymentSchedule` | API enum: `LUMP_SUM`, `MONTHLY`, `MILESTONE`, `NET_30`, `NET_60`. | **Frontend Mismatch** |
| A-08 | **Post-sign screen for Signer One renders `Download Executed PDF`** while copy says PDF is only available after all signers finish. | `client/src/pages/Signing.jsx` (`flow-b-signer-1.png`) | Verify whether `POST /signing/download` allows downloading only after `COMPLETED`. | **Frontend UX Defect** |
| A-09 | **Detail `client` picks `parties?.[0]`** instead of first `COUNTERPARTY` party. | `client/src/pages/Detail.jsx:153` | Backend includes `partyType` on parties. | **Frontend Defect** |
| A-10 | **Dashboard `recentTableRows` collapses `REJECTED`/`CANCELLED`/`PENDING_REVIEW` all into `'Sent'`.** | `client/src/pages/Dashboard.jsx:186–195` | Backend returns exact status enums. | **Frontend Defect** |
| A-11 | **Missing `redirect` param forwarding** on `/register` link from `/accept-invitation`. | `client/src/pages/AcceptInvitation.jsx:86` | N/A | **Frontend Defect** |
| A-12 | **Dead legacy `upload()` handler** returning `'Available in an upcoming release'`. | `client/src/pages/Detail.jsx:507` | Replaced by `attachmentsService` in `Files` tab; remove dead code. | **Frontend Dead Code** |
| A-13 | **Inconsistent PDF download mechanics** (`window.open` vs `documentsService.triggerBrowserDownload`). | `Detail.jsx:1049` vs `Supporting.jsx:421` | N/A | **Frontend Defect** |
| A-14 | **Real-mode Organization name editing** — no backend `PATCH /organizations/:id` or `PUT /organizations/:id` route exists in `organization.routes.ts`! | `client/src/pages/Settings.jsx:653–674` | `organization.routes.ts` has `GET/POST /`, `GET /:id`, members, invitations, reminder/ai/storage settings — **no update-org-name endpoint**. | **Backend Gap (confirm before UI Phase 8)** |

### 3.1 Endpoint Coverage Summary (`server/src/api/routes/*.ts` vs Frontend Services)

All 13 backend route files (`agreement`, `ai`, `analytics`, `auth`, `category`, `dashboard`, `document`, `health`, `notification`, `organization`, `reminder`, `signing`, `user`) have corresponding frontend service modules. **0 major backend capabilities are missing a service wrapper**, meaning the transformation can focus cleanly on **fixing mismatched bindings and upgrading UX** without backend churn (except confirming A-03 and A-14 above).

---

## 4. Auth, RBAC & Navigation Issues

| # | Issue | Location | Impact |
|---|---|---|---|
| R-01 | **Fragile RBAC naming (`data.demoRole`)** used for real-mode gating in `Wizard.jsx:666`, `Agreements.jsx:250,315`, `AgreementTable.jsx:138`. | Multiple | Couples production authorization UX to demo state name. Should use a single `usePermissions()` selector derived strictly from `user.role` (real) or `data.demoRole` (demo). |
| R-02 | **Theme toggle ignores resolved `system` dark preference.** | `Shell.jsx:364` | First click when OS is dark + theme is `'system'` sets `'dark'` instead of `'light'` (appears broken). |
| R-03 | **Orphaned `/account` page** outside `/app` layout with no sidebar link. | `routes/_authenticated/account.tsx`, `Account.jsx` | Users clicking `Settings` expect profile, password, sessions, and account deletion inside `/app/settings`. |
| R-04 | **`AgreementTable` view mode not synced back to URL.** | `AgreementTable.jsx:37–51` | Refreshing or sharing `/app/agreements?view=cards` loses preference after toggle. |
| R-05 | **`StatusPage` `"Return to Workspace"` links to `/` (landing).** | `StatusPage.tsx` | Should navigate to `/app` when signed in or `/login` when anonymous. |
| R-06 | **5 native blocking `window.confirm()` dialogs.** | `AgreementTable.jsx:86`, `Detail.jsx:466,1069`, `Supporting.jsx:346,731` | Unstyled, inaccessible, blocks main thread; replace with unified Radix `AlertDialog`. |

---

## 5. Missing CSS Classes, Hardcoded Styles & Unused Assets

### 5.1 Missing `pages.module.css` Classes (Confirmed by Static Scan)
- `s.label` (`Account.jsx`)
- `s.split` (`AI.jsx`, `Detail.jsx`, `Settings.jsx` — breaks 2-column form grids!)
- `s.rowActions` (`Supporting.jsx` — causes `Preview`/`Download` buttons to touch with 0 gap!)
- `s.centerActions` (`Supporting.jsx` — pagination/load-more alignment!)

### 5.2 Styling & Code Hygiene Stats
- **249 inline `style={{` objects** across app source files.
- **36 hardcoded hex colors** across `error-page.ts`, `Account.jsx`, `AI.jsx`, `Detail.jsx`, `Signing.jsx`, `Supporting.jsx` (dark-mode contrast hazards, notably `#dcfce7`/`#fee2e2` word-diff highlights in `Detail.jsx:1481–1485`).
- **0 `useQuery` / `useMutation` calls** in app code despite TanStack Query being installed and invalidated in 4+ pages.
- **45 unused shadcn/ui files** (`client/src/components/ui/*` — only `tooltip.tsx` imported by app pages).
- **15+ unused direct dependencies** beyond shadcn's unused Radix packages: `@hookform/resolvers`, `date-fns`, `zod`, `cmdk`, `embla-carousel-react`, `input-otp`, `react-day-picker`, `react-hook-form`, `react-resizable-panels`, `recharts`, `sonner`, `vaul` (plus 29 unused `@radix-ui/react-*` packages). Note: `@fontsource-*` CSS is imported in `styles.css` (just unreferenced in `--font-*` vars).

---

## 6. Performance Bottlenecks & Technical Debt

| # | Bottleneck | Location | Fix Direction |
|---|---|---|---|
| P-01 | **Eager static import of `AI.jsx` (35 KB) inside `Dashboard.jsx`** + duplicate drawer state. | `Dashboard.jsx:42, 448` | Reuse `Shell.jsx` drawer + `React.lazy()` for AI assistant panel. |
| P-02 | **Monolithic page files** (`Detail.jsx` 2,277 lines, `Wizard.jsx` 1,298, `Supporting.jsx` 1,279, `AI.jsx` 941, `Settings.jsx` 910, `Signing.jsx` 824). | `client/src/pages/` | Split into focused feature modules + route-level code splitting (`.tsx`). |
| P-03 | **No request caching/deduplication** — 0 `useQuery` hooks; switching tabs or navigating back re-fetches everything; un-debounced `search` calls. | `Dashboard.jsx`, `Agreements.jsx`, `Supporting.jsx`, `Detail.jsx` | Migrate server state cleanly to TanStack Query with proper query keys & `staleTime`. |
| P-04 | **5 redundant `<TooltipProvider>` wrappers inside `.map()` loops.** | `Dashboard.jsx:225`, `Supporting.jsx:1045` | Mount a single `<TooltipProvider>` at app root. |
| P-05 | **`.jsx` files skipped by TypeScript (`checkJs: false`)** — directly allowed F-01 and F-02 runtime crashes into CI! | `client/tsconfig.json` | Incrementally migrate touched pages to `.tsx` during transformation phases. |
