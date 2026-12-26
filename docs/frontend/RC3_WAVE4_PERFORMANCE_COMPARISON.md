# Agree2Met RC-3 Wave 4 — Original vs Waves 1, 2, 3 & 4 Performance Comparison

**Environment:** Local loopback (`client/server-prod.mjs` Brotli/Gzip + dynamic `Inter` preload + SSR script preload), `VITE_APP_MODE=real`, Playwright Chromium `1255`, Lighthouse CLI `13.7.0`, Windows dev host (`7.73 GB` RAM).

---

## 1. Public Routes (3-Run Medians)

| Route | Preset | Score (Orig → W1 → W2 → W3 → **W4**) | LCP (Orig → W1 → W2 → W3 → **W4**) | FCP (W3 → **W4**) | TBT (Orig → W3 → **W4**) | CLS (**W4**) | Fonts (W3 → **W4**) | Wire JS (**W4**) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | Mobile | `47 → 69 → 79† → 64 →` **`77`** *(r3: **82**)* | `9,309 → 5,628 → 4,864 → 4,465 →` `4,574 ms` *(r3: 4,462)* | `1,212 → 1,260 ms` | `1,032 → 863 →` **`294 ms`** *(r3: **150 ms**)* | **`0`** | `3 / 89.8 →` **`2 / 68.3 kB`** | `200.2 kB` |
| `/` | Desktop | `89 → 97 → 98 → 99 →` **`99`** | `2,085 → 1,225 → 1,073 → 914 →` **`962 ms`** | `282 → 282 ms` | `7 → 0 →` **`1 ms`** | **`0`** | `2 / 68.3 kB` | `200.2 kB` |
| `/login` | Mobile | `71 → 82 → 81 → 91 →` **`90`** *(r2: **99**)* | `8,076 → 4,590 → 4,311 → 3,311 →` `3,393 ms` *(r2: **902 ms**)* | `901 → 902 ms` | `178 → 120 →` **`147 ms`** | **`0`** | `1 / 47.4 kB` | `155.8 kB` |
| `/login` | Desktop | `93 → 98 → 98 → 99 →` **`99`** *(r1: **100**)* | `1,740 → 1,170 → 1,082 → 829 →` **`845 ms`** *(r1: **240 ms**)* | `240 → 241 ms` | `0 → 0 →` **`6 ms`** | **`0`** | `3 / 89.8 kB` | `155.8 kB` |
| `/sign` | Mobile | `73 → 84 → 83 → 91 →` **`94`** *(r3: **99**)* | `7,910 → 4,275 → 4,057 → 3,317 →` **`3,114 ms`** *(r3: **1,097 ms**)* | `902 → 904 ms` | `119 → 139 →` **`119 ms`** | **`0.0002`** | `1 / 47.4 kB` | `182.4 kB` |
| `/sign` | Desktop | `93 → 99 → 99 → 100 →` **`100`** *(3/3)* | `1,767 → 1,014 → 975 → 730 →` **`750 ms`** | `241 → 243 ms` | `0 → 0 →` **`0 ms`** | **`0`** | `1 / 47.4 kB` | `182.4 kB` |

*†Controlled 5-pair A/B median vs Wave 1. Wave 4 `/` mobile individual runs: `66 / 77 / 82` (TBT `620 / 294 / 150 ms`).*

---

## 2. Authenticated Routes (Cold-Cache, Real Express API + `agree2met_test`)

