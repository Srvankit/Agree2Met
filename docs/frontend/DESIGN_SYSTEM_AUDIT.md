# Agree2Met — Design System Audit (UI Phase 0)

---

## 1. Current State Summary

Agree2Met currently has **two competing, disconnected design systems**:

1. **Active legacy system (`client/src/styles.css` + `components/demo/ui.jsx` + `ui.module.css` + `Shell.module.css` + `pages.module.css`):**
   - Powers 100% of visible pages.
   - All core stylesheets and `ui.jsx` are **minified into 1–18 lines**, making diffs, audits, and contributions fragile.
   - Contains **4 missing CSS classes** (`label`, `split`, `rowActions`, `centerActions`), **249 inline styles**, and **36 hardcoded hex colors**.
2. **Dormant shadcn/ui + Tailwind v4 system (`client/src/components/ui/` — 46 TSX files):**
   - Tailwind CSS v4 (`@tailwindcss/vite`) is enabled in `vite.config.ts`, **yet `styles.css` omits `@import "tailwindcss";`!**
   - Consequently, **only `tooltip.tsx`** is imported by app code (`Dashboard.jsx:19`, `Supporting.jsx:21`), and its Tailwind utility classes render unstyled!
   - The other **45 files** are completely unused by application pages.

---

## 2. Token, Typography & Theme Audit

### 2.1 Colors & Semantic Tokens (`client/src/styles.css`)

- **Strength:** Well-chosen OKLCH color space with light (`:root`), explicit dark (`[data-theme=dark]`), and system-dark (`@media(prefers-color-scheme:dark)`) blocks. Existing `client/src/test/theme-contrast.test.ts` enforces **WCAG AA ≥ 4.5:1** across semantic foreground/background pairs!
- **Gaps:**
  - No elevation/surface hierarchy tokens beyond `--background`, `--surface`, `--subtle` (cards on white feel flat).
  - No semantic diff tokens (`--diff-added-bg`, `--diff-added-fg`, `--diff-removed-bg`, `--diff-removed-fg`) — `Detail.jsx` hardcodes light-only `#dcfce7` / `#fee2e2`, failing dark mode!
  - No `--toast-bg` / `--toast-fg` / `--chart-1..5` tokens.
  - Toast close button inherits dark text on dark toast bg (low contrast observed in `03-dashboard-light` & `04-dashboard-dark`).
  - `theme-contrast.test.ts` only parses `styles.css` + minified `ui.module.css` regexes — refactoring to unminified CSS or Tailwind `@theme` must preserve and expand that test!

### 2.2 Typography

- **Critical bug:** `styles.css:1–3` imports `@fontsource-variable/inter`, `@fontsource/jetbrains-mono`, and `@fontsource/source-serif-4`, **but defines:**
  - `--font-ui: 'Inter', Arial, sans-serif;` (misses `'Inter Variable'`)
  - `--font-document: Georgia, serif;` (misses `'Source Serif 4'`)
  - `--font-mono: 'SFMono-Regular', Consolas, monospace;` (misses `'JetBrains Mono'`)
- **Result:** All three self-hosted fonts inflate the bundle while the browser falls back to Arial, Georgia, and Consolas!
- **Missing scale tokens:** Ad-hoc font sizes (`8px`, `9px`, `10px`, `11px`, `12px`, `13px`, `14px`, `16px`, `23px`, `25px`, `29px`, `36px`, `48px`) — sub-`11px` labels (`8px`–`10px`) hurt legibility and accessibility across tables, dates, and eyebrows!

### 2.3 Spacing, Radii, Shadows & Breakpoints

- **Radii:** `--radius: 8px` exists, yet components mix `3px`, `4px`, `5px`, `6px`, `7px`, `8px`, `10px`, `999px`.
- **Breakpoints:** Inconsistent across files (`1550px`, `1100px`, `900px` in `Shell.module.css`, `760px` and `430px` in `pages.module.css`, `480px` in `Shell.module.css`) instead of standard tokens (`sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`, `2xl: 1536px`).
- **Motion:** Good `@media (prefers-reduced-motion: reduce)` reset exists in `styles.css:10` and `ui.module.css`. No standardized transition durations/easings or subtle entrance states.

