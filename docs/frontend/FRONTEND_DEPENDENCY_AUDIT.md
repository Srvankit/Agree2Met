# Agree2Met — Frontend Dependency & Dead-Code Audit (UI Phase 9)

## 1. Dead Code Removed

- **`client/src/pages/Supporting.jsx` (`1,325` → `343` lines, `-74.1%`):** Removed unreachable `templates`, `deadlines`, `notifications`, `team`, and `analytics` branches and unused imports (`Charts`, `organizationsService`, `analyticsService`, `dashboardService`, `notificationsService`, `remindersService`). Preserved direct delegation and the `documents` compatibility view required by `phase10-documents-integrity.test.tsx`.
- **ESLint config (`client/eslint.config.js`):** Added `"coverage"` to `ignores` (eliminating 3 spurious warnings on Vitest Istanbul JS files).

## 2. shadcn/ui Primitive Usage Inventory

- **46 files** exist under `client/src/components/ui/`.
- **7 primitives** are directly imported by pages/feature components: `button`, `dialog`, `input`, `label`, `skeleton`, `textarea`, `tooltip` (plus `alert-dialog`, `dropdown-menu`, `popover`, `sheet`, `tabs`, `sonner`, `checkbox`, `radio-group`, `select`, `switch`, `card`, `badge`, `command` imported via `@/components/shared` or `AppShell`).
- **Remaining 6 ESLint warnings** (all `react-refresh/only-export-components` in `badge.tsx`, `button.tsx`, `form.tsx`, `navigation-menu.tsx`, `sidebar.tsx`, `toggle.tsx`): intentionally left unedited as generated shadcn/ui source rather than adding blanket suppressions.
- **Zero dependency upgrades or removals** were forced in Phase 9 to preserve lockfile stability and avoid breaking indirect `@radix-ui/*` re-exports in `components/ui/`. Candidates for optional pruning in a future cleanup PR: unused `components/ui/` wrappers and their backing `@radix-ui/*` packages after confirming zero Storybook/future usage.
