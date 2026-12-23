# Agree2Met — Frontend & UX Audit Report (UI Phase 0)

> **Audit Scope:** Read-only architecture, visual, UX, accessibility, functional, and design-system audit of the Agree2Met frontend. No application code, backend code, CI workflows, dependencies, branches, or pull requests were modified. Phase 12 deployment work is temporarily paused.
> **Date:** 2026-12-23
> **Repository / Branch Inspected:** `Srvankit/Agree2Met` · `phase/12a-containers` at commit `d71dff0` (clean working tree)

---

## 1. Executive Summary

Agree2Met has a **rich, security-conscious backend** (13 Express route groups, ~80+ endpoints, cryptographic SHA-256 audit chains, version diffs, S3 document/attachment storage, virus scanning, AI redaction, reminders, and notification preferences) and a **complete functional surface** covering landing, auth, workspace dashboard, agreement lifecycle, 6-step wizard, signing portal, documents library, AI assistant, deadlines, notifications, analytics, team management, and settings.

However, the **frontend experience lags far behind modern SaaS benchmarks** (Linear, Stripe, Vercel, PandaDoc) and exhibits **critical real-mode integration bugs**, **severe design-system fragmentation**, and **visual/structural polish defects** that directly undermine user trust:

1. **Tailwind CSS v4 is installed and configured in Vite, yet never imported in `client/src/styles.css`** — every utility class used by `client/src/components/ui/*` (including `tooltip.tsx`, which IS imported on Dashboard and Analytics) renders unstyled.
2. **Self-hosted fonts are loaded but unused** — `@fontsource-variable/inter`, `@fontsource/source-serif-4`, and `@fontsource/jetbrains-mono` are imported in `styles.css`, yet `--font-ui`, `--font-document`, and `--font-mono` fall back to `'Inter', Arial`, `Georgia`, and `'SFMono-Regular', Consolas`.
3. **Critical real-mode runtime crash in the Agreement Wizard** — `Wizard.jsx:588` calls `agreementsService.sendForSignature(...)`, which does not exist on `agreementsService` (the real method is `sendAgreementForSignature`).
4. **Visually broken Dashboard & Analytics charts in real mode** — KPI cards show live totals (`63 Total agreements`, `16 Completed`, etc.), while `ActivityChart`, `StatusDonut`, and `CategoryBars` bind to mock `data.agreements` (empty in real mode) and render flat zeros and `"Nov 1..Nov 25"` placeholder labels right below them.
5. **Dual design system with massive dead dependency bloat** — 46 shadcn/ui primitives exist under `client/src/components/ui/`, but only `tooltip.tsx` is imported by app code. The entire app actually runs on legacy minified CSS modules in `client/src/components/demo/` and `client/src/pages/pages.module.css` (with **missing CSS classes** like `s.split`, `s.rowActions`, `s.centerActions`, and `s.label`), plus **249 inline `style={{` objects** and **36 hardcoded hex colors** that break dark mode.
6. **Monolithic `.jsx` pages bypassing TypeScript strictness** — `tsconfig.json` has `allowJs: true, checkJs: false`, leaving all 13 `.jsx` pages unchecked (`Detail.jsx` is **2,277 lines**, `Wizard.jsx` **1,298 lines**, `Supporting.jsx` **1,279 lines**, `AI.jsx` **941 lines**, `Settings.jsx` **910 lines**, `Signing.jsx` **824 lines**). That directly hid real bugs such as `data.update(...)` crashes in `Detail.jsx` and the missing `sendForSignature` method in `Wizard.jsx`.
7. **TanStack Query is installed and wired globally, yet 0 components use `useQuery` or `useMutation`** — pages manually juggle `useState` + `useEffect` + race-prone fetches + ad-hoc `queryClient.invalidateQueries()` calls that invalidate nothing.

---

## 2. Repository & Branch Audit

### 2.1 Working Tree & Divergence

| Check | Result |
|---|---|
| Active branch | `phase/12a-containers` |
| HEAD commit | `d71dff0` (matches `origin/phase/12a-containers`) |
| Working tree | Clean prior to generating `docs/frontend/*.md` |
| `origin/main` commit | `3b3b034` (`Phase/12 deployment (#53)`) |
| `origin/main...phase/12a-containers` | `0` behind, `52` ahead |
| `origin/main...phase/12c-deploy-ops` | `0` behind, `42` ahead |
| `phase/12a-containers...phase/12c-deploy-ops` | `18` / `8` diverged |
| `origin/main...feat/landing-and-auth-flow` | `0` behind, `8` ahead (already merged into `phase/12a-containers` via `83dd558`) |

