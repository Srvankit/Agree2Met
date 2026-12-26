# Agree2Met — Deadlines & Notifications Architecture (UI Phase 8)

## 1. Deadlines & Reminders (`/app/deadlines`)

- **Component:** `client/src/pages/Deadlines.tsx` (also delegated from `Supporting.jsx` for test compatibility).
- **Data separation:** Clearly distinguishes **Agreement Expirations** (`GET /api/v1/dashboard/deadlines?days=90`) from **Scheduled Reminders** (`GET /api/v1/reminders`).
- **Honest metrics:** Displays current-view counts (*Expirations in view*, *Pending reminders for active month*), never misleading org-wide totals derived from partial data.
- **Views & filters:** Accessible `role="group"` + `aria-pressed` toggles for **Calendar / List** and **All events / Expirations / Reminders**, plus search and month switcher.
- **Supported reminder actions:**
  - Create manual reminder (`POST /api/v1/agreements/:id/reminders`) for `OWNER`/`ADMIN`/`MEMBER`.
  - Cancel pending reminder (`DELETE /api/v1/reminders/:id`) with `ConfirmDialog`.
  - *Unsupported (not fabricated):* Reminder editing and "mark complete" (`PUT`/`PATCH` endpoints do not exist).

## 2. Notifications Centre (`/app/notifications`)

- **Component:** `client/src/pages/Notifications.tsx` (delegated from `Supporting.jsx`).
- **Synchronization:** Every read/unread/mark-all-read/delete mutation dispatches `agree2met:notifications-changed`, keeping the `AppShell` ETag-polled bell badge in sync without duplicate polling loops.
- **Deep-link safety:** `isSafeInternalPath()` strictly accepts single-leading-slash relative paths (`path.startsWith('/') && !path.startsWith('//')`) to prevent open redirects.
- **States:** Cursor pagination (`Load more`), `All` / `Unread` segmented filter, event-type `<select>`, unread left indigo accent border, skeletons, `EmptyState`, and `ErrorState` with retry.
