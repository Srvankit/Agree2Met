# Agree2Met — Remaining Features Data Source Matrix (UI Phase 8)

> **Audit Basis:** UI Phase 8 (`feat/frontend-transformation`, baseline `bc138d3`).  
> **Inspected Routers:** `ai.routes.ts`, `notification.routes.ts`, `reminder.routes.ts`, `organization.routes.ts`, `user.routes.ts`, `dashboard.routes.ts`, `auth.routes.ts`.  
> **Policy:** Zero backend code modifications. Zero fabricated endpoints, AI usage counters, streaming simulations, or real-mode `localStorage` persistence.

---

## 1. AI Workspace (`/app/ai` & AppShell AI Drawer)

| Capability | Method & Endpoint | Auth / Role | Request / Response Highlights | Supported? |
|---|---|---|---|---|
| Draft clause | `POST /api/v1/ai/draft-clause` | `OWNER`/`ADMIN`/`MEMBER` | `{ prompt, agreementId?, categoryId?, conversationId?, draftContext? }` → `{ conversation, message, disclaimer }` | **YES** |
| Explain clause | `POST /api/v1/ai/explain-clause` | Org member | `{ clauseTitle?, clauseText?, prompt?, agreementId?, conversationId? }` | **YES** |
| Summarize agreement | `POST /api/v1/ai/summarize` | Org member | `{ prompt?, agreementId?, conversationId?, draftContext? }` | **YES** |
| Review for risks | `POST /api/v1/ai/review-risks` | Org member | Returns `structuredResult.risks[]` + `missingSections[]` + `checklist` | **YES** |
| Agreement chat | `POST /api/v1/ai/chat` | Org member | General/context Q&A | **YES** |
| List conversations | `GET /api/v1/ai/conversations` | Org member | Cursor paginated `{ items[], hasMore, nextCursor }` | **YES** |
| Load conversation | `GET /api/v1/ai/conversations/:id` | Org member | `{ ...summary, messages[] }` | **YES** |
| Rename conversation | `PATCH /api/v1/ai/conversations/:id` | Org member | `{ title }` | **YES** |
| Delete conversation | `DELETE /api/v1/ai/conversations/:id` | Org member | `{ deleted, id }` | **YES** |
| Message feedback | `POST /api/v1/ai/messages/:id/feedback` | Org member | `{ feedback: 'UP' \| 'DOWN' \| null }` | **YES** |
| Org AI settings & limits | `GET/PUT /api/v1/organizations/:id/ai-settings` | `OWNER`/`ADMIN` to mutate | `{ aiEnabled, providerConfigured, privacyNotice, disclaimer, limits: { userPerHour, orgPerDay, maxInputChars } }` | **YES** |
| Streaming SSE responses | — | — | Not implemented on backend (non-streaming JSON POST) | **NO** |
| Live remaining usage/credit meter | — | — | Static `limits` only; no live counter/reset-date endpoint | **NO** |

---

## 2. Deadlines & Reminders (`/app/deadlines`)

| Capability | Method & Endpoint | Auth / Role | Highlights | Supported? |
|---|---|---|---|---|
| Upcoming expiring agreements | `GET /api/v1/dashboard/deadlines?days=N` | Org member | Returns active agreements with `expiration_date >= CURRENT_DATE` (overdue not returned separately) | **YES** |
| List org reminders | `GET /api/v1/reminders` | Org member | Filter by `from`, `to`, `status`, `limit` | **YES** |
| Create agreement reminder | `POST /api/v1/agreements/:id/reminders` | `OWNER`/`ADMIN`/`MEMBER` | `{ agreementPartyId?, recipientType, scheduledFor, message? }` | **YES** |
| Cancel reminder | `DELETE /api/v1/reminders/:id` | `OWNER`/`ADMIN`/`MEMBER` | Sets `CANCELLED` | **YES** |
| Edit reminder / mark complete | — | — | No `PUT`/`PATCH` reminder endpoint exists | **NO** |
| Org reminder defaults | `GET/PUT /api/v1/organizations/:id/reminder-defaults` | `OWNER`/`ADMIN` to mutate | `enabled`, `signingReminderDays`, `expirationReminderDays`, `maxDailyPerSigner`, `defaultSendHour` | **YES** |