### 2.2 Recommended Safe Baseline for `feat/frontend-transformation`

*(Recommendation only — branch has NOT been created.)*

| Candidate Base | Pros | Cons | Verdict |
|---|---|---|---|
| `origin/main` (`3b3b034`) | Already merged Phases 0–11 + initial Phase 12; unaffected by in-flight PR #55 CI fixes. | **Missing** the `feat/landing-and-auth-flow` merge (`83dd558`) and 52 commits of SSR CSP / `VITE_APP_MODE` / BullMQ 6 / runtime hygiene work present on `phase/12a-containers`. Would cause painful merge conflicts later. | **Avoid** unless PR #55 is abandoned. |
| `phase/12a-containers` (`d71dff0`) | Includes latest landing/auth flow, `server-prod-csp.test.ts`, `serviceMode.ts` production enforcement, and all latest frontend regression tests. | Contains in-flight Phase 12A Dockerfile/CI commits (`d71dff0` CI is still `PENDING CI`). | **Recommended baseline** — branch `feat/frontend-transformation` from `phase/12a-containers` once PR #55's final CI status is confirmed (or stack onto `phase/12a-containers` cleanly, targeting PR into `phase/12a-containers` first or rebasing onto `main` after Phase 12A merges). |

**Safeguard rules for the new branch:**
- Do NOT touch `docker/`, `.github/workflows/`, `ops/`, or `server/` during frontend transformation phases.
- Preserve `VITE_APP_MODE=real` production enforcement, CSP rules tested by `server-prod-csp.test.ts`, and `vite-security.ts`.
- Keep all existing E2E routes (`/landing`, `/login`, `/register`, `/auth`, `/app/*`, `/sign/*`, `/account`, `/status`, `/privacy`, `/terms`, `/accept-invitation`, `/verify-email`, `/forgot-password`, `/reset-password`) working at identical URLs.

---

## 3. Frontend Architecture Overview

### 3.1 Tech Stack & Versions (`client/package.json`)

| Layer | Technology | Status / Notes |
|---|---|---|
| UI Framework | React `19.2`, React DOM `19.2` | Modern, keep. |
| Build & Dev | Vite `8.1.7`, TypeScript `5.8.3` | `strict: true`, `allowJs: true`, `checkJs: false` (all `.jsx` pages unchecked). |
| Routing / SSR | TanStack Router `1.170.42`, TanStack Start `1.168.61`, Nitro | File-based routes in `client/src/routes/`; SSR enabled globally, `ssr: false` on `/app` (`app.tsx:5`). |
| Data Fetching | TanStack Query `5.101.1` | Per-request `QueryClient` in `router.tsx:7`, **0** `useQuery`/`useMutation` calls in app code! |
| Styling | Tailwind CSS `4.3.5` (`@tailwindcss/vite`), `tw-animate-css` | **Configured in Vite, NOT imported in `styles.css`.** Active styling uses CSS Modules. |
| UI Primitives | 46 shadcn/ui files (`@radix-ui/*`) + `lucide-react` | Only `tooltip.tsx` imported by app pages. Legacy `components/demo/ui.jsx` drives the real UI. |
| Charts / Forms / Dates | `recharts`, `react-hook-form`, `@hookform/resolvers`, `zod`, `date-fns` | **0 imports in app code.** Custom hand-rolled SVGs in `Charts.jsx` and manual form state everywhere. |
| PDF Preview | `pdfjs-dist` | Dynamically imported in `AttachmentPreviewModal.jsx:32` with `isEvalSupported: false`. |
| Fonts | `@fontsource-variable/inter`, `@fontsource/source-serif-4`, `@fontsource/jetbrains-mono` | CSS imported in `styles.css:1–3`, **never referenced in `--font-*` vars**. |
| Unit Tests | Vitest `4.1.12`, Testing Library, `jsdom`, `v8` coverage | 21 test files in `client/src/test/` + `domain/lifecycle.test.ts` + `services/audit.test.ts`. Note: `vitest.config.ts:11` only includes `*.{test,spec}.{ts,tsx}` — `.js` files wouldn't match. |
| E2E / Visual / A11y | Playwright (`e2e/`) | 10+ spec files, Windows & Linux snapshots, axe a11y checks, dead-control canary harness. |

### 3.2 Directory & File Counts

