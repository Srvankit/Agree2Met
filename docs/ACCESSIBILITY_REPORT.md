# Agree2Met Accessibility & Responsive QA Report (Section 11E)

**Date:** 2026-12-07  
**Branch:** `phase/11b-qa-part2`  
**Standards Target:** WCAG 2.2 Level AA  
**Test Suites:** `e2e/a11y-responsive.spec.ts` (`5/5` passed on Chromium), `e2e/cross-browser.spec.ts` (`3/3` passed across Chromium, Firefox, WebKit)

> [!IMPORTANT]
> **Scope & Honesty Disclaimer:** This audit evaluates Agree2Met against WCAG 2.2 AA criteria using automated (`@axe-core/playwright`), DOM geometry, CSS token, and Playwright keyboard-only/browser-emulation checks. Automated tools and programmatic keyboard suites detect only a subset of accessibility barriers. **This report is an internal engineering QA verification record and is NOT a formal WCAG conformance certification.** Live assistive-technology testing with manual screen readers (NVDA, JAWS, VoiceOver) and human usability evaluation were not performed (`Cannot verify` without manual AT sessions).

---

## 1. Automated `axe-core` Audit Coverage (Section 11E.1)

Executed `@axe-core/playwright` with tags `['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']` across light (`data-theme="light"`) and dark (`data-theme="dark"`) themes at `375px`, `768px`, and `1280px` viewports:

- **Total route × theme × width scans recorded:** `163` (`e2e/artifacts/a11y-audit-summary.json`)
- **Critical violations:** `0`
- **Serious violations:** `0`
- **Moderate / Minor violations:** `0`

| Group | Routes Audited | Themes | Widths | Critical/Serious | Moderate/Minor | Status |
|---|---|---|---|---:|---:|---|
| Public & Auth | `/landing`, `/login`, `/register`, `/forgot-password`, `/reset-password?token=...`, `/verify-email?token=...`, `/terms`, `/privacy`, `/status` | Light, Dark | 375, 768, 1280 | 0 | 0 | Done |
| Signing Portal Static | `/sign`, `/sign#invalid-token-probe` | Light, Dark | 375, 768, 1280 | 0 | 0 | Done |
| Authenticated Workspace | `/`, `/app/agreements`, `/app/archive`, `/app/new`, `/app/agreements/:id`, `/app/documents`, `/app/templates`, `/app/analytics`, `/app/deadlines`, `/app/notifications`, `/app/team`, `/app/ai`, `/app/settings`, `/app/account` | Light, Dark | 375, 768, 1280 | 0 | 0 | Done |
| Live Signing Portal States | `sign-consent`, `sign-capture-type` | Light, Dark | 375, 768, 1280 | 0 | 0 | Done |

---

## 2. Keyboard-Only E2E & ARIA Semantics (Sections 11E.2 & 11E.3)

All checks below executed via real keyboard events (`Tab`, `Enter`, `Space`, `Escape`, `ArrowRight`, `Ctrl/Cmd+K`) in `e2e/a11y-responsive.spec.ts`:

