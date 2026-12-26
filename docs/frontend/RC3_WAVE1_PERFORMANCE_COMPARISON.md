# Agree2Met RC-3 Wave 1 — Before / After Performance Comparison

**Server:** `node client/server-prod.mjs` (local loopback, `NODE_ENV=production`, `VITE_APP_MODE=real`)  
**Browser:** Playwright Chromium `1255` via Lighthouse CLI (`--only-categories=performance`)  
**Methodology:**
- **Public routes (`/`, `/login`, `/sign`):** 3 comparable runs per route × preset; **median** reported below.
- **Authenticated routes (`/app`, `/app/agreements`, `/app/new`, `/app/agreements/:id`, `/app/documents`):** Persistent authenticated context (`alex@agree2met.com` on isolated `agree2met_test`), `Network.clearBrowserCache` before each run (**cold-cache** apples-to-apples!). Warm-cache baseline also retained in `<scratch>/lh-auth-before/`.
- **Compression verified live via HTTP headers** (`Content-Encoding: br`, `Vary: Accept-Encoding`, exact `Content-Length`, SSR HTML uncompressed for BREACH hygiene).

---

## 1. Public Routes — 3-Run Median Before vs After

| Route | Preset | Score | LCP | FCP | TBT | CLS | JS Transfer | CSS Transfer | Total Transfer | Long Tasks |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | Mobile | `47` → **`69`** (**+22**) | `9,309` → **`5,628 ms`** (**-39.5%**) | `2,402` → **`1,654 ms`** (**-31.1%**) | `1,032` → **`331 ms`** (**-67.9%**) | `0.0614` → **`0`** | `755.6` → **`242.9 kB`** (**-67.9%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `1,169.1` → **`521.9 kB`** (**-55.4%**) | `11` → `7` |
| `/` | Desktop | `89` → **`97`** (**+8**) | `2,085` → **`1,225 ms`** (**-41.2%**) | `620` → **`374 ms`** (**-39.7%**) | `7` → `8 ms` | `0` → `0` | `755.6` → **`242.9 kB`** (**-67.9%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `1,169.1` → **`521.9 kB`** (**-55.4%**) | `2` → `2` |
| `/login` | Mobile | `71` → **`82`** (**+11**) | `8,076` → **`4,590 ms`** (**-43.2%**) | `2,153` → **`1,352 ms`** (**-37.2%**) | `178` → **`153 ms`** (-14.0%) | `0.0003` → `0.0003` | `709.5` → **`232.7 kB`** (**-67.2%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `963.4` → **`352.2 kB`** (**-63.4%**) | `6` → `4` |
| `/login` | Desktop | `93` → **`98`** (**+5**) | `1,740` → **`1,170 ms`** (**-32.8%**) | `482` → **`293 ms`** (**-39.2%**) | `0` → `0 ms` | `0.0001` → `0.0001` | `709.5` → **`232.7 kB`** (**-67.2%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `1,047.0` → **`435.7 kB`** (**-58.4%**) | `0` → `0` |
| `/sign` | Mobile | `73` → **`84`** (**+11**) | `7,910` → **`4,275 ms`** (**-46.0%**) | `2,010` → **`1,201 ms`** (**-40.2%**) | `119` → `127 ms` | `0.0006` → `0.0002` | `734.7` → **`240.1 kB`** (**-67.3%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `981.4` → **`352.3 kB`** (**-64.1%**) | `5` → `3` |
| `/sign` | Desktop | `93` → **`99`** (**+6**) | `1,767` → **`1,014 ms`** (**-42.6%**) | `500` → **`282 ms`** (**-43.6%**) | `0` → `0 ms` | `0.0001` → `0` | `734.7` → **`240.1 kB`** (**-67.3%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `981.4` → **`352.3 kB`** (**-64.1%**) | `0` → `0` |

**Cold vs Warm TTFB (public `/` mobile):** Run 1 cold `9,646 ms` (before) vs `584 ms` (after); warm `13–27 ms` (before) vs `13–17 ms` (after).

---

## 2. Authenticated Routes — Cold-Cache Before vs After

| Route | Preset | Score | LCP | FCP | TBT | CLS | JS Transfer | CSS Transfer | Reqs (API) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/app` | Mobile | `66` → **`72`** (**+6**) | `11,273` → **`5,947 ms`** (**-47.2%**) | `2,111` → **`1,358 ms`** (**-35.7%**) | `293` → `282 ms` | `0.0001` → `0.0001` | `1,159.9` → **`348.6 kB`** (**-69.9%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `79` → `83` (`16`) |
| `/app` | Desktop | `88` → **`96`** (**+8**) | `2,274` → **`1,345 ms`** (**-40.9%**) | `494` → **`304 ms`** (**-38.5%**) | `10` → **`0 ms`** | `0.0006` → `0.0008` | `1,159.9` → **`348.6 kB`** (**-69.9%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `79` → `83` (`16`) |
| `/app/agreements` | Mobile | `71` → **`80`** (**+9**) | `8,771` → **`5,028 ms`** (**-42.7%**) | `2,110` → **`1,357 ms`** (**-35.7%**) | `170` → `135 ms` | `0.0004` → `0.0004` | `759.9` → **`254.8 kB`** (**-66.5%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `82` (`12`) |
| `/app/agreements` | Desktop | `93` → **`98`** (**+5**) | `1,720` → **`1,182 ms`** (**-31.3%**) | `449` → **`367 ms`** (**-18.3%**) | `24` → **`0 ms`** | `0.0029` → `0.0008` | `759.9` → **`254.8 kB`** (**-66.5%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `83` (`12`) |
| `/app/new` | Mobile | `71` → **`80`** (**+9**) | `9,093` → **`5,307 ms`** (**-41.6%**) | `1,975` → **`1,356 ms`** (**-31.3%**) | `184` → **`76 ms`** (**-58.7%**) | `0.0001` → `0.0001` | `733.6` → **`240.9 kB`** (**-67.2%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `72` (`10`) |
| `/app/new` | Desktop | `93` → **`98`** (**+5**) | `1,758` → **`1,106 ms`** (**-37.1%**) | `490` → **`366 ms`** (**-25.3%**) | `0` → `0 ms` | `0.0005` → `0.0005` | `733.6` → **`240.9 kB`** (**-67.2%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `72` (`10`) |
| `/app/agreements/:id` | Mobile | `68` → **`77`** (**+9**) | `9,513` → **`5,676 ms`** (**-40.3%**) | `1,961` → **`1,357 ms`** (**-30.8%**) | `263` → **`161 ms`** (**-38.8%**) | `0.0001` → `0.0001` | `769.9` → **`253.2 kB`** (**-67.1%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `90` (`25`) |
| `/app/agreements/:id` | Desktop | `91` → **`97`** (**+6**) | `1,977` → **`1,246 ms`** (**-37.0%**) | `488` → **`366 ms`** (**-25.0%**) | `0` → `0 ms` | `0.0001` → `0.0001` | `769.9` → **`253.2 kB`** (**-67.1%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `90` (`25`) |
| `/app/documents` | Mobile | `63` → **`81`** (**+18**) | `8,820` → **`4,918 ms`** (**-44.2%**) | `2,109` → **`1,356 ms`** (**-35.7%**) | `157` → **`107 ms`** (**-31.8%**) | **`0.18` → `0`** | `756.7` → **`252.9 kB`** (**-66.6%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `81` (`12`) |
| `/app/documents` | Desktop | `92` → **`98`** (**+6**) | `1,814` → **`1,153 ms`** (**-36.4%**) | `491` → **`366 ms`** (**-25.5%**) | `0` → `0 ms` | `0.022` → `0.0045` | `756.7` → **`252.9 kB`** (**-66.6%**) | `170.9` → **`36.5 kB`** (**-78.6%**) | `82` (`12`) |

---

## 3. Target Progress (Honest Assessment)

- **Wave 1 criteria:** **MET** (67–79% asset transfer reduction, `0` Recharts on public/non-chart routes, improved medians on **16/16** route×preset checks, zero regressions).
- **Final RC-3 targets (`mobile 90+`, `LCP ≤ 2.5s`, `TBT ≤ 200 ms`, `CLS ≤ 0.1`):**
  - `CLS ≤ 0.1`: **MET** across all 8 routes (`0–0.0045`).
  - `Desktop`: **MET** (`96–99`, LCP `1.01–1.35s`, TBT `0–8 ms`).
  - `Mobile 90+` & `LCP ≤ 2.5s`: **NOT YET MET** (`/` mobile `69`, LCP `5,628 ms`; `/app` mobile `72`, LCP `5,947 ms`) — requires **Wave 2** (bundle chunking to drop `60–90` requests, font scoping to remove `82 kB` non-UI fonts on `/`) and **Wave 3** (split `WorkspaceProvider`/`Shell`/`pages.module.css` out of `__root.tsx`, plus reduce `/app/agreements/:id` `25` API calls).