| Category | Directory | Count |
|---|---|---|
| Route files (excl. `README.md`) | `client/src/routes/` | **22** (21 route/layout TSX files + `__root.tsx`) |
| Page modules (excl. `pages.module.css`) | `client/src/pages/` | **14** (13 `.jsx` + 1 `.tsx`) |
| Legacy app components (excl. 2 `.module.css`) | `client/src/components/demo/` | **8** |
| shadcn/ui primitive files | `client/src/components/ui/` | **46** (only **1** used by app: `tooltip.tsx`) |
| Service & mock modules | `client/src/services/` | **24** (incl. `mock/`, `audit.test.ts`, `mock.js`, `index.ts`) |
| Unit/integration tests | `client/src/test/` | **21** |
| Server API route files | `server/src/api/routes/` | **13** |

### 3.3 Key Architectural Weaknesses

1. **Routing & State Split:**
   - All authenticated app sections share a single catch-all route `client/src/routes/app.$page.tsx` → `WorkspacePage.jsx` switch statement instead of typed child routes.
   - `/account` (`_authenticated/account.tsx`) sits outside `/app` and is unlinked from the sidebar, duplicating `/app/settings`.
   - `Workspace.jsx` mixes demo store state (`data.agreements`, `data.categories`, `data.demoRole`, `data.organization`, `data.profile`), real auth session state (`user`), UI state (AI drawer, theme, toast), and org switching in one monolithic React context.
2. **API Integration Layer:**
   - `api.ts` is well-engineered (HttpOnly cookies, CSRF double-submit header, single-flight 401 refresh, `ETag`/`If-None-Match` helper, `Retry-After` parsing, safe auth error sanitization).
   - However, pages frequently bypass consistent caching/loading patterns with ad-hoc `useState` + `useEffect`, causing duplicate calls, stale closures, un-debounced keystroke requests, and dead `invalidateQueries()` calls.
3. **Auth & Authorization:**
   - `RequireAuth.tsx` protects `/app`; `validateSafeRedirect` in `lib/redirect.ts` safely prevents open redirects.
   - Inconsistency: `Wizard.jsx:666` checks `canWrite(data.demoRole)` rather than `user?.role`; `Agreements.jsx` and `AgreementTable.jsx` also check `data.demoRole`. While `Workspace.jsx` attempts to sync `demoRole`, coupling real RBAC checks to a variable named `demoRole` is fragile.
4. **Styling & Performance:**
   - `styles.css` (10 lines), `ui.jsx` (18 lines), `ui.module.css` (1 line), `Shell.module.css` (5 lines), and `pages.module.css` (6 lines) are **minified single-line files**, hostile to review, diffing, and maintenance.
   - `Dashboard.jsx:42,448` statically imports the entire 35 KB `AI.jsx` module just for its duplicate drawer state instead of reusing `Shell.jsx`'s `openAiDrawer()`.
   - **249 inline `style={{` objects** and **4 missing CSS module classes** (`s.label`, `s.split`, `s.rowActions`, `s.centerActions`).
   - **~35+ unused npm packages** installed in `client/package.json` (`@radix-ui/*` except tooltip, `cmdk`, `sonner`, `vaul`, `recharts`, `react-hook-form`, `@hookform/resolvers`, `zod`, `date-fns`, `embla-carousel-react`, `input-otp`, `react-day-picker`, `react-resizable-panels`).

---

## 4. Visual & UX Audit

### 4.1 Inspection Method Transparency

No live backend database/Redis stack was started during this audit-only phase (per constraints and local environment setup). Visual findings are derived from **15 existing committed Playwright screenshots** in `e2e/a11y-responsive.spec.ts-snapshots/` and `e2e/artifacts/`. All other pages were audited strictly through **source code review**.

- **Visually inspected via existing Playwright screenshots (15 PNGs):**
  - `01-landing-chromium-win32.png` (`/landing`)
  - `02-login-chromium-win32.png` (`/login`)
  - `03-dashboard-light-chromium-win32.png` (`/app`, light mode)
  - `04-dashboard-dark-chromium-win32.png` (`/app`, dark mode)
  - `05-dashboard-mobile-375-chromium-win32.png` (`/app`, 375px mobile)
  - `06-agreements-desktop-chromium-win32.png` (`/app/agreements`, desktop)
  - `07-agreements-mobile-375-chromium-win32.png` (`/app/agreements`, 375px mobile)
  - `08-wizard-chromium-win32.png` (`/app/new`, step 1)
  - `09-agreement-detail-chromium-win32.png` (`/app/agreements/$id`, Overview tab)
  - `10-signing-portal-chromium-win32.png` (`/sign/$token`, invalid token state)
  - `flow-b-signer-1.png` (`/sign/$token`, post-sign confirmation)
  - `flow-c-notifications.png` (Notifications modal overlay)
  - `flow-d-ai-explain.png` (`/app/ai`, Explain Clause mode)
  - `flow-e-documents-library.png` (`/app/documents`, Attachments filter)
  - `flow-e-version-diff-restore.png` (`/app/agreements/$id`, Versions tab with diff & restore banner)