| Check Area | Verified Behavior | Status |
|---|---|---|
| Login & Auth Forms | Keyboard form submission, `aria-describedby` / `aria-invalid`, focus moves to first invalid field on validation error | Done |
| Wizard (All 6 Steps) | Error banner (`#wizard-form-error`), first invalid field focused (`Agreement name`), full keyboard progression through steps 1–6 | Done |
| Send for Signature `<dialog>` | Keyboard `Enter` opens modal, `Escape` closes modal cleanly, focus restores to `Send for signature` trigger (`prevFocusRef`) | Done |
| Signing Portal Typed Signature | Keyboard `Space` checks consent box, progresses cleanly (`Review document →` -> `Continue to signature →`), `Switch to typed signature` tab clearly offered next to drawn canvas pad, full keyboard completion | Done |
| Modals & Command Palette | `Ctrl/Cmd+K` opens command palette `<dialog>`, focus enters input/controls cleanly, `Escape` closes and restores focus; Notification `<dialog>` fits within `375px` viewport and traps/closes on `Escape` | Done |
| Row Action Menus (`<details>`) | Keyboard `Enter` opens `.menu` dropdown, `Escape` closes `<details>` and returns focus to `<summary aria-label="More actions">` | Done |
| Tabs & Data Widgets | WAI-ARIA `role="tab"` / `role="tabpanel"` with `ArrowRight` / `ArrowLeft` / `Home` / `End` switching; `<details><table>` text/table alternatives added below SVG charts (`Charts.jsx`); native `<input type="date">` & `<input type="file">` keyboard-reachable | Done |
| Live Regions & Status Badges | `aria-live="polite"` on toast notifications (`Workspace.jsx`) and PDF finalization status (`Detail.jsx`); status badges render descriptive text labels + icons + color tokens (never color alone) | Done |
| Visible Focus & Landmarks | Global `:focus-visible` (`2px solid var(--primary)`, `outline-offset: 2px`), explicit `<header>`, `<aside>`, `<main>` landmarks and clean heading hierarchy verified by `axe-core` | Done |
| Reduced Motion & Contrast | `@media (prefers-reduced-motion: reduce)` zeroes animation/transition durations; `prefers-reduced-motion: reduce` emulated cleanly; light & dark WCAG AA token contrast verified across all interactive surfaces | Done |
| Zoom Reflow (200% & 400%) | Tested `/landing`, `/login`, `/`, `/app/agreements`, `/app/new` at `640px` (200%) and `320px` (400%) with `scrollWidth <= innerWidth + 2` | Done |
| Minimum Target Sizes | Verified standalone interactive buttons/controls meet WCAG 2.2 SC 2.5.8 `>= 24x24px` (mobile media queries raise buttons/tabs to `44px`, icon buttons/menu triggers to `40px`) | Done |

---

## 3. Responsive Verification & Visual Baselines (Section 11E.4)

### 3.1 Automated Geometry Assertions
Every public, signing, and authenticated route was measured across `375`, `768`, `1024`, `1280`, and `1440` widths in both light and dark themes:
- **Horizontal page overflow (`scrollWidth <= innerWidth + 2`):** `0` violations across all 25 routes.
- **Viewport element clipping & overlapping interactive bounding boxes:** `0` collisions (`overlaps: []`, `overflowElements: []`).
- **Sidebar-to-drawer breakpoint:** At `<= 900px` (`375px` & `768px`), fixed sidebar collapses cleanly into an off-canvas slide-in drawer toggled by `Toggle sidebar` and dismissed via backdrop overlay or `Escape`.
- **Table-to-card collapse:** At `<= 760px`, desktop `<table className={s.tableDesktop}>` hides and switches cleanly to card layout (`<div className={s.mobileCards}>`).

### 3.2 Committed Visual Baseline Snapshots
10 deterministic baseline screenshots (`maxDiffPixelRatio: 0.025`, CSS animations disabled, dynamic date/small nodes masked) are stored in `e2e/a11y-responsive.spec.ts-snapshots/`:
1. `01-landing-chromium-win32.png` (`1280×800`)
2. `02-login-chromium-win32.png` (`1280×800`)
3. `03-dashboard-light-chromium-win32.png` (`1280×800`)
4. `04-dashboard-dark-chromium-win32.png` (`1280×800`)
5. `05-dashboard-mobile-375-chromium-win32.png` (`375×800`)
6. `06-agreements-desktop-chromium-win32.png` (`1280×800`)
7. `07-agreements-mobile-375-chromium-win32.png` (`375×800`)
8. `08-wizard-chromium-win32.png` (`1280×800`)
9. `09-agreement-detail-chromium-win32.png` (`1280×800`)
10. `10-signing-portal-chromium-win32.png` (`1280×800`)

**Baseline Update Procedure (Windows & Linux CI):**
1. Ensure isolated test DB (`agree2met_test`) has clean seed fixtures (handled automatically by `e2e/global-setup.ts`).
2. Inspect intentional visual diffs carefully before updating snapshots.
3. **Windows baselines (`*-chromium-win32.png`):**
   ```powershell
   npx playwright test e2e/a11y-responsive.spec.ts -g "Visual regression baselines" --project=chromium --update-snapshots
   ```
   Re-run without `--update-snapshots` to verify green matching.