---

## 3. Notifications (`/app/notifications` & AppShell Bell)

| Capability | Method & Endpoint | Highlights | Supported? |
|---|---|---|---|
| List notifications | `GET /api/v1/notifications` | Cursor paginated; supports `unreadOnly`, `eventType`, `cursor`, `limit` | **YES** |
| Unread count polling | `GET /api/v1/notifications/unread-count` | ETag-aware + `notificationPollingRateLimiter` (45s visible/focused in `AppShell`) | **YES** |
| Mark read / unread | `POST /api/v1/notifications/:id/read` / `unread` | Syncs unread badge via `agree2met:notifications-changed` | **YES** |
| Mark all read | `POST /api/v1/notifications/read-all` | Bulk read | **YES** |
| Delete notification | `DELETE /api/v1/notifications/:id` | Hard/soft delete for current user | **YES** |
| Notification preferences | `GET/PUT /api/v1/notifications/preferences` | Timezone, digest mode/hour, quiet hours, per-event in-app/email matrix (security-critical locked) | **YES** |

---

## 4. Team Management (`/app/team`)

| Capability | Method & Endpoint | Auth / Role | Supported? |
|---|---|---|---|
| List members & invitations | `GET /api/v1/organizations/:id/members` | Org member | **YES** |
| Invite member | `POST /api/v1/organizations/:id/members` | `OWNER`/`ADMIN` | **YES** |
| Change member role | `PATCH /api/v1/organizations/:id/members/:memberId` | `OWNER`/`ADMIN` (non-owner targets) | **YES** |
| Remove member | `DELETE /api/v1/organizations/:id/members/:memberId` | `OWNER`/`ADMIN` (non-owner targets) | **YES** |
| Resend pending invitation | `POST /api/v1/organizations/:id/invitations/:invitationId/resend` | `OWNER`/`ADMIN` *(previously unwired in UI!)* | **YES** |
| Revoke pending invitation | `DELETE /api/v1/organizations/:id/invitations/:invitationId` | `OWNER`/`ADMIN` *(previously unwired in UI!)* | **YES** |
| Leave organization / transfer ownership | — | No dedicated endpoint found in `organization.routes.ts` | **NO** |

---

## 5. Workspace Settings (`/app/settings`) & Personal Account (`/account`)

| Capability | Method & Endpoint | Persistence Status | Supported? |
|---|---|---|---|
| Organization name rename | — | **CONFIRMED GAP:** No `PATCH`/`PUT /api/v1/organizations/:id` exists. UI previously wrote to demo `localStorage` in real mode! Fixed in Phase 8 to **read-only**. | **NO** |
| Reminder defaults | `GET/PUT /api/v1/organizations/:id/reminder-defaults` | Real backend API | **YES** |
| Org AI settings | `GET/PUT /api/v1/organizations/:id/ai-settings` | Real backend API | **YES** |
| Storage & retention settings | `GET/PUT /api/v1/organizations/:id/storage-settings` | Real backend API | **YES** |
| Notification preferences | `GET/PUT /api/v1/notifications/preferences` | Real backend API | **YES** |
| Appearance theme | Browser `localStorage` (`agree2met-theme`) | Non-sensitive device preference | **Device-only** |
| User profile read/update | `GET/PUT /api/v1/users/profile` | Real backend API (`Account.jsx` previously also wrote to demo store in real mode — guarded in Phase 8) | **YES** |
| Avatar upload | `POST /api/v1/users/avatar` | Multipart ≤ 2 MB (`PNG/JPEG/WebP`) | **YES** |
| Change password | `PUT /api/v1/users/password` | Real backend API (min 10 chars) | **YES** |
| Active sessions & revoke | `GET /api/v1/auth/sessions` / `DELETE /api/v1/auth/sessions/:id` | Real backend API | **YES** |
| Export user data | `POST /api/v1/users/export-data` | Real backend JSON archive | **YES** |
| Delete account | `DELETE /api/v1/users/account` | Requires `"DELETE"` + password | **YES** |

---

## 6. Unchanged Backend Security Blocker

- **`server/src/services/agreement.service.ts:1738` — `getCategoryTemplateClauses(categoryId)`** remains unmodified and tracked as a production release blocker (no caller `organizationId` verification).
