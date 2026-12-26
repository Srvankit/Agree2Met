# Agree2Met RC-2 — Visual Acceptance Report

**Branch:** `test/rc2-integrated-acceptance` (local only)  
**Screenshots directory:** `docs/frontend/screenshots/rc2/` (23 PNGs — synthetic `agree2met_test` fixture data only; zero cookies, tokens, or real user secrets)

---

## 1. Visual Verification Summary

Screenshots were captured against the **real Express API (`:5000`) + real-mode Vite frontend (`:5173`)** connected to PostgreSQL `agree2met_test`, Redis `/1`, S3 `agree2met-test`, and Mailpit:

| File | Viewport / Theme | Directly Inspected? | Observation |
| --- | --- | --- | --- |
| `01-landing-light.png` | `1280×800` Light | Yes | Crisp hero typography, balanced navigation, workspace preview card renders cleanly with legible tabs. |
| `02-login-light.png` | `1280×800` Light | Captured | Clean centered authentication layout (`a11y` checked: 0 axe violations). |
| `03-dashboard-light.png` | `1280×800` Light | Yes | Recaptured after Suspense hydration. Shows live `62` total, `0` drafts, `23` in progress, `10` awaiting signature, `16` completed (`61.5%`), `4` expired, activity chart, lifecycle donut. **Minor polish:** two `+ New Agreement` CTAs visible on desktop (header + body). |
| `04-dashboard-dark.png` | `1280×800` Dark | Yes | High-contrast dark palette, crisp card borders, legible chart and donut legend. |
| `05-dashboard-mobile-375.png` | `375×800` Light | Yes | Single-column KPI stack, zero horizontal overflow, clean mobile header actions. |
| `06-agreements-repository.png` | `1280×800` Light | Yes | Clean repository table with `62` records, tabs, filter bar, avatar groups, and status badges. |
| `07-agreements-mobile-375.png` | `375×800` Light | Captured | Mobile card layout verified by `a11y-responsive.spec.ts` test 55. |
| `08-wizard-new.png` | `1280×800` Light | Captured | Real-mode 6-step wizard creation view. |
| `09-agreement-detail.png` | `1280×800` Light | Yes | Clean tabs (`Overview` through `Reminders`), KPI summary strip, cancelled banner, serif document body, and next-steps card. |
| `10-documents-library.png` | `1280×800` Light | Captured | Real S3-backed documents library. |
| `11-templates-library.png` | `1280×800` Light | Captured | Categories and starter clauses library. |
| `12-analytics.png` | `1280×800` Light | Yes | Live metrics (`62`, `61.5%`, `16`, `2d 3h`, `$2,651,000`) and volume chart. |
| `13-deadlines.png` | `1280×800` Light | Captured | Real deadlines view. |
| `14-notifications.png` | `1280×800` Light | Captured | Real notifications inbox. |
| `15-team.png` | `1280×800` Light | Captured | Team & member management view. |
| `16-settings.png` | `1280×800` Light | Yes | Clean sidebar-tabbed configuration panel with clear redirect to `/app/account` for profile/security. |
| `17-ai-workspace.png` | `1280×800` Light | Yes | Clear disabled-by-default notice, privacy redaction note, legal disclaimer, and conversation history list. |
| `18-signing-portal-lookup.png` | `1280×800` Light | Yes | Minimal, non-enumerating "Link unavailable" state for missing/invalid signing tokens. |
| `flow-b-signer-1.png` | Live E2E | Copied | Real Mailpit-driven signer step from `core-flows.spec.ts`. |
| `flow-c-notifications.png` | Live E2E | Copied | Live creator notification popover after signing completion. |
| `flow-e-pdf-preview.png` | Live E2E | Copied | Live PDF.js document preview inside workspace. |
| `flow-e-integrity-ok.png` | Live E2E | Copied | Live cryptographic audit hash-chain verification pass. |
| `flow-e-version-diff-restore.png` | Live E2E | Copied | Live version comparison & restore workflow. |

---

## 2. Visual Capture Catch During RC-2

The first capture of `03-dashboard-light.png`, `04-dashboard-dark.png`, and `05-dashboard-mobile-375.png` caught the Dashboard mid-Suspense fallback (skeleton loader) because `waitForURL('**/app')` resolved before the lazy `Dashboard` chunk mounted. Those three screenshots were immediately recaptured after awaiting `getByText('Total agreements')` and `getByText('62')` and visually re-inspected.

---

## 3. Baseline Snapshots & Platform Honesty

- Committed Playwright baselines under `e2e/a11y-responsive.spec.ts-snapshots/` are **Linux Chromium** PNGs predating UI Phases 1–10.
- They were **not** overwritten on Windows to avoid cross-platform font-rendering churn and fake green diffs.
- Regenerating and approving those visual baselines must happen on Linux CI as part of final release integration (RC-3/PR review).