4. **Linux CI baselines (`*-chromium-linux.png`) — Option A (Local pinned Playwright container):**
   With local Docker infra running (`npm run infra:up`), run the pinned Playwright container matching `@playwright/test@1.65.2` (`mcr.microsoft.com/playwright:v1.65.2-noble`) on the host network (Linux) or `--add-host=host.docker.internal:host-gateway` so fonts and Chromium rendering match Ubuntu CI:
   ```bash
   docker run --rm --network host \
     -v "$(pwd)":/work -w /work \
     -e NODE_ENV=test \
     -e DATABASE_URL="postgresql://agree2met:agree2met_dev_pass@localhost:5433/agree2met_test?schema=public" \
     -e REDIS_URL="redis://localhost:6379/1" \
     mcr.microsoft.com/playwright:v1.65.2-noble \
     bash -lc "npx playwright test e2e/a11y-responsive.spec.ts -g 'Visual regression baselines' --project=chromium --update-snapshots"
   ```
   *(On Windows/macOS Docker Desktop, run `npm ci` inside a Linux container/tmp volume or use Option B below so native modules such as `argon2` and `@prisma/client` match Linux `glibc`.)*
5. **Linux CI baselines (`*-chromium-linux.png`) — Option B (Manual CI workflow):**
   Trigger **Actions -> Update Linux E2E Visual Baselines** ([`.github/workflows/update-e2e-snapshots.yml`](../.github/workflows/update-e2e-snapshots.yml)) on your PR branch via `workflow_dispatch`, download the `e2e-linux-snapshots` artifact, copy `*-chromium-linux.png` into `e2e/a11y-responsive.spec.ts-snapshots/`, and commit them alongside `*-chromium-win32.png`.
6. Commit updated `.png` files under `e2e/a11y-responsive.spec.ts-snapshots/`. Raw failure diffs remain ignored under `e2e/artifacts/`.

---

## 4. Cross-Browser Smoke Results (Section 11E.5)

Executed `e2e/cross-browser.spec.ts` covering login, native `<dialog>` open/`Escape`, 6-step Wizard creation, `Send for signature` modal dispatch, Mailpit link retrieval, isolated signer context, typed signature submission, and uncaught `pageerror` monitoring:

| Browser Engine | Playwright Project | Outcome | Duration | Uncaught Errors | Notes |
|---|---|---|---:|---:|---|
| Chromium (`chromium-1255`) | `chromium` | Passed | 11.7s | 0 | Baseline reference |
| Firefox (`firefox-1572`) | `firefox` | Passed | 21.7s | 0 | Native `<dialog>`, tabs, and canvas/typed UI matched cleanly |
| WebKit (`webkit-2388`) | `webkit` | Passed | 13.2s | 0 | Native `<dialog>`, CSS tokens, and pointer/keyboard behavior clean |

---

## 5. Defects Found & Fixed