- **Source-code reviewed only (no screenshot inspected):**
  - `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/accept-invitation`, `/privacy`, `/terms`, `/status`, `/account`, `/app/archive`, `/app/templates`, `/app/deadlines`, `/app/notifications` (full page), `/app/analytics`, `/app/team`, `/app/settings`, `/sign/` (landing/manual token entry), and `Detail.jsx` tabs `Document`, `Documents`, `Parties`, `Activity & Audit`, `Files`, `Reminders`.

*(Note: `e2e/artifacts/a11y-audit-summary.json` is currently `[]`.)*

### 4.2 Confirmed Visual & UX Defects (from screenshots)

| Screen | Screenshot | Defect Observed |
|---|---|---|
| Landing (`/landing`) | `01-landing-chromium-win32.png` | Sparse, flat layout; preview chart shows flat 0–1 lines with hardcoded `Nov 1..Nov 25`; 3 unlabelled grey icon buttons in preview bar; `<Badge tone="...">` props mismatch `Badge({ status })`. |
| Login (`/login`) | `02-login-chromium-win32.png` | Password visibility eye icon floats **outside** the input border to the right; no card container, split brand panel, or security/trust messaging. |
| Dashboard Light & Dark | `03-dashboard-light`, `04-dashboard-dark` | **Data contradiction:** KPIs show `63` / `16` / `23` / `10` / `4`, while line chart is flat at `0` and donut shows `0 Total agreements`; sidebar shows `Agreements 0`; toast close `×` button has low/invisible contrast on dark toast bg; Arial fallback typography. |
| Dashboard Mobile (375px) | `05-dashboard-mobile-375` | Toast overlaps the `"Agreement activity"` card title and wraps awkwardly onto 3 lines; topbar breadcrumb truncates to `Dashbo...`. |
| Agreements Desktop | `06-agreements-desktop` | Duplicate `+ New Agreement` CTA (topbar + heading); empty `Parties` column across every row; sidebar `Agreements 0` vs `62 agreements`. |
| Agreements Mobile (375px) | `07-agreements-mobile-375` | Breadcrumb truncates to `Agreem...`; tabs (`All agreements`, `Needs action`) wrap onto 2 lines; search + 4 filter selects + view toggle stack into 5+ rows pushing cards far below fold. |
| Wizard (`/app/new`) | `08-wizard` | Topbar still displays `+ New Agreement` while inside the wizard; sidebar says `"Pro workspace"` (hardcoded); preview document uses `Georgia` fallback instead of `Source Serif 4`. |
| Detail (`/app/agreements/$id`) | `09-agreement-detail`, `flow-e-version-diff-restore` | Two adjacent tabs named **`Document`** and **`Documents`** (confusing IA); `flow-e-version-diff-restore` uses hardcoded light-only `#dcfce7`/`#fee2e2` word-diff highlights (breaks dark mode); toast covers card heading; sidebar bottom footer clips `Settings` in full-page/short-viewport render. |
| Documents (`/app/documents`) | `flow-e-documents-library` | **Zero padding** inside Storage Usage panel (`Storage Usage` flush against border); `Preview`/`Download` buttons touch flush with 0 gap (`s.rowActions` missing in CSS); `Type` select label breaks vertical alignment with search bar; attachment with `CLEAN` status displays misleading **`Completed`** badge; sidebar footer clips `Settings`. |
| AI Assistant (`/app/ai`) | `flow-d-ai-explain` | Confusing **double input** (full-width `Clause text to explain` textarea stacked directly above `Ask about a clause or agreement...` prompt box); disclaimer duplicated twice in one viewport; all conversation titles truncated `"explain clause s..."` with no timestamp/mode badge; sidebar detaches/clips `Settings` on tall pages. |
| Notifications Modal | `flow-c-notifications` | Backdrop stops short of the bottom on tall pages (leaves bright un-blurred strip); checkmarks on right lack labels/tooltips. |
| Signing Portal | `10-signing-portal`, `flow-b-signer-1` | Invalid-link state is bare centered text with no card/CTA/help; post-sign state for Signer One renders **`Download Executed PDF`** button while copy simultaneously says PDF is only available *after all required participants sign*; button icon alignment looks offset. |

### 4.3 Brand & Visual Quality Assessment vs Benchmarks