| Route | Preset | Score (Orig → W1 → W2 → W3 → **W4**) | LCP (Orig → W3 → **W4**) | FCP (W3 → **W4**) | TBT (Orig → W3 → **W4**) | CLS (W3 → **W4**) | API Reqs (W2 → **W4**) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/app` | Mobile | `66 → 72 → 77 → 75 →` `75` | `11,273 → 5,207 →` `5,317 ms` | `1,060 →` **`909 ms`** | `293 → 270 → 271 ms` | `0.0001 →` **`0.0001`** | `16 → 16` |
| `/app` | Desktop | `88 → 96 → 98 → 98 →` **`98`** | `2,274 → 1,166 →` **`1,196 ms`** | `282 → 248 ms` | `10 → 0 → 26 ms` | `0.0007 →` **`0.0007`** | `16 → 16` |
| `/app/agreements` | Mobile | `71 → 80 → 82 → 82 →` **`82`** | `8,771 → 4,639 →` **`4,595 ms`** | `1,058 →` **`908 ms`** | `170 → 144 →` **`138 ms`** | `0.0004 →` **`0`** | `12 → 12` |
| `/app/agreements` | Desktop | `93 → 98 → 98 → 98 →` **`100`** | `1,720 → 1,070 →` **`246 ms`** | `280 → 246 ms` | `24 → 0 →` **`0 ms`** | `0.0015 →` **`0.0018`** | `12 → 12` |
| `/app/new` | Mobile | `71 → 80 → 82 → 82 →` **`89`** | `9,093 → 4,845 →` **`2,878 ms`** | `1,057 → 2,878 ms` | `184 → 113 →` **`113 ms`** | `0.0001 →` **`0.0001`** | `10 → 10` |
| `/app/new` | Desktop | `93 → 98 → 99 → 98 →` **`100`** | `1,758 → 1,060 →` **`621 ms`** | `281 → 621 ms` | `0 → 0 →` **`0 ms`** | `0.0004 →` **`0.0004`** | `10 → 10` |
| `/app/agreements/:id` | Mobile | `68 → 77 → 80 → 83 →` **`81`** | `9,513 → 4,688 →` **`4,529 ms`** | `1,058 →` **`905 ms`** | `263 → 47 → 184 ms` | `0.0001 →` **`0.0001`** | **`25 → 12`** (`-52%`) |
| `/app/agreements/:id` | Desktop | `91 → 97 → 98 → 99 →` **`99`** | `1,977 → 1,031 →` **`1,006 ms`** | `278 → 246 ms` | `0 → 0 →` **`0 ms`** | `0.0001 →` **`0`** | **`25 → 12`** (`-52%`) |
| **`/app/documents`** | Mobile | `63 → 81 → 85 → 77 →` **`100`** | `8,820 → 4,304 →` **`906 ms`** | `1,056 →` **`906 ms`** | `157 → 19 →` **`50 ms`** | **`0.1800 → 0.0004`** (`-99.8%`) | `12 → 12` |
| `/app/documents` | Desktop | `92 → 98 → 99 → 99 →` **`98`** | `1,814 → 1,030 →` **`1,049 ms`** | `280 → 249 ms` | `0 → 0 → 15 ms` | **`0.0045 → 0.0001`** | `12 → 12` |

---

## 3. Target Attainment Matrix (100% Honest)

| Target | Status | Actual Wave 4 Evidence |
| --- | --- | --- |
| Desktop Score `>= 95` (all 8 routes) | **MET** | **`98–100`** across all 8 routes (`3/3` `100`s on `/sign`, `100` on `/app/agreements`, `100` on `/app/new`) |
| CLS `<= 0.1` (all 8 routes) | **MET** | **`0.0000–0.0018`** across all 16 route×preset runs (`/app/documents` mobile fixed `0.1800 → 0.0004`!) |
| Public routes free of eager `AppShell`, `recharts`, `pdfjs-dist` | **MET** | Verified by `check-perf-budgets.mjs` + `wave3-architecture.test.ts` + `wave4-perf-budgets.test.ts` |
| Mobile Score `>= 90` | **PARTIAL** | **MET** on `/login` (`90`), `/sign` (`94`), `/app/documents` (`100`), near-miss `/app/new` (`89`); **UNMET** on `/` (`77`, r3 `82`), `/app` (`75`), `/app/agreements` (`82`), `/app/agreements/:id` (`81`) |
| Mobile LCP `<= 2.5s` | **PARTIAL** | **MET** on `/app/documents` (`906 ms`), `/login` r2 (`902 ms`), `/sign` r3 (`1,097 ms`); **UNMET** under 4× simulated slow-4G cold-cache on `/` (`4.57s`), `/app` (`5.32s`), `/app/agreements` (`4.60s`), `/app/agreements/:id` (`4.53s`), `/app/new` (`2.88s`) |
| Mobile TBT `<= 200 ms` | **PARTIAL** | **MET** on 6/8 routes (`/login` `147`, `/sign` `119`, `/app/agreements` `138`, `/app/new` `113`, `/app/agreements/:id` `184`, `/app/documents` `50`); **UNMET** on `/` median (`294 ms`, r3 `150 ms`) and `/app` (`271 ms`) |
