# Agree2Met — Team, Settings & Account Architecture (UI Phase 8)

## 1. Team Management (`/app/team`)

- **Component:** `client/src/pages/Team.tsx` (delegated from `Supporting.jsx`).
- **Capabilities wired:** Member directory (`UserAvatar`, role badges, search & role filter), inline role updates (`OWNER`/`ADMIN` on non-owner/non-self targets), member removal (`ConfirmDialog`), **Invite member** dialog, and full pending invitation lifecycle (**Resend** + **Revoke** with `ConfirmDialog` — previously unwired).
- **RBAC:** Uses `usePermissions()`; `MEMBER`/`VIEWER` see read-only directory without administrative controls. Server-side authorization remains authoritative.
- **Unsupported (not fabricated):** No leave-organization or transfer-ownership buttons (no backend endpoints exist).

## 2. Workspace Settings (`/app/settings`)

- **Component:** `client/src/pages/Settings.jsx` upgraded to a responsive 2-column Stripe-inspired layout (`md:grid-cols-[210px_1fr]`).
- **Persistence honesty fix:**
  - **Organization name** is strictly **read-only** in real mode (no fake `Save organization` button, zero demo `localStorage` writes!) because no `PATCH`/`PUT /api/v1/organizations/:id` endpoint exists.
  - **Profile tab** in real mode links directly to `/account` rather than showing a misleading demo profile form.
  - **Appearance** uses `agree2met-theme` (non-sensitive device preference).
  - **Notifications, Reminder Defaults, AI Settings, and Document Storage & Retention** persist strictly to verified backend endpoints.

## 3. Personal Account (`/account`)

- **Component:** `client/src/pages/Account.jsx`.
- **Capabilities:** Display name update (`PUT /users/profile`), avatar upload (`POST /users/avatar`, PNG/JPEG/WebP ≤ 2 MB), password change (`PUT /users/password`, min 10 chars), active browser sessions list & revoke (`GET /auth/sessions`, `DELETE /auth/sessions/:id` via `ConfirmDialog`), and Danger Zone account deletion (`DELETE /users/account` via Radix `Dialog` requiring `"DELETE"` + password).
- **Persistence isolation:** Real-mode profile saves no longer mirror into the demo `localStorage` store (`if (!real)` guard).
- **Scoped query keys added:** `queryKeys.ai`, `queryKeys.deadlines`, `queryKeys.notifications`, `queryKeys.team`, `queryKeys.account`.