| Benchmark | What They Do Well | Agree2Met Today |
|---|---|---|
| **Linear** | Crisp Inter typography, keyboard-first `⌘K`, compact calm hierarchy, zero visual noise, crisp dark mode | Typography falls back to Arial; `⌘K` searches mock store only (0 results in real mode); dark mode has 36 hardcoded hex leaks; duplicate CTAs. |
| **Stripe** | Trustworthy spacing, cohesive cards/tables, progressive disclosure, clear status/data integrity | KPI vs chart contradiction (`63` vs `0`); empty `Parties` column; flat Storage Usage box; duplicated `Document`/`Documents` tabs. |
| **Vercel** | Restrained monochrome + sharp accent, intentional landing showcase, clear docs/status pages | Stale `StatusPage` (`"Phase 1 Infrastructure Verification"`, localhost dev leak); bare landing preview with fake flat charts. |
| **PandaDoc** | Focused document authoring canvas, unambiguous signing UX, intuitive clause library | 6-step wizard works functionally but lacks sticky actions/step validation affordance and crashes on real Send; Templates page is still mock-only. |

---

## 5. Recommended Design Direction (Unique Agree2Met Identity)

**"Precision Legal Workspace"** — calm, authoritative, and cryptographically trustworthy without feeling stiff or generic:

- **Palette:** Refine the existing OKLCH violet-indigo brand hue (`~279°`) as a disciplined signature accent (paired with cool slate neutrals, never overwhelming surfaces) and strictly enforce semantic tokens (`--success`, `--warning`, `--danger`, `--info`) with automated WCAG AA contrast tests extended to cover diff highlights, toasts, and charts.
- **Typography:** Activate the already-bundled `@fontsource-variable/inter` (UI, tabular numerals for KPIs/currency/hashes), `@fontsource/source-serif-4` (legal agreement document reading & live preview), and `@fontsource/jetbrains-mono` (reference IDs like `ACM-2026-062`, SHA-256 digests, timestamps).
- **Signature Visual Element:** Subtle, trustworthy **integrity/verification motifs** (crisp seal badges, monospace hash pills with copy feedback, timeline rail on audit trails, quiet bordered paper surface for agreements).
- **Layout Rhythm:** Consistent `4px`/`8px` spacing scale, crisp `1px` borders over heavy drop shadows, generous padding (`20px–24px` panels, `16px–24px` section gaps), single primary CTA per view, and clean responsive collapsing (filter drawer on mobile, sticky shell footer without overlapping nav).
- **Keep Existing Technologies:** Standardize on **Tailwind CSS v4 + existing `client/src/components/ui/` shadcn/ui primitives** (pruned to what is actually used), migrate `Shell`/`ui.jsx`/`pages.module.css` incrementally, and adopt **TanStack Query** (`useQuery`/`useMutation`) properly for server state. Zero framework migrations.

---

## 6. Key Findings & Companion Documents

| Document | Contents |
|---|---|
| [FRONTEND_PAGE_INVENTORY.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/FRONTEND_PAGE_INVENTORY.md) | Complete inventory of all 22 routes, 14 page modules, modals, layouts, secondary/admin screens, endpoints, data sources, auth/RBAC, UX/a11y/responsive issues, and redesign priorities. |
| [FRONTEND_FUNCTIONALITY_MATRIX.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/FRONTEND_FUNCTIONALITY_MATRIX.md) | All confirmed broken features, mock/hardcoded leaks, missing/wrong API calls, dead controls, missing CSS classes, auth/RBAC flaws, unused dependencies, performance bottlenecks, and FE vs BE defect classification. |
| [DESIGN_SYSTEM_AUDIT.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/DESIGN_SYSTEM_AUDIT.md) | Tokens, typography, colors, components, charts, dark/light themes, breakpoints, and retain/refactor/replace/consolidate matrix for all 46 `components/ui/*` + 8 `components/demo/*` components. |
| [FRONTEND_TRANSFORMATION_PLAN.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/FRONTEND_TRANSFORMATION_PLAN.md) | Sequential phased roadmap (UI Phases 1–10) with scoped tasks, affected files, dependencies, acceptance criteria, testing requirements, and complexity estimates. |

---

## 7. Verification Limitations

- No live backend server, PostgreSQL, or Redis instance was executed during this audit.
- Existing Playwright baseline/artifact PNGs were visually inspected directly; remaining pages were audited from source code only (clearly marked in `FRONTEND_PAGE_INVENTORY.md`).
- Remote CI result for PR #55 commit `d71dff0` remains `PENDING CI` (unrelated to this audit-only phase).
