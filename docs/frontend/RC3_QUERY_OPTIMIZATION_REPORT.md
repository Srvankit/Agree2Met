# Agree2Met RC-3 Wave 3 — Agreement Detail & Workspace Query Optimization

**Branch:** `perf/rc3-wave3`

---

## 1. Exact Wave 2 `/app/agreements/:id` API Waterfall (`25` Requests)

Extracted from `lh-auth-wave2-cold/detail-desktop.json` (`:3100 → :5000` cross-origin locally, so each unique GET includes a CORS `204` preflight):

### Essential Initial Calls (`6` GETs + `6` CORS preflights = **`12` requests**)
1. `GET /auth/me` (session)
2. `GET /agreements/:id` (core agreement)
3. `GET /agreements/:id/versions` (version list/count)
4. `GET /dashboard/stats` (sidebar count — `AppShell`)
5. `GET /organizations/:orgId/ai-settings` (AI indicator — `AppShell`)
6. `GET /notifications/unread-count` (bell badge — `AppShell`)

### Redundant Eager Calls Eliminated in Wave 3 (`7` GETs + `6` CORS preflights = **`13` wasted requests**)
- `GET /agreements/:id/signing-status` → deferred to `Parties` tab
- `GET /agreements/:id/reminders` → deferred to `Reminders` tab
- `GET /agreements/:id/attachments` → deferred to `Files` tab
- `GET /agreements/:id/integrity-checks` → deferred to `Activity & Audit` tab
- `GET /agreements/:id/versions/1` (**×2 duplicate**) → deferred to `Versions` tab & deduplicated when `ver1 === ver2`
- `GET /agreements/:id/versions/compare?from=1&to=1` (**pointless self-diff**) → deferred to `Versions` tab & skipped when `ver1 === ver2`

---

## 2. Measured Wave 3 Result (`lh-auth-wave3-cold`)

| Route | API Requests (Wave 2 → Wave 3) | Delta | Mobile Score (W2 → W3) | Mobile LCP (W2 → W3) | Mobile TBT (W2 → W3) |
| --- | --- | --- | --- | --- | --- |
| **`/app/agreements/:id`** | **`25 → 12`** | **`-52.0%`** | `80 →` **`83`** | `5,161 →` **`4,688 ms`** | `105 →` **`47 ms`** |
| `/app` | `16 → 16` | `0%` | `77 → 75` | `5,446 → 5,207 ms` | `204 → 270 ms` |
| `/app/agreements` | `12 → 12` | `0%` | `82 → 82` | `4,597 → 4,639 ms` | `143 → 144 ms` |
| `/app/new` | `10 → 10` | `0%` | `82 → 82` | `4,727 → 4,845 ms` | `107 → 113 ms` |
| `/app/documents` | `12 → 12` | `0%` | `85 → 77`* | `4,251 → 4,304 ms` | `81 →` **`19 ms`** |

*\*`/app/documents` mobile CLS fluctuated (`0 → 0.065 → 0.18`) between runs due to quota/table skeleton height mismatch — recorded as a remaining Wave 4 polish item.*

---

## 3. Preserved Freshness & Security Invariants

- Clicking any tab (`Parties`, `Reminders`, `Files`, `Activity & Audit`, `Versions`) triggers a fresh fetch immediately.
- Zero stale times were increased for security-sensitive or lifecycle-sensitive data.
- Zero backend endpoints were modified or weakened.
- `agree2met:clear-workspace-caches` clears `aiService` & `notificationsService` caches on logout, `switchOrg`, and session expiry.
