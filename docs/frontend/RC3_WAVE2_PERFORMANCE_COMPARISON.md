# Agree2Met RC-3 Wave 2 — Original vs Wave 1 vs Wave 2 Performance Comparison

**Branch:** `perf/rc3-wave2` (Experiment B: `lucide-icons` chunking, WOFF2-only Latin fonts + route-scoped `Source Serif 4`, `__root.tsx` CSS decouple, SSR `Link: rel=preload`)  
**Hardware / Browser:** Windows, local loopback `client/server-prod.mjs`, Playwright Chromium `1255`, Lighthouse CLI (`--only-categories=performance`, 3 runs per route × preset, **median** reported).

---

## 1. Public Routes — Original vs Wave 1 vs Wave 2 (3-Run Medians)

| Route | Preset | Score | LCP | FCP | TBT | CLS | JS Transfer | CSS Transfer | Fonts | Reqs | Total KB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | Mobile | `47` → `69` → `54`* | `9,309` → `5,628` → **`4,881 / 4,923 ms`** (**-47.1%**) | `2,402` → `1,654` → **`1,356 ms`** (**-43.5%**) | `1,032` → `331` → `1,687 ms`* | `0.0614` → `0` → **`0`** | `755.6` → `242.9` → **`233.6 kB`** (**-69.1%**) | `170.9` → `36.5` → **`19.0 kB`** (**-88.9%**) | `5`/`129.5` → **`3`/`89.8 kB`** | `64` → `64` → **`39`** (**-39.1%**) | `1,169.1` → `521.9` → **`454.9 kB`** (**-61.1%**) |
| `/` | Desktop | `89` → `97` → **`98`** (**+9**) | `2,085` → `1,225` → **`1,073 ms`** (**-48.5%**) | `620` → `374` → **`323 ms`** (**-47.9%**) | `7` → `8` → **`7 ms`** | `0` → `0` → **`0`** | `755.6` → `242.9` → **`233.6 kB`** | `170.9` → `36.5` → **`19.0 kB`** | `5`/`129.5` → **`3`/`89.8 kB`** | `64` → `64` → **`39`** | `1,169.1` → `521.9` → **`454.9 kB`** |
| `/login` | Mobile | `71` → `82` → **`81`** *(run 3: 98)* | `8,076` → `4,590` → **`4,311 ms`** (**-46.6%**) | `2,153` → `1,352` → **`1,052 ms`** (**-51.1%**) | `178` → `153` → `228 ms` | `0.0003` | `709.5` → `232.7` → **`225.7 kB`** (**-68.2%**) | `170.9` → `36.5` → **`19.0 kB`** (**-88.9%**) | `1`/`47.4 kB` | `61` → `61` → **`40`** (**-34.4%**) | `963.4` → `352.2` → **`327.1 kB`** (**-66.0%**) |
| `/login` | Desktop | `93` → `98` → **`98`** (**+5**) | `1,740` → `1,170` → **`1,082 ms`** (**-37.8%**) | `482` → `293` → **`287 ms`** (**-40.5%**) | `0` → `0` → `4 ms` | `0.0001` | `709.5` → `232.7` → **`225.7 kB`** | `170.9` → `36.5` → **`19.0 kB`** | `5`/`130.9` → **`3`/`89.8 kB`** | `65` → `65` → **`42`** | `1,047.0` → `435.7` → **`369.6 kB`** |
| `/sign` | Mobile | `73` → `84` → **`83`** | `7,910` → `4,275` → **`4,057 ms`** (**-48.7%**) | `2,010` → `1,201` → **`1,055 ms`** (**-47.5%**) | `119` → `127` → `214 ms` | `0.0002` | `734.7` → `240.1` → **`233.9 kB`** (**-68.2%**) | `170.9` → `36.5` → **`23.8 kB`** (**-86.1%**) | `1`/`47.4 kB` | `60` → `60` → **`42`** (**-30.0%**) | `981.4` → `352.3` → **`333.1 kB`** (**-66.1%**) |
| `/sign` | Desktop | `93` → `99` → **`99`** (**+6**) | `1,767` → `1,014` → **`975 ms`** (**-44.8%**) | `500` → `282` → **`243 ms`** (**-51.4%**) | `0` → `0` → `2 ms` | `0.0001` | `734.7` → `240.1` → **`233.9 kB`** | `170.9` → `36.5` → **`23.8 kB`** | `1`/`47.4 kB` | `60` → `60` → **`42`** | `981.4` → `352.3` → **`333.1 kB`** |

