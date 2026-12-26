# Agree2Met RC-2 — Defect Resolution Report

**Branch:** `test/rc2-integrated-acceptance` (local only)

---

## 1. Real Application / Test-Harness Defects Fixed During RC-2

| ID | File | Severity | Root Cause | Fix Applied | Verification |
| --- | --- | --- | --- | --- | --- |
| RC2-01 | `server/tests/unit/phase8-reminder-clock-times.test.ts` | Medium (BullMQ 6 compat) | `phase/12a-containers` upgraded `cron.worker.ts` to BullMQ 6 `upsertJobScheduler`, but missed updating the spy on line 164 (still spying on `add`). | Updated spy expectation from `add` to `upsertJobScheduler`. | `npm --prefix server test` → `52/52` files, `342/342` tests pass. |
| RC2-02 | `client/src/pages/Wizard.jsx` | **High (real bug)** | Debounced autosave ran in edit mode even when `!dirty`, and `setDraft(rowVersion)` bumped `draft` which re-triggered the effect in an infinite autosave loop causing self-`409` conflicts. | Guarded debounced autosave with `if (!loaded || !dirty) return;` and cancelled pending `autosaveTimerRef` inside `save()`. | `workflows-agreements-docs.spec.ts` `11F.3` (3-path conflict) passed (`29.3s`). |
| RC2-03 | `client/src/components/marketing/ProductPreview.tsx` | **High (WCAG critical)** | Preview tab labels (`Workspace`, `Document preview`, `Audit chain`) used `hidden sm:inline` without `aria-label`, causing 3 `axe` `button-name` critical violations at `375px` and `22px` height (`< 24px`). | Added `aria-label={label}` and `min-h-6 py-1.5` on the 3 preview tab buttons. | `landing [light/dark]` & `landing-alias [light/dark]` passed all 5 viewports with `0` axe violations. |
| RC2-04 | `client/src/components/marketing/AiWorkspaceSection.tsx` | Medium (responsive) | AI demo tablist used `flex-nowrap overflow-x-auto`, causing `Review risks` / `Chat` tabs to report element overflow at `375px` and `1024px`. | Changed tablist layout to `flex-wrap`. | `landing [light/dark]` passed all 5 viewports with `0` overflow findings. |
| RC2-05 | `client/src/components/dashboard/MetricCard.tsx` | Medium (WCAG serious) | Dashboard KPI info tooltip buttons were `h-5 w-5` (`20×20px`), failing WCAG 2.2 AA `target-size` (`24×24px`, 6 nodes). | Bumped button size to `h-6 w-6` (`24×24px`). | `dashboard` axe scan reported `0` critical/serious violations. |
| RC2-06 | `client/src/components/workflow/DetailTabs.tsx` | Medium (WCAG keyboard) | Agreement Detail tablist lacked WAI-ARIA roving `tabIndex` and `ArrowRight`/`ArrowLeft`/`Home`/`End` keyboard switching. | Added `tabRefs`, roving `tabIndex={active ? 0 : -1}`, and `handleKeyDown` with `noUncheckedIndexedAccess` guard. | `a11y-responsive.spec.ts` test 55 passed (`24.3s`); `tsc --noEmit` clean. |
| RC2-07 | `client/src/components/layout/WorkspaceSelector.tsx` | Low (WCAG target size) | Sidebar native `<select>` rendered at `147×20px` (`< 24px` target height) across all 14 authenticated desktop routes. | Added `min-h-6` (`24px`). | Re-checked via real-mode build, typecheck, and Vitest. |

---

## 2. E2E Selector Drift Updated (UI Phases 1–10 Modernization)

The following Playwright specs retained pre-redesign native `<dialog>` / `<details>` / demo-class selectors and were aligned to the current accessible Radix UI components without weakening behavioral assertions:

- `e2e/pages/AuthPage.ts` — `logoutFromSidebar` aligned to Radix `DropdownMenu`.
- `e2e/core-flows.spec.ts` — signing `Electronic consent`, `Mark .* as read` aria-label, table-scoped attachment lookup.
- `e2e/landing-auth-flow.spec.ts` — wait for `networkidle` hydration before re-login.
- `e2e/workflows-agreements-docs.spec.ts` — `All changes saved|Draft saved`, `getByRole('dialog')`.
- `e2e/workflows-auth-team.spec.ts` — `Email verified successfully`, `UserAvatar` alt, Radix `ConfirmDialog` for session revoke, removed hidden real-mode `Full name` in Invite dialog, `Agreements` h1, empty-state copy, row selector, `getByRole('dialog')`.
- `e2e/workflows-notif-ai-resilience.spec.ts` — Radix notification popover, `.first()` on dashboard alerts/retry, `/you are offline/i`.
- `e2e/dead-control-audit.spec.ts` & `e2e/phase10-regressions.spec.ts` — Radix notification popover and AI dialog.
- `e2e/cross-browser.spec.ts` — Radix notification popover heading (`Notifications`) open/Esc check (native `<dialog>` kept for `Send for signature`).
- `e2e/a11y-responsive.spec.ts` — Radix notification popover, CommandPalette input (`Ctrl+K`), `Actions for ...` `role="menu"`, mobile `Sheet` (`Workspace navigation`) with slide-in `expect.poll`, and focus-visible `box-shadow` check.

---

## 3. Open Non-Blocking Polish Items (Recorded, Not Hidden)

- **Duplicate CTA on desktop Dashboard:** Header and page body both show a `+ New Agreement` button at `1280px`.
- **Target-size heuristic items:** Native `<summary>` (`View chart data table`), `16×16` checkboxes (`register`, `agreements`), and intentional password-visibility toggle buttons overlapping right-padded `<input>` fields remain documented in `RC2_VISUAL_ACCEPTANCE_REPORT.md`.
- **Linux visual baselines:** Need intentional regeneration in Linux CI after PR approval of the Frontend 2.0 redesign.
