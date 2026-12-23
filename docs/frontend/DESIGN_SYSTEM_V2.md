# Agree2Met — Design System v2 Specification (`Precision Legal Workspace`)

> **Status:** Active foundation (UI Phase 1 implemented in [`client/src/styles.css`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/styles.css)).
> **Scope:** Authoritative reference for tokens, typography, themes, layout spacing, layering, motion, accessibility, and styling rules across UI Phases 2–10.

---

## 1. Brand Identity — Precision Legal Workspace

Agree2Met combines the **calm precision of enterprise developer tools** (Linear, Vercel), the **financial-grade clarity of modern billing platforms** (Stripe), and the **document-centric trustworthiness of agreement workflows** (PandaDoc) — without copying any single product.

### Core Principles
1. **Enterprise minimalism:** Crisp `1px` borders, subtle elevation, generous breathing room, zero visual clutter.
2. **Signature violet-indigo accent (`~279°` OKLCH):** Reserved strictly for primary actions, active navigation, focus rings, and interactive links — never overwhelming neutral surfaces.
3. **Cool slate neutrals:** Slight violet tint (`273°–278°`) unifies backgrounds, borders, and typography with the brand hue.
4. **Integrity by design:** Monospace reference IDs, SHA-256 digests, status badges with icons, and serif legal reading paper reinforce cryptographic trust.
5. **No decorative gradients or excessive glassmorphism:** Clarity and WCAG AA readability take precedence over ornament.

---

## 2. Single Source of Truth — Token Architecture

