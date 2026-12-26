# Agree2Met Frontend 2.0 — Final Route Acceptance Matrix (UI Phase 10)

> **Branch:** `feat/frontend-transformation`  
> **Verification legend:**  
> - **LIVE:** Executed directly against live Express `:5000` (Postgres `5433`, Redis `6379`, Storage `9000`, Mailpit `1025`/`8025`).  
> - **INTERCEPTED:** Executed in Chromium against Vite real-mode with deterministic intercepted `/api/v1/*` responses (used for authenticated routes because live server enforces `mode: "invite-only"` without owner-supplied dev credentials).  
> - **BLOCKED:** Live authenticated mutation pending disposable dev credentials / invite link.  
> - **UNIT:** Covered by Vitest (`31/31` files, `261` tests).

---

| Route | Auth / Role | Robots Meta | Primary Data Source | Loading / Empty / Error States | Responsive (`320–1920`) | Axe WCAG 2.1 AA | Verification Status |
|---|---|---|---|---|:---:|:---:|---|
| `/` | Public | Indexed | `GET /auth/registration-config` | Clean static + CTA adapts live | PASS | **0** | **LIVE PASS** |
| `/landing` | Public | Indexed | Alias of `/` | Same as `/` | PASS | **0** | **SOURCE + UNIT** |
| `/login` | Public | Indexed | `POST /auth/login` | Validation + error alert; zero demo creds in real mode | PASS | **0** | **LIVE PASS** (render/config); **BLOCKED** (live login mutation) |
| `/register` | Public | Indexed | `GET /auth/registration-config`, `POST /auth/register` | Adapts live `invite-only` mode | PASS | **0** | **LIVE PASS** (`403` uninvited enforced) |
| `/forgot-password` | Public | Indexed | `POST /auth/forgot-password` | Validation + neutral response | PASS | **0** | **UNIT / INTERCEPTED** |
| `/reset-password` | Public | Indexed | `POST /auth/reset-password` | Token + password policy validation | PASS | **0** | **UNIT / INTERCEPTED** |
| `/verify-email` | Public | Indexed | `POST /auth/verify-email` | Success + error recovery | PASS | **0** | **UNIT / INTERCEPTED** |
| `/accept-invitation` | Public | Indexed | `POST /organizations/invitations/accept` | Token check + onboarding | PASS | **0** | **UNIT / INTERCEPTED** |
| `/status` | Public | Indexed | `GET /api/v1/health` | Live healthy / degraded states | PASS | **0** | **LIVE PASS** (all 4 services Connected) |
| `/privacy` | Public | Indexed | Static (beta placeholder) | Clear beta disclosure | PASS | **0** | **SOURCE + UNIT** |
| `/terms` | Public | Indexed | Static (beta placeholder) | Clear beta disclosure | PASS | **0** | **SOURCE + UNIT** |
| `/sign`, `/sign/$token` | Public token | `noindex, nofollow` | `POST /signing/open` (+ consent/sign/decline/review/download) | 8 non-ready states; zero raw tokens; strict executed-PDF gate | PASS | **0** | **LIVE PASS** (`404 INVALID_LINK` + `no-store` + `no-referrer`); **BLOCKED** (live multi-signer flow) |
| `/app` | Auth (`orgMember`) | `noindex, nofollow` | `dashboard/*`, `analytics/overview` | Skeleton / Empty / ErrorState (incl. malformed array guard!) | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/agreements` | Auth (`orgMember`) | `noindex, nofollow` | `GET /agreements` | Skeleton / Empty / Error (`Agreement count unavailable.`) | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/archive` | Auth (`orgMember`) | `noindex, nofollow` | `GET /agreements?archived=true` | Skeleton / Empty / Error | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/documents` | Auth (`orgMember`) | `noindex, nofollow` | `documents/library`, `storage-usage` | Safe PDF.js / img / pre preview; zero iframe/object/embed | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/new` | Auth (`OWNER`/`ADMIN`/`MEMBER`) | `noindex, nofollow` | `agreements`, `categories` | Stepper, save pill, SPA `useBlocker`, `beforeunload`, 3-path conflict modal | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/agreements/$id` | Auth (`orgMember`) | `noindex, nofollow` | `agreements/:id`, `versions`, `attachments`, `integrity`, `reminders` | HTTP `403`/`404`/`500`/`0` distinct states | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/templates` | Auth (`orgMember`) | `noindex, nofollow` | `GET/POST/PUT/DELETE /categories` + `template-clauses` | Honest categories + starter clauses; **backend release blocker** | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/analytics` | Auth (`orgMember`) | `noindex, nofollow` | `analytics/overview` | Accessible chart alternatives + CSV export | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/ai` | Auth (`orgMember`) | `noindex, nofollow` | `ai/*`, `ai-settings` | Unconfigured/disabled banners, privacy notice, abort, feedback | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/deadlines` | Auth (`orgMember`) | `noindex, nofollow` | `dashboard/deadlines`, `reminders` | Calendar/List, overdue, create & cancel reminder | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/notifications` | Auth (`orgMember`) | `noindex, nofollow` | `notifications/*` | Safe deep links, cursor pagination, bell sync | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/team` | Auth (`orgMember`) | `noindex, nofollow` | `organizations/:id/members`, invitations | Role edit, invite, resend, revoke, remove (`ConfirmDialog`) | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/app/settings` | Auth (`orgMember`) | `noindex, nofollow` | `preferences`, `reminder-defaults`, `ai-settings`, `storage-settings` | Org rename **read-only** in real mode | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `/account` | Auth (`user`) | `noindex, nofollow` | `users/*`, `auth/sessions` | Zero real-mode demo store writes; sessions + delete | PASS | **0** | **INTERCEPTED PASS**; **BLOCKED** (live auth) |
| `*` (404 / error) | Any | `noindex` | Root `NotFoundComponent` / `ErrorComponent` | Styled recovery card with `Try again` + `Go home` | PASS | **0** | **PASS** |
