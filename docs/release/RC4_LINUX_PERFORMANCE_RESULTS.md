# Agree2Met — RC-4 Linux Lighthouse Performance Results

**Workflow Run:** [51835530407](https://github.com/Srvankit/Agree2Met/actions/runs/51835530407) (`ubuntu-latest`, Node 24, Playwright Chromium, Lighthouse `13.7.0`, `NODE_ENV=production` build, `client/server-prod.mjs` Brotli/Gzip + dynamic `Inter` preload, isolated `agree2met_test`, `AI_PROVIDER=fake`)  
**Tested SHA:** `01777192d205445c66fc22b94c2c5f984ecb0fae` (`5` mobile + `3` desktop sequential runs per route)  
**Artifact:** `linux-lighthouse-rc4` (`retention-days: 30`, raw JSON + HTML + `SUMMARY.md`)  
**Content Integrity:** Verified `finalDisplayedUrl` and LCP element for **all 8 routes** — zero `/login` redirects, zero skeletons.

---

## 1. Windows Wave 4 vs Linux CI Results (All 8 Primary Routes)

| Route | Preset | Orig RC-3 | Windows W4 | **Linux CI (`min / med / max`)** | Linux LCP ms (`med`) | Linux TBT ms (`med`) | Linux CLS (`max`) | JS kB | API | Target Status |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `/` | Mobile | `47` | `77` | **`100 / 100 / 100`** | **`1,204`** | **`54`** | **`0`** | `200.2` | `6` | **ALL MET** |
| `/` | Desktop | `89` | `99` | **`100 / 100 / 100`** | **`285`** | **`0`** | **`0`** | `200.2` | `6` | **ALL MET** |
| `/login` | Mobile | `71` | `90` | **`100 / 100 / 100`** | **`905`** | **`45`** | **`0`** | `155.9` | `8` | **ALL MET** |
| `/login` | Desktop | `93` | `99` | **`100 / 100 / 100`** | **`244`** | **`0`** | **`0`** | `155.9` | `8` | **ALL MET** |
| `/sign` | Mobile | `73` | `94` | **`93 / 93 / 94`** | `3,215` | **`38`** | **`0.0002`** | `182.4` | `4` | Score/TBT/CLS MET; LCP `3.21s` |
| `/sign` | Desktop | `93` | `100` | **`100 / 100 / 100`** | **`765`** | **`0`** | **`0`** | `182.4` | `4` | **ALL MET** |
| `/app` | Mobile | `66` | `75` | **`96 / 97 / 98`** | **`906`** | **`186`** | **`0`** | `349.1` | `16` | **ALL MET** |
| `/app` | Desktop | `88` | `98` | **`100 / 100 / 100`** | **`246`** | **`0`** | **`0.0079`** | `349.1` | `16` | **ALL MET** |
| `/app/agreements` | Mobile | `71` | `82` | `83 / 83 / 83` | `4,581` | **`112`** | **`0.0002`** | `255.9` | `12` | TBT/CLS MET; Score `83` / LCP `4.58s` |
| `/app/agreements` | Desktop | `93` | `100` | **`100 / 100 / 100`** | **`246`** | **`0`** | **`0.0006`** | `255.9` | `12` | **ALL MET** |
| `/app/new` | Mobile | `71` | `89` | **`91 / 91 / 99`** | `2,765` | **`55`** | **`0`** | `243.8` | `10` | Score/TBT/CLS MET; LCP `2.77s` |
| `/app/new` | Desktop | `93` | `100` | **`100 / 100 / 100`** | **`624`** | **`0`** | **`0.0019`** | `243.8` | `10` | **ALL MET** |
| `/app/agreements/:id` | Mobile | `68` | `81` | `83 / 83 / 84` | `4,478` | **`125`** | **`0.0001`** | `253.6` | **`12`** | TBT/CLS MET; Score `83` / LCP `4.48s` |
| `/app/agreements/:id` | Desktop | `91` | `99` | **`99 / 99 / 99`** | **`990`** | **`0`** | **`0`** | `253.6` | **`12`** | **ALL MET** |
| `/app/documents` | Mobile | `63` | `100` | **`84 / 100 / 100`** | **`906`** | **`65`** | **`0.0002`** | `253.5` | `12` | **ALL MET (median)** |
| `/app/documents` | Desktop | `92` | `98` | **`99 / 100 / 100`** | **`248`** | **`0`** | **`0`** | `253.5` | `12` | **ALL MET** |

---

## 2. Target Summary & Proposed Exceptions

- **Desktop `>= 95`:** **8/8 MET** (`99–100`, `7/8` hit **`100`**, `TBT = 0 ms` on every route).
- **Mobile TBT `<= 200 ms`:** **8/8 MET** (`38–186 ms`).
- **CLS `<= 0.1`:** **8/8 MET** (`0.0000–0.0079`; `/app/documents` mobile fixed `0.1800 → 0.0002`!).
- **Mobile Score `>= 90`:** **6/8 MET** (`/` `100`, `/login` `100`, `/sign` `93`, `/app` `97`, `/app/new` `91`, `/app/documents` `100`).
- **Temporary integration exceptions (owner-approved for RC-4 integration preparation; NOT permanent production acceptance — see [RC4_PERFORMANCE_EXCEPTION_REGISTER.md](./RC4_PERFORMANCE_EXCEPTION_REGISTER.md); no Wave 5 initiated):**
  - `/app/agreements` (`83`, LCP `4.58s`) & `/app/agreements/:id` (`83`, LCP `4.48s`) mobile under cold-cache 4× CPU + Slow 4G: LCP elements are real DB-backed rows/titles (`Allsafe Cybersecurity - EMPLOYMENT OFFER`, `Stark Industries - SALES AGREEMENT`) rendered after `ssr: false` client mount + lazy `Shell` + authenticated API GET.
  - `/sign` mobile LCP `3.21s` (tokenless state; Score `93`, TBT `38 ms`) and `/app/new` mobile LCP `2.77s` (Score `91`, TBT `55 ms`).