| Area / File | Defect Found | Fix Applied | Verification |
|---|---|---|---|
| `client/src/styles.css` | Light/dark theme tokens `--muted`, `--primary`, `--success`, `--warning`, `--danger`, and `.danger` button contrast failed WCAG AA in automated checks; no global `:focus-visible` ring or `prefers-reduced-motion` rule | Updated theme OKLCH tokens (including dark `.primary`, `--danger: oklch(0.84 0.14 24)` / `--danger-bg: oklch(0.24 0.05 24)`), added global `:focus-visible` outline and `prefers-reduced-motion: reduce` media rule | 0 `color-contrast` violations across 163 `axe-core` runs |
| `client/src/components/demo/ui.module.css` & `ui.jsx` | `.button` transitioned `background` without `color`, creating a 150ms transient contrast failure on theme toggle; modals lacked scrollable `.dialogBody` and focus restoration to trigger; `Tabs` lacked arrow-key navigation; `.menu` `<details>` remained rendered when closed; touch targets < 44px on mobile | Synchronized `.button` transitions (`background`, `color`, `border-color`); added `prevFocusRef` focus restoration and `ArrowLeft`/`ArrowRight`/`Home`/`End` tab navigation; added `.dialog[open]` + `.dialogBody` overflow scroll; bumped mobile targets to `44px` (`40px` icons) | Keyboard E2E & modal Esc/focus-return pass |
| `client/src/components/demo/Shell.module.css` & `Shell.jsx` | Sidebar overlapped at `768px`, nav items collided with bottom help block, search button failed `button-name`/`label-content-name-mismatch` on narrow widths, and `/app/notifications` title (`Notifications`) pushed `.topbarRight` `3px` past `375px` (`scrollWidth: 378`) | Changed drawer breakpoint to `<= 900px`; kept `srOnly` accessible button text on narrow search trigger; clipped `.topbarLeft`/`.breadcrumb strong` with ellipsis; tightened mobile gaps | `LAYOUT` findings reduced to `0` across all 14 auth routes × 5 widths |
| `client/src/pages/pages.module.css` | `.notification` row action buttons and `.donutWrap` caused 3px horizontal overflow at `375px` and `320px` (400% zoom) | Added mobile wrap on `.notification` rows and compact `.donutWrap` / `.landing` reflow rules at `<= 760px` and `<= 430px` | 400% zoom (`320px`) reflow check passed across all sampled routes |
| `client/src/pages/AgreementTable.jsx` & `Charts.jsx` | Agreement table lacked mobile card layout (`<= 760px`), checkboxes were < 24px, and SVG charts lacked tabular data alternatives | Added `.mobileCards` responsive view, `24x24` checkboxes, and collapsible `<details><table>` chart data tables (plus clean `<title>` text children) | `a11y-responsive.spec.ts` card collapse & axe checks pass |
| `client/src/pages/Signing.jsx` | `window.history.replaceState` during initial `useState` caused React `setState` in render warning (`CatchNotFound`); drawn pad lacked prominent typed signature prompt | Moved URL hash cleanup into `useEffect`; added prominent `Switch to typed signature` prompt and `role="tabpanel"` wiring | Signing Portal light/dark axe & keyboard E2E pass |
| `client/src/pages/Agreements.jsx` | `Drafts`, `Needs action`, and `Completed` tabs + category filter were ignored by `loadRealAgreements` API fetch (`status`/`categoryId` omitted) | Mapped tab state (`DRAFT`, `COMPLETED`, `PENDING_REVIEW,AWAITING_SIGNATURES,PARTIALLY_SIGNED`) and `categoryId` cleanly into `agreementsService.getAgreements` query & dependencies | Real Draft filtering & `Files` tab E2E test passes |
| `client/src/pages/Auth.jsx`, `Wizard.jsx`, `Dashboard.jsx`, `Supporting.jsx`, `Detail.jsx`, `AI.jsx`, `Workspace.jsx` | Missing `aria-describedby`/`aria-invalid` + first-invalid focus, missing `aria-label` on icon/progress controls, hardcoded `#fffbeb` contrast warning card, missing `aria-live="polite"` on toasts/PDF status | Fixed semantic ARIA attributes, focus management, theme-aware warning surface tokens, and live status regions | 163 `axe-core` scans clean |

---

## 6. Remaining Known Limitations

1. **Manual Screen-Reader Listening Sessions (`Cannot verify`):** Automated `axe-core` and Playwright keyboard/ARIA attribute checks passed completely, but manual screen-reader navigation passes (NVDA on Windows, JAWS, VoiceOver on macOS/iOS) remain unverified until QA human AT review.
2. **Drawn Canvas Signature Alternative:** Freehand HTML5 `<canvas>` drawing requires pointer input (`mouse`/`touch`). To comply with WCAG 2.2 SC 2.1.1 (Keyboard) and SC 2.5.7 (Dragging Movements), the Signing Portal prominently provides the single-action `Switch to typed signature` alternative and PNG/JPEG image upload, both fully keyboard operable.
3. **Vite Dev SSR Hydration Notice on `/reset-password?token=...`:** During Vite dev server SSR logging, querying `window.location.search` in client route render produced a console hydration notice when `/reset-password?token=...` rendered directly; client-side recovery succeeded cleanly with zero runtime `pageerror`s. Production Nginx serves static SPA assets without SSR.