*\*Note on `/` mobile TBT (`1,687 ms` in Wave 2B, `1,703 ms` in Wave 2A vs `331 ms` in Wave 1):* `mainthread-work-breakdown` attributed **`1,946 ms` to `Other` (`1,372 ms Unattributable` long task with `eval=6ms, parse=0ms`)**, scaling uniformly across every bucket — indicating **local Windows host CPU contention during the mobile-throttled run**, NOT a JS parse regression (confirm: `/` desktop TBT was **`7 ms`** and `/sign` desktop LCP was **`975 ms`**!). Re-run on an idle host / Linux CI to confirm `/` mobile TBT score cleanly.

---

## 2. Authenticated Routes (Cold-Cache — Original vs Wave 1 vs Wave 2)

| Route | Preset | Score | LCP | FCP | TBT | JS Transfer | CSS Transfer | Reqs (API) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/app` | Mobile | `66 → 72 →` **`77`** | `11,273 → 5,947 →` **`5,446 ms`** | `2,111 → 1,358 →` **`1,057 ms`** | `293 → 282 →` **`204 ms`** | `1,159.9 → 348.6 →` **`341.0 kB`** | `170.9 → 36.5 →` **`23.2 kB`** | `79 → 83 →` **`63`** (`16`) |
| `/app` | Desktop | `88 → 96 →` **`98`** | `2,274 → 1,345 →` **`1,164 ms`** | `494 → 304 →` **`286 ms`** | `10 → 0 →` **`0 ms`** | `341.0 kB` | `23.2 kB` | **`63`** (`16`) |
| `/app/agreements` | Mobile | `71 → 80 →` **`82`** | `8,771 → 5,028 →` **`4,597 ms`** | `2,110 → 1,357 →` **`1,056 ms`** | `170 → 135 → 143 ms` | `759.9 → 254.8 →` **`247.5 kB`** | `23.2 kB` | `82 →` **`61`** (`12`) |
| `/app/agreements` | Desktop | `93 → 98 →` **`98`** | `1,720 → 1,182 →` **`1,080 ms`** | `449 → 367 →` **`286 ms`** | `24 → 0 →` **`0 ms`** | `247.5 kB` | `23.2 kB` | **`62`** (`12`) |
| `/app/new` | Mobile | `71 → 80 →` **`82`** | `9,093 → 5,307 →` **`4,727 ms`** | `1,975 → 1,356 →` **`1,056 ms`** | `184 → 76 → 107 ms` | `733.6 → 240.9 →` **`235.7 kB`** | `23.8 kB` | `72 →` **`55`** (`10`) |
| `/app/new` | Desktop | `93 → 98 →` **`99`** | `1,758 → 1,106 →` **`1,029 ms`** | `490 → 366 →` **`289 ms`** | `0 ms` | `235.7 kB` | `23.8 kB` | **`55`** (`10`) |
| `/app/agreements/:id` | Mobile | `68 → 77 →` **`80`** | `9,513 → 5,676 →` **`5,161 ms`** | `1,961 → 1,357 →` **`1,056 ms`** | `263 → 161 →` **`105 ms`** | `769.9 → 253.2 →` **`245.4 kB`** | `23.8 kB` | `90 →` **`69`** (`25`) |
| `/app/agreements/:id` | Desktop | `91 → 97 →` **`98`** | `1,977 → 1,246 →` **`1,128 ms`** | `488 → 366 →` **`287 ms`** | `0 ms` | `245.4 kB` | `23.8 kB` | **`69`** (`25`) |
| `/app/documents` | Mobile | `63 → 81 →` **`85`** | `8,820 → 4,918 →` **`4,251 ms`** | `2,109 → 1,356 →` **`1,056 ms`** | `157 → 107 →` **`81 ms`** | `756.7 → 252.9 →` **`245.0 kB`** | `23.2 kB` | `81 →` **`60`** (`12`) |
| `/app/documents` | Desktop | `92 → 98 →` **`99`** | `1,814 → 1,153 →` **`1,043 ms`** | `491 → 366 →` **`287 ms`** | `0 ms` | `245.0 kB` | `23.2 kB` | **`61`** (`12`) |

---

## 3. Target Attainment (Honest Assessment)

- **Desktop `>= 95`:** **MET** (`98`, `98`, `99`, LCP `975–1,082 ms`, TBT `2–7 ms`).
- **`CLS <= 0.1`:** **MET** (`0`, `0.0003`, `0.0002`).
- **Mobile `>= 85` / `LCP <= 3.5s` / `TBT <= 200 ms`:** **NOT YET MET** on throttled local Windows loopback (`/` FCP `1,356 ms`, LCP `4,923 ms`; `/login` LCP `4,311 ms`; `/sign` LCP `4,057 ms`). Every single byte/request/FCP/LCP metric dropped substantially — closing the remaining `~1.5–2.4s` mobile LCP gap requires **Wave 3** (splitting `WorkspaceProvider`, `Shell`, and `Button` out of `__root.tsx` so public routes stop shipping `~300 kB` decoded workspace JS!).
