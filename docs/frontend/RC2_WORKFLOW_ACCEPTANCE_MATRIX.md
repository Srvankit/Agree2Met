# Agree2Met RC-2 — Workflow Acceptance Matrix

**Branch:** `test/rc2-integrated-acceptance` (local only)  
**Environment:** Real Express API (`:5000`) + Vite real mode (`:5173`) + PostgreSQL `agree2met_test` (`:5433`) + Redis `/1` (`:6379`) + S3 `agree2met-test` (`:9000`) + Mailpit (`:1025`/`:8025`) + ClamAV (`:3310`)

| # | Workflow / Capability | Verification Source | Status | Honest Notes / Caveats |
| --- | --- | --- | --- | --- |
| 1 | Public landing page, theme toggle & marketing preview tabs | `landing-auth-flow.spec.ts`, `a11y-responsive.spec.ts`, `01-landing-light.png` | **PASS** | Fixed `ProductPreview.tsx` `button-name` & `min-h-6` and `AiWorkspaceSection.tsx` tablist wrapping. |
| 2 | User registration, Mailpit email verification & re-login | `workflows-auth-team.spec.ts` (`11F.1`), `landing-auth-flow.spec.ts` | **PASS** | Full real-DB & Mailpit delivery verified. |
| 3 | Session management, 401 refresh & logout | `workflows-auth-team.spec.ts`, `workflows-notif-ai-resilience.spec.ts` (`11F.8`) | **PASS** | Radix `ConfirmDialog` session revoke & sidebar menu logout verified. |
| 4 | Organization switching & tenant isolation (RC-1) | `server` RC-1 suites (`10/10` int, `9/9` unit), `authorization-matrix` (`604` assertions) | **PASS** | RC-1 category tenant isolation preserved verbatim from `origin/main` `8790c01`. |
| 5 | Team invitations, role boundaries & member lifecycle | `workflows-auth-team.spec.ts` (`11F.2 & 11F.9`) | **PASS** | Real-mode invite modal flow verified end-to-end. |
| 6 | Dashboard live KPIs, SQL parity & timeframe filtering | `core-flows.spec.ts` `(a)`, `workflows-notif-ai-resilience.spec.ts`, `03-dashboard-light.png`, `04-dashboard-dark.png`, `05-dashboard-mobile-375.png` | **PASS** | MetricCard info buttons bumped to `h-6 w-6` (`24×24px`). Minor polish note: desktop renders `+ New Agreement` in both header and page body. |
| 7 | Agreement repository, search, filters, archive & mobile cards | `workflows-agreements-docs.spec.ts`, `a11y-responsive.spec.ts`, `06-agreements-repository.png`, `07-agreements-mobile-375.png` | **PASS** | Row dropdown keyboard open/Esc, mobile card collapse at `375px` verified. |
| 8 | 6-step Agreement Creation Wizard & optimistic concurrency | `core-flows.spec.ts`, `workflows-agreements-docs.spec.ts` (`11F.3`), `cross-browser.spec.ts` | **PASS** | Fixed real `Wizard.jsx` `!dirty` autosave self-conflict (`409`) loop; 3-path conflict resolution verified. |
| 9 | Agreement Detail workspace, tabs, versions, diff, restore & integrity | `core-flows.spec.ts` `(e)`, `a11y-responsive.spec.ts`, `09-agreement-detail.png`, `flow-e-*.png` | **PASS** | Fixed real `DetailTabs.tsx` missing WAI-ARIA `ArrowRight`/`ArrowLeft`/`Home`/`End` keyboard switching. |
| 10 | Documents library, upload, ClamAV scan & PDF.js preview | `core-flows.spec.ts` `(e)`, `workflows-agreements-docs.spec.ts` (`11F.6`), `10-documents-library.png` | **PASS** | Real S3 test bucket `agree2met-test` and PDF.js preview verified. |
| 11 | Send for signature (`<dialog>`), Mailpit link & multi-signer draw/type signing | `core-flows.spec.ts` `(b+c)`, `cross-browser.spec.ts` (Chromium/Firefox/WebKit), `workflows-signing-integrity.spec.ts` | **PASS** | BullMQ PDF worker generated valid `%PDF-` executed document; keyboard-only typed sign & focus return passed. |
| 12 | Public signing invalid/missing token safety | `a11y-responsive.spec.ts`, `18-signing-portal-lookup.png` | **PASS** | Renders non-enumerating "Link unavailable" state. |
| 13 | Notifications popover, inbox page & mark-as-read | `core-flows.spec.ts` `(c)`, `cross-browser.spec.ts`, `dead-control-audit.spec.ts` | **PASS** | Esc closes popover and returns focus to bell trigger. |
| 14 | Analytics charts, accessible data tables & deadlines | `a11y-responsive.spec.ts`, `12-analytics.png`, `13-deadlines.png` | **PASS** | `ActivityTrendChart` `Period` data table verified present. |
| 15 | AI Assistant workspace & privacy controls | `core-flows.spec.ts` `(d)`, `phase10-regressions.spec.ts`, `17-ai-workspace.png` | **PASS (fake provider)** | Verified opt-in, privacy notice, explain, disclaimer, and delete with `AI_PROVIDER=fake` only. Live paid LLM untested. |
| 16 | Offline banner & resilience | `workflows-notif-ai-resilience.spec.ts` (`11F.10`) | **PASS** | Displays offline banner matching `AppShell.tsx`. |
| 17 | Legal pages (`/privacy`, `/terms`) | Route & axe checks | **BETA PLACEHOLDER** | Accessible, zero axe errors, placeholder copy pending legal review before production launch. |
| 18 | Visual regression CI baselines (Linux PNGs) | `e2e/a11y-responsive.spec.ts-snapshots/` | **DEFERRED** | Intentional redesign diffs; Linux baselines must be reviewed/updated in CI on Linux. |