---

## 3. Core Component Quality Audit

| Component | Current Implementation | Key Deficiencies | Target Strategy |
|---|---|---|---|
| **Button / IconButton** | `demo/ui.jsx` | Missing loading spinner prop, `size` scale (`sm`/`md`/`lg`), and clear `destructive` vs `outline` vs `secondary` hierarchy. | **Replace** with shadcn `button.tsx` (extended with `loading` state + AA dark-mode tokens). |
| **Input / Select / Textarea** | `demo/ui.jsx` | Password eye toggle floats outside border (`02-login`); native `<select>` styled inconsistently; no unified inline error/helper text or `aria-describedby` wiring. | **Replace** with shadcn `input.tsx`, `textarea.tsx`, `select.tsx`, `label.tsx` + `PasswordInput`. |
| **Card / Panel** | `pages.module.css` (`.panel`) | Easy to forget `.panelBody` (caused 0 padding on Storage Usage box in `flow-e-documents-library`). | **Replace** with shadcn `card.tsx` (`CardHeader`/`CardContent`/`CardFooter`). |
| **Table / Data Grid** | `AgreementTable.jsx` + `pages.module.css` | No sticky header, empty `Parties` column, no inline skeleton rows, manual mobile card duplication, native `confirm()`. | **Refactor** onto shadcn `table.tsx` with unified responsive card/table adapter. |
| **Dialog / Modal / Drawer** | Native `<dialog>` in `demo/ui.jsx` | Backdrop clips short on tall pages (`flow-c-notifications`); fixed `margin: 0 0 0 auto` drawer lacks smooth focus/scroll lock on iOS Safari. | **Replace** with Radix `dialog.tsx`, `sheet.tsx` (drawer), `alert-dialog.tsx` (delete/revoke confirms). |
| **Command Palette (`⌘K`)** | Custom search inside `Shell.jsx` modal | Searches mock store only; no keyboard arrow navigation, groups, or recent items. | **Replace** with shadcn `command.tsx` (`cmdk`) backed by debounced `/agreements?q=`. |
| **Dropdown Menu** | `<details>/<summary>` in `demo/ui.jsx` | No click-outside close, no Escape handling, no keyboard arrow nav, clips near viewport edge! | **Replace** with Radix `dropdown-menu.tsx`. |
| **Tabs** | `demo/ui.jsx` | Wraps awkwardly on mobile (`07-agreements-mobile-375`); no roving tabindex keyboard nav. | **Replace** with Radix `tabs.tsx` (scrollable on mobile, sharp active indicator). |
| **Toast** | Custom fixed div in `demo/ui.jsx` | Covers mobile cards & headings (`05-dashboard-mobile-375`, `flow-e-version-diff-restore`); invisible `×` button contrast; supports only 1 toast at a time. | **Replace** with `sonner.tsx` (accessible, stacked, bottom-right desktop / top-center mobile, AA contrast). |
| **Badge** | `demo/ui.jsx` (`{ status }`) | Breaks when passed `{ tone, children }` (`Landing.jsx:222`); misleading `Completed` badge on `CLEAN` attachments. | **Consolidate** into shadcn `badge.tsx` with typed domain mapping helper (`getStatusBadgeProps`). |
| **Charts** | Custom hand-rolled SVGs (`Charts.jsx`) | Hardcoded `"Nov ${i*4+1}"` labels, ignores `days` prop, zero hover tooltips, no responsive resizing, disconnected from real APIs. | **Replace** with `recharts` via shadcn `chart.tsx` (with accessible `<details>` data-table fallback preserved!). |
| **Icons** | `lucide-react` | Consistent library! Only minor sizing inconsistencies (`13px–21px`). | **Retain** (`lucide-react`), standardize `size={16}` default. |
| **Skeleton / Empty** | Single `140px` pulsing box (`ui.module.css`) | One giant box doesn't match KPI/table/card layouts (causes jarring CLS on load). | **Replace** with layout-matched `skeleton.tsx` variants + branded `EmptyState` component. |
| **Tooltip** | `components/ui/tooltip.tsx` | **Broken today** because Tailwind CSS v4 isn't imported; wrapped in 5 `<TooltipProvider>` inside `.map()`. | **Retain** after importing Tailwind v4; single root `<TooltipProvider>`. |
| **Avatar** | `demo/ui.jsx` | Initials only, no image `src` support (even though avatar upload exists on `/account`!). | **Replace** with shadcn `avatar.tsx` with image + fallback initials. |
| **Logo** | `demo/Logo.jsx` | Simple stacked `FileText` icon + CSS pseudo-square. | **Refine** into clean, crisp custom SVG brand mark with wordmark lockup. |