All semantic tokens live in [`client/src/styles.css`](file:///c:/Users/AnkitAccess/Agree2Met/client/src/styles.css) under `:root`, `[data-theme=dark]`, and `@media (prefers-color-scheme: dark)`.

Tailwind CSS v4 maps directly to these variables via `@theme inline` — **zero duplicate token systems**. Legacy CSS Modules (`*.module.css`) consume the exact same `var(--...)` custom properties.

### 2.1 Color Palette (OKLCH)

| Role | Token | Light Value | Dark Value | Usage |
|---|---|---|---|---|
| Canvas | `--background` | `oklch(0.975 0.006 275)` | `oklch(0.16 0.022 274)` | App/page backdrop |
| Primary text | `--foreground` | `oklch(0.19 0.035 273)` | `oklch(0.95 0.015 278)` | Headings, body text |
| Card surface | `--surface` (`--card`) | `oklch(1 0 0)` | `oklch(0.2 0.035 277)` | Cards, sidebar, inputs |
| Elevated surface | `--surface-elevated` (`--popover`) | `oklch(1 0 0)` | `oklch(0.23 0.038 277)` | Modals, dropdowns, popovers |
| Subtle surface | `--subtle` (`--secondary`) | `oklch(0.965 0.009 278)` | `oklch(0.24 0.036 275)` | Table headers, hover states |
| Muted text | `--muted` (`--muted-foreground`) | `oklch(0.43 0.028 273)` | `oklch(0.74 0.025 275)` | Metadata, captions, icons |
| Border | `--border` / `--input` | `oklch(0.918 0.014 275)` | `oklch(0.3 0.045 275)` | Dividers, cards, inputs |
| Strong border | `--border-strong` | `oklch(0.84 0.02 275)` | `oklch(0.4 0.05 275)` | Active/hover borders |
| Brand accent (text/ring) | `--primary` / `--ring` | `oklch(0.49 0.22 279)` | `oklch(0.79 0.13 280)` | Links, active tab, focus ring |
| On-primary text | `--primary-foreground` | `oklch(1 0 0)` | `oklch(0.16 0.025 274)` | Text inside `bg-primary` (e.g. tooltip) |
| Brand solid CTA | `--primary-solid` | `oklch(0.49 0.21 279)` | `oklch(0.49 0.21 279)` | Filled primary buttons (`#fff` fg) |
| Brand tint | `--accent` | `oklch(0.953 0.024 280)` | `oklch(0.28 0.067 280)` | Active nav bg, subtle callouts |
| Success | `--success` / `--success-bg` | `0.42 0.14 162` / `0.964 0.027 160` | `0.80 0.13 162` / `0.26 0.04 162` | Completed, verified, clean |
| Warning | `--warning` / `--warning-bg` | `0.44 0.15 72` / `0.974 0.033 84` | `0.83 0.14 80` / `0.28 0.035 75` | Awaiting signatures, pending |
| Danger | `--danger` / `--danger-bg` | `0.48 0.19 26` / `0.974 0.018 25` | `0.84 0.14 24` / `0.24 0.05 24` | Errors, rejected, expired |
| Info | `--info` / `--info-bg` | `0.44 0.16 250` / `0.965 0.022 250` | `0.80 0.12 250` / `0.28 0.055 250` | Sent, informational |
| Diff Added | `--diff-added-fg` / `--diff-added-bg` | `0.32 0.12 155` / `0.95 0.055 155` | `0.85 0.14 155` / `0.26 0.05 155` | Version diff insertions |
| Diff Removed | `--diff-removed-fg` / `--diff-removed-bg` | `0.38 0.17 25` / `0.95 0.045 25` | `0.86 0.13 24` / `0.26 0.06 24` | Version diff deletions |
| Toast | `--toast-bg` / `--toast-fg` / `--toast-border` | `0.20 0.03 274` / `0.98 0.005 275` | `0.25 0.038 276` / `0.96 0.01 275` | Accessible toast + dismiss button |

### 2.2 Agreement Lifecycle Status Mapping

All status badges must reference semantic `--status-*` tokens:
- `Draft`, `Cancelled` → neutral (`--muted` on `--subtle`)
- `Pending Review`, `Partially Signed` → brand (`--primary` on `--accent`)
- `Sent` → info (`--info` on `--info-bg`)
- `Awaiting Signatures` → warning (`--warning` on `--warning-bg`)
- `Completed` → success (`--success` on `--success-bg`)
- `Rejected`, `Expired` → danger (`--danger` on `--danger-bg`)

---

## 3. Typography System

All fonts are **self-hosted** via existing `@fontsource` packages (zero external CDN requests, strict CSP compatible):

| Role | Token | Family & Loaded Weights | Usage |
|---|---|---|---|
| Interface UI | `--font-ui` (`font-sans`) | `'Inter Variable'` (100–900 variable) | Navigation, forms, buttons, tables, KPIs |
| Legal Document | `--font-document` (`font-serif`) | `'Source Serif 4'` (400, 400 italic, 600, 700) | Agreement reading canvas, live wizard preview, typed signatures |
| Technical / Crypto | `--font-mono` (`font-mono`) | `'JetBrains Mono'` (400, 500) | Reference IDs (`ACM-2026-062`), SHA-256 digests, audit sequence numbers |

### Scale
| Token | Size | Typical Usage |
|---|---|---|
| `--text-xs` | `12px` (`0.75rem`) | Badges, labels, table metadata (floor — avoid `< 11px` for readability) |
| `--text-sm` | `13px` (`0.8125rem`) | Secondary body, table cells, sidebar nav |
| `--text-base` | `14px` (`0.875rem`) | Default UI body, inputs |
| `--text-md` | `15px` (`0.9375rem`) | Emphasized body, card lead |
| `--text-lg` | `17px` (`1.0625rem`) | Card/panel titles |
| `--text-xl` | `20px` (`1.25rem`) | Modal/section headings |
| `--text-2xl` | `24px` (`1.5rem`) | Page headings |
| `--text-3xl` | `30px` (`1.875rem`) | KPI metric numbers (use `.tabular-nums`) |
| `--text-4xl`–`--text-5xl` | `38px`–`48px` | Public landing hero only |

**Rule:** Always apply `.tabular-nums` (`font-variant-numeric: tabular-nums`) to KPI figures, currency amounts, percentages, counts, and timestamps.

---

## 4. Spacing, Radii, Elevation & Layering

- **Spacing (4px grid):** `--space-1` (4px), `--space-2` (8px), `--space-3` (12px), `--space-4` (16px), `--space-5` (20px), `--space-6` (24px), `--space-8` (32px), `--space-10` (40px), `--space-12` (48px), `--space-16` (64px).
- **Radii:** `--radius-sm` (4px: tags/kbd), `--radius-md` (6px: buttons/inputs), `--radius` (8px: cards/panels), `--radius-lg` (10px: modals), `--radius-xl` (14px: showcase frames), `--radius-full` (avatars/pills).
- **Shadows:** Prefer `1px solid var(--border)` with `--shadow-xs` / `--shadow`; reserve `--shadow-md` / `--shadow-lg` for floating overlays, popovers, and dialogs.
- **Z-Index:** `--z-base: 0`, `--z-sticky: 10`, `--z-header: 20`, `--z-sidebar: 30`, `--z-dropdown: 40`, `--z-modal: 50`, `--z-toast: 100`, `--z-tooltip: 110`.

---

## 5. Tailwind CSS v4 Cascade & Compatibility Rules

1. `@import 'tailwindcss';` and `@import 'tw-animate-css';` run at the top of `styles.css` (after `@fontsource*` imports).
2. Global resets live inside `@layer base { ... }` **after** `@import 'tailwindcss';` so they cleanly override Preflight where needed (including `svg { display: inline-block; flex-shrink: 0; vertical-align: middle; }` so Lucide icons inside text runs never break onto new lines).
3. Unlayered CSS Modules (`Shell.module.css`, `ui.module.css`, `pages.module.css`) remain authoritative for legacy components during incremental migration — zero accidental regressions.
4. **Dark mode:** Because Tailwind `@theme inline` points to CSS custom properties that automatically flip under `[data-theme=dark]` and `@media (prefers-color-scheme: dark)`, prefer semantic classes (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`) over raw `dark:` color overrides.

---

## 6. Motion & Accessibility Requirements

- **Motion:** `--duration-fast: 120ms` (hovers/clicks), `--duration-normal: 180ms` (tabs/toggles), `--duration-slow: 280ms` (drawers/modals), `--ease-standard: cubic-bezier(0.2, 0, 0, 1)`. All animations must respect `@media (prefers-reduced-motion: reduce)`.
- **No color/background transition on buttons** (prevents mid-transition WCAG contrast drops on theme switches — enforced by `theme-contrast.test.ts`).
- **WCAG 2.1 AA contrast (≥ 4.5:1):** Automatically asserted by `client/src/test/theme-contrast.test.ts` for all semantic foreground/background pairs, primary buttons/tooltips, diff highlights, and toast surfaces in both light and dark themes.
- **Focus visible:** Every interactive element uses `outline: 2px solid var(--ring); outline-offset: 2px;`.
- **Touch targets:** Minimum `40–44px` on mobile (`<= 760px`).

---

## 7. Responsive Conventions

Target breakpoints: `375px` (mobile), `640px` (`sm`), `768px` (`md`), `1024px` (`lg`), `1280px` (`xl`), `1440px+` (`2xl`).
- `pages.module.css` helper `.split` collapses from 2 columns to 1 column at `max-width: 760px`.
- `.rowActions` and `.centerActions` wrap gracefully with consistent token spacing.

---

## 8. Rules for UI Phases 2–10

1. Never introduce raw hardcoded hex colors in components — always use semantic CSS tokens.
2. Replace `ui.jsx` / `pages.module.css` incrementally with `@/components/shared` primitives (see [COMPONENT_LIBRARY.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/COMPONENT_LIBRARY.md)).
3. Use `var(--font-document)` on all agreement paper previews and reading views, and `var(--font-mono)` on reference IDs and hashes.
4. Keep PDF rendering templates and print stylesheets intact (`@media print` rules remain verified).
5. Run `theme-contrast.test.ts` whenever any token changes.
6. Use `theme.ts` (`resolveTheme` / `getNextToggledTheme`) for any theme control so `system` preference never stalls on first toggle.
7. Never add inline `<script>` tags to `__root.tsx` (preserves strict SSR CSP enforced by `server-prod-csp.test.ts`).

## 9. UI Phase 2 Shell Adoption Status

- Unified `AppShell` (`client/src/components/layout/AppShell.tsx`) replaces legacy fixed-position `Shell.jsx` via sticky `h-dvh` sidebar with independent `<nav>` scroll and pinned account footer.
- `ConfirmDialog` (`AlertDialog`), `NotificationMenu` (`Popover`), `CommandPalette` (`cmdk`), `AccountMenu` (`DropdownMenu`), and mobile navigation (`Sheet`) are active.
- Remaining legacy pages migrate onto `PageHeader`, `DataTable`, `FilterBar`, `SearchInput`, `StatusBadge`, and `PaginationBar` across UI Phases 3–8.
