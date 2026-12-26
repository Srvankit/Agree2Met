# Agree2Met — Frontend Architecture & Complexity Audit (UI Phase 9)

> **Baseline Commit:** `a770431` (end of UI Phase 8).  
> **Line counts measured directly from disk** via PowerShell `Get-Content`.

---

## 1. Page Module Inventory (Baseline Line Counts)

| Page File | Lines | Primary Responsibility | Phase 9 Action |
|---|---:|---|---|
| `Detail.jsx` | **2,306** | Agreement detail workspace (8 tabs, signing, reminders, attachments, versions, integrity) | Extract `DetailErrorState.tsx` + `detailHelpers.ts` (keep Phase 1 `update` & E2E `confirm()` contracts) |
| `Wizard.jsx` | **1,487** | 6-step agreement builder, autosave, 3-path conflict resolution, template handoff, SPA blocker | Extract `wizardHelpers.ts` + `WizardConflictModal.tsx` (keep Phase 1 `finalConfirmed` checks verbatim) |
| `Supporting.jsx` | **1,325** | Legacy multipurpose page (delegates `deadlines`/`notifications`/`team`; unreachable branches) | **Prune dead branches** — keep thin delegator + `documents` compat path for `phase10-documents-integrity.test.tsx` |
| `AI.jsx` | **996** | AI workspace & drawer (5 modes, persistent conversations, redaction, feedback, abort) | Keep intact (clean 2-pane UI; live API verified) |
| `Settings.jsx` | **935** | 6-tab settings shell (Profile, Security, Notifications, Appearance, Org, Data) | Keep intact (real-mode org rename read-only verified) |
| `Agreements.tsx` | **878** | Agreement repository & archive | Keep intact (Phase 5 modularized) |
| `Dashboard.tsx` | **684** | Workspace overview & KPIs | Keep intact (Phase 4 modularized) |
| `Auth.tsx` | **683** | Login, register, forgot/reset/verify auth flows | Keep intact (Phase 3 modularized) |
| `Documents.tsx` | **682** | Document library & storage quota | Keep intact (Phase 5 modularized) |
| `Signing.jsx` | **652** | External signing portal orchestrator (`840` → `652` in Phase 7) | Keep intact (6 modular subcomponents under `components/signing/`) |
| `Deadlines.tsx` | **647** | Calendar & list deadlines + reminders | Keep intact (Phase 8 dedicated page) |
| `Team.tsx` | **598** | Members directory + full invite lifecycle | Keep intact (Phase 8 dedicated page) |
| `Account.jsx` | **487** | Personal profile, avatar, password, sessions, delete | Keep intact (Phase 8 real-mode isolation verified) |
| `Analytics.tsx` | **452** | Dedicated analytics view | Keep intact (Phase 4 modularized) |
| `Templates.tsx` | **388** | Categories & starter clauses library | Keep intact (3 modular subcomponents under `components/templates/`) |
| `Notifications.tsx` | **351** | Notification inbox & Bell sync | Keep intact (Phase 8 dedicated page) |
| `StatusPage.tsx` | **246** | Public system health page | Keep intact |
| `Landing.tsx` | **186** | Public marketing page | Keep intact (11 modular subcomponents under `components/marketing/`) |
| `AcceptInvitation.tsx` | **128** | Public org invitation acceptance | Keep intact |
| `WorkspacePage.jsx` | **83** | Lazy route dispatcher for `/app/$page` | Keep intact |

---

## 2. Structural Notes & Constraints

- **Preserved test contracts:**
  - `phase1-foundation-fixes.test.tsx` reads `Wizard.jsx` and `Detail.jsx` source text via `fs.readFileSync` (`sendAgreementForSignature`, `if (actionType === 'SEND' && !finalConfirmed)`, `disabled={sending || !finalConfirmed}`, `checked={finalConfirmed}`, `update` destructuring, zero `data.update(`).
  - `e2e/workflows-agreements-docs.spec.ts:202` handles native `confirm()` on `Detail.jsx`'s `Delete draft` button.
- **Unchanged backend security blocker:** `getCategoryTemplateClauses(categoryId)` (`server/src/services/agreement.service.ts:1738`) lacks caller `organizationId` verification on the backend and must be remediated before public deployment.