---

## 4. `components/demo/*` & `components/ui/*` Disposition Matrix

### 4.1 Legacy `client/src/components/demo/` (8 JS/JSX/TSX + 2 CSS Modules)

| File | Disposition | Notes |
|---|---|---|
| `RequireAuth.tsx` | **Retain & Refine** | Solid auth guard; style `SessionRequiredState` with new design system. |
| `AttachmentPreviewModal.jsx` | **Refactor → `components/documents/`** | Fix `sanitizedFilename` / `scanStatus` contract; swap `Modal` → `Dialog`. |
| `AgreementTable.jsx` | **Refactor → `components/agreements/`** | Fix RBAC, parties avatars, `AlertDialog` delete confirm, URL-synced view mode. |
| `Document.jsx` | **Refactor → `components/agreements/DocumentPaper.tsx`** | Activate `Source Serif 4` + clean legal paper styling + print stylesheet. |
| `Logo.jsx` | **Replace → `components/brand/Logo.tsx`** | Upgrade to crisp Agree2Met SVG mark. |
| `Charts.jsx` | **Replace → `components/charts/`** | Recharts + `chart.tsx` bound to real API data + accessible data tables. |
| `Shell.jsx` + `Shell.module.css` | **Replace → `components/layout/AppShell.tsx`** | Fix sticky footer clipping, mock badge/palette, theme toggle, responsive sidebar drawer. |
| `ui.jsx` + `ui.module.css` | **Retire gradually → `components/ui/*`** | Remove once all pages migrate off legacy primitives. |

### 4.2 `client/src/components/ui/` (46 shadcn/ui Files)

| Disposition | Components |
|---|---|
| **Keep & Adopt (23)** | `alert.tsx`, `alert-dialog.tsx`, `avatar.tsx`, `badge.tsx`, `breadcrumb.tsx`, `button.tsx`, `card.tsx`, `chart.tsx`, `checkbox.tsx`, `command.tsx`, `dialog.tsx`, `dropdown-menu.tsx`, `input.tsx`, `label.tsx`, `popover.tsx`, `progress.tsx`, `scroll-area.tsx`, `select.tsx`, `separator.tsx`, `sheet.tsx`, `skeleton.tsx`, `sonner.tsx`, `switch.tsx`, `table.tsx`, `tabs.tsx`, `textarea.tsx`, `tooltip.tsx` *(27 active primitives)* |
| **Evaluate / Defer (6)** | `accordion.tsx` (FAQ), `calendar.tsx` (Deadlines/dates), `form.tsx` (if adopting RHF+Zod in Wizard/Auth), `pagination.tsx` (Agreements/Docs), `sidebar.tsx` (optional vs custom clean `AppShell`), `input-otp.tsx` (optional signing access code) |
| **Candidate to Prune (13)** | `aspect-ratio.tsx`, `carousel.tsx`, `collapsible.tsx`, `context-menu.tsx`, `drawer.tsx` (redundant with `sheet.tsx`), `hover-card.tsx`, `menubar.tsx`, `navigation-menu.tsx`, `radio-group.tsx`, `resizable.tsx`, `slider.tsx`, `toggle.tsx`, `toggle-group.tsx` — confirm unused before removing deps in a dedicated cleanup phase. |

*(Important: Do NOT remove any packages in UI Phase 0; wait until UI Phase 1/10 owner approval.)*
