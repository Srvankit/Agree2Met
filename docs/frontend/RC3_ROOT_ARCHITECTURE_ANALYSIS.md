# Agree2Met RC-3 Wave 3 — Root Dependency Architecture Analysis

**Branch:** `perf/rc3-wave3` (branched from `perf/rc3-wave2` `7c60eb6`)

---

## 1. Before Wave 3 (Problems Confirmed via Source Audit)

1. **[__root.tsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/routes/__root.tsx):** Statically imported `Shell` (`AppShell`, `54.7 kB` + `CommandPalette` + `NotificationMenu` + `Sidebar` + `Sheet` + `useShellData` + `agreementsService` + `dashboardService` + `tooltip`) **and** `Button` from `components/demo/ui` (`ui.jsx` + `ui.module.css` `5.3 kB`), even though `workspace === false` on every public route (`/`, `/login`, `/register`, `/sign`, `/terms`, `/privacy`, `/forgot-password`, `/reset-password`, `/verify-email`, `/accept-invitation`, `/status`).
2. **[Workspace.jsx](file:///c:/Users/AnkitAccess/Agree2Met/client/src/context/Workspace.jsx):** Statically imported `aiService`, `notificationsService` (solely for `.clearCache()` on logout/switchOrg/sessionExpired), and `domain/lifecycle` (`transition`, used only inside demo-mode `editAgreement`).

---

## 2. Wave 3 Architecture Changes

- **Minimal `__root.tsx`:**
  - Replaced static `Shell` import with `React.lazy(() => import('../components/demo/Shell').then((m) => ({ default: m.Shell })))` wrapped in `<Suspense>` rendered **strictly when `workspace === true`** (`/app`, `/app/*`, `/account`).
  - Replaced `demo/ui` `Button` in `ErrorComponent` with a styled native `<button>` (removes `ui.jsx` + `ui.module.css` from `__root.tsx`).
- **Decoupled `WorkspaceProvider`:**
  - Removed static `aiService`, `notificationsService`, and `domain/lifecycle` imports.
  - Emits `window.dispatchEvent(new Event('agree2met:clear-workspace-caches'))` on logout, `switchOrg`, and session expiration; `aiService.ts` and `notificationsService.ts` register browser-guarded listeners to clear their org caches.
  - Dynamically imports `domain/lifecycle` inside demo-only `editAgreement()`.
- **Single Provider Invariants Preserved:**
  - One `QueryClientProvider` and one `WorkspaceProvider` remain mounted — zero duplicate auth state, zero competing caches, zero remount flicker on login/logout.
  - Public routes (`/`, `/landing`, `/login`, `/register`, `/auth`, `/forgot-password`, `/reset-password`, `/verify-email`, `/accept-invitation`, `/status`, `/privacy`, `/terms`, `/sign`, `/sign/$token`) never mount `AppShell` or run workspace polling.

---

## 3. Measured Dependency Reduction (Actual vs Earlier `~300 kB` Estimate)

| Route | Decoded JS (Wave 2 → Wave 3) | Delta | Wire JS (Wave 2 → Wave 3) | Total Requests (W2 → W3) |
| --- | --- | --- | --- | --- |
| `/` | `746.9 → 620.2 kB` | **`-126.7 kB` (-17.0%)** | `233.6 → 200.1 kB` (-14.3%) | `39 → 37` |
| `/login` | `703.9 → 477.0 kB` | **`-226.9 kB` (-32.2%)** | `225.7 → 155.8 kB` (-31.0%) | `40 → 30` |
| `/sign` | `731.3 → 554.2 kB` | **`-177.1 kB` (-24.2%)** | `233.9 → 182.4 kB` (-22.0%) | `42 → 36` |
| Eager `index-*.js` | `404.3 kB` raw / `114.1 kB` br | **`-114.7 kB` raw (-28.4%)** | **`289.6 kB` raw / `86.2 kB` br** | `Shell-*.js` (`83.8 kB` raw / `23.2 kB` br) split to auth-only |

> **Honest note:** Earlier Wave 2 notes estimated `~300 kB` decoded JS reduction; **actual measured reduction** is **`126.7–226.9 kB`** because `WorkspaceProvider`, `React`, `TanStack Router/Query`, and `authService` remain intentionally shared for session detection.
