# Agree2Met Frontend 2.0 — Final Visual Regression Report (UI Phase 10)

## 1. Existing Visual Baseline Inventory (`e2e/a11y-responsive.spec.ts-snapshots/`)

Ten baseline pairs exist (`-chromium-linux.png` + `-chromium-win32.png`):
- `01-landing`
- `02-login`
- `03-dashboard-light`
- `04-dashboard-dark`
- `05-dashboard-mobile-375`
- `06-agreements-desktop`
- `07-agreements-mobile-375`
- `08-wizard`
- `09-agreement-detail`
- `10-signing-portal`

## 2. Classification & Decision

- **Classification:** **Intended Complete Redesign (UI Phases 1–9)** — every single route intentionally migrated from legacy CSS-module UI to the **Precision Legal Workspace** OKLCH design system (Tailwind CSS v4, `Inter Variable` / `Source Serif 4` / `JetBrains Mono`, unified `AppShell`, Recharts, dedicated routes).
- **Regeneration status:** **NOT blindly regenerated during Phase 10.** Existing `e2e/a11y-responsive.spec.ts-snapshots/` files remain intact because:
  1. The live backend is running in `invite-only` dev mode on `:5000` (and `playwright.config.ts` sets `reuseExistingServer: false` expecting its own `agree2met_test` backend).
  2. Linux CI snapshots (`-chromium-linux.png`) must be regenerated on the Linux runner inside CI so font rasterization matches deterministically.
- **Recommended next step:** After owner visual sign-off on `docs/frontend/screenshots/phase10/` and once the dedicated Frontend PR runs in CI against `agree2met_test`, regenerate the approved Playwright baselines once (Windows local + Linux CI).

## 3. Phase 10 Screenshot Inventory (`docs/frontend/screenshots/phase10/`, 40 Captures)

### Live Unauthenticated (`:5173 → Express :5000`, Zero Mocks — 10 Captures)
1. `01-landing-desktop-live.png` — Light, `1440×900`, full page
2. `02-landing-dark-live.png` — Dark, `1440×900`, full page
3. `03-landing-mobile-375-live.png` — Light, `375×812`, full page
4. `04-login-live.png` — Light, zero mock creds / zero `Try demo`
5. `05-login-dark-live.png` — Dark
6. `06-register-invite-only-live.png` — Visually verified: displays `"Have an invitation? Sign up"` & live beta invite-only notice *(script regex `/invite/i` missed `"invitation"`)*
7. `07-forgot-password-live.png`
8. `08-status-live.png` — Live `/api/v1/health` showing all 4 dependencies Connected
9. `09-signing-invalid-live.png` — Real `404 INVALID_LINK` (`"Link unavailable"`), `noindex, nofollow`, zero raw token
10. `10-not-found-404-live.png` — Styled root `NotFoundComponent`

### Intercepted Real-Mode Authenticated (`:5174` — 30 Captures)
11. `11-dashboard-light.png` *(note: interceptor returned object map for `statusDistribution` instead of array, so `StatusDistributionChart` intentionally displayed its Phase 10 defensive `ErrorState`)*
12. `12-dashboard-dark.png` *(same defensive `ErrorState` check verified in dark theme)*
13. `13-dashboard-mobile-375.png`
14. `14-dashboard-malformed-error.png` — Visually verified Phase 10 fix: `"Unable to load status breakdown"` / `"Received an unexpected lifecycle distribution response format."` + `Try again`
15. `15-analytics-light.png`
16. `16-agreements-light.png`
17. `17-agreements-dark.png`
18. `18-agreements-mobile-375.png`
19. `19-archive-light.png`
20. `20-documents-light.png`
21. `21-wizard-step1-light.png`
22. `22-wizard-dark.png`
23. `23-detail-light.png`
24. `24-detail-dark.png`
25. `25-detail-error-403.png` — Visually verified `"Access restricted"` / `"Access denied"` + `Retry` / `Back to agreements`
26. `26-detail-error-404.png`
27. `27-detail-error-500.png`
28. `28-signing-portal-light.png` — Visually verified focused portal layout, zero AppShell leakage, zero raw token *(captured right before `SigningPortalLayout.tsx` SSR hydration mismatch fix)*
29. `29-signing-portal-dark.png`
30. `30-signing-portal-mobile-375.png`
31. `31-templates-light.png`
32. `32-ai-workspace-light.png`
33. `33-deadlines-light.png`
34. `34-notifications-light.png`
35. `35-team-light.png`
36. `36-settings-light.png`
37. `37-account-light.png`
38. `38-shell-short-1280x720.png`
39. `39-shell-mobile-320.png` — Visually verified zero horizontal overflow at `320px`
40. `40-empty-workspace.png`

## 4. Phase 10 Defects Found & Fixed During Visual Verification

- **`StatusDistributionChart.tsx`:** Upgraded malformed non-array response handling from silent empty (`[]`) to explicit `ErrorState` (`"Received an unexpected lifecycle distribution response format."`).
- **`SigningPortalLayout.tsx`:** Fixed genuine SSR hydration mismatch on the theme toggle button (`aria-label` + `<Moon>`/`<Sun>` icon when `localStorage` holds `'dark'`), initializing deterministically to `'light'` before syncing stored preference in `useEffect`.
- **Rate-limit observation (live dev backend):** Rapid sequential reloads of `LIVE /` during the 10-viewport sweep triggered `429 Too Many Requests` on `GET /api/v1/auth/registration-config` — confirming server-side rate limiting is active.
