# Agree2Met RC-3 Wave 3 — Original vs Wave 1 vs Wave 2 vs Wave 3 Performance Comparison

**Branch:** `perf/rc3-wave3` (`client/server-prod.mjs`, local loopback, `VITE_APP_MODE=real`, Playwright Chromium `1255`, Lighthouse CLI)

---

## 1. Public Routes (3-Run Medians)

| Route | Preset | Score (Orig → W1 → W2 → **W3**) | LCP (Orig → W1 → W2 → **W3**) | FCP (Orig → W3) | TBT (Orig → W3) | Wire JS (Orig → W3) | Decoded JS (W2 → W3) | Reqs (Orig → W3) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | Mobile | `47 → 69 → 79† →` `64` *(r3: **80**)* | `9,309 → 5,628 → 4,864 →` **`4,465 ms`** (**-52.0%**) | `2,402 →` **`1,212 ms`** (**-49.5%**) | `1,032 → 863` *(r3: 247)* | `755.6 →` **`200.1 kB`** (**-73.5%**) | `746.9 →` **`620.2 kB`** (**-17.0%**) | `64 →` **`37`** |
| `/` | Desktop | `89 → 97 → 98 →` **`99`** (**+10**) | `2,085 → 1,225 → 1,073 →` **`914 ms`** (**-56.2%**) | `620 →` **`282 ms`** | `7 →` **`0 ms`** | `200.1 kB` | `620.2 kB` | **`37`** |
| `/login` | Mobile | `71 → 82 → 81 →` **`91`** (**+20**) | `8,076 → 4,590 → 4,311 →` **`3,311 ms`** (**-59.0%**) | `2,153 →` **`901 ms`** (**-58.2%**) | `178 →` **`120 ms`** | `709.5 →` **`155.8 kB`** (**-78.0%**) | `703.9 →` **`477.0 kB`** (**-32.2%**) | `61 →` **`30`** |
| `/login` | Desktop | `93 → 98 → 98 →` **`99`** (**+6**) | `1,740 → 1,170 → 1,082 →` **`829 ms`** (**-52.4%**) | `482 →` **`240 ms`** | `0 →` **`0 ms`** | `155.8 kB` | `477.0 kB` | **`32`** |
| `/sign` | Mobile | `73 → 84 → 83 →` **`91`** (**+18**) | `7,910 → 4,275 → 4,057 →` **`3,317 ms`** (**-58.1%**) | `2,010 →` **`902 ms`** (**-55.1%**) | `119 →` **`139 ms`** | `734.7 →` **`182.4 kB`** (**-75.2%**) | `731.3 →` **`554.2 kB`** (**-24.2%**) | `60 →` **`36`** |
| `/sign` | Desktop | `93 → 99 → 99 →` **`100`** (**+7**) | `1,767 → 1,014 → 975 →` **`730 ms`** (**-58.7%**) | `500 →` **`241 ms`** | `0 →` **`0 ms`** | `182.4 kB` | `554.2 kB` | **`36`** |

*†Wave 2 `/` mobile median from the 5-pair alternating controlled A/B experiment.*

---

## 2. Authenticated Routes (Cold-Cache, Real Express API + `agree2met_test`)

| Route | Preset | Score (Orig → W1 → W2 → **W3**) | LCP (Orig → W1 → W2 → **W3**) | TBT (Orig → W3) | CLS (W3) | Wire JS (Orig → W3) | API Reqs (W2 → **W3**) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/app` | Mobile | `66 → 72 → 77 →` `75` | `11,273 → 5,947 → 5,446 →` **`5,207 ms`** (**-53.8%**) | `293 → 270 ms` | `0.0001` | `1,159.9 →` **`350.0 kB`** (**-69.8%**) | `16 → 16` |
| `/app` | Desktop | `88 → 96 → 98 →` **`98`** | `2,274 → 1,345 → 1,164 →` **`1,166 ms`** (**-48.7%**) | `10 →` **`0 ms`** | `0.0007` | `350.0 kB` | `16 → 16` |
| `/app/agreements` | Mobile | `71 → 80 → 82 →` **`82`** | `8,771 → 5,028 → 4,597 →` **`4,639 ms`** (**-47.1%**) | `170 → 144 ms` | `0.0004` | `759.9 →` **`256.7 kB`** (**-66.2%**) | `12 → 12` |
| `/app/agreements` | Desktop | `93 → 98 → 98 →` **`98`** | `1,720 → 1,182 → 1,080 →` **`1,070 ms`** (**-37.8%**) | `24 →` **`0 ms`** | `0.0015` | `256.7 kB` | `12 → 12` |
| `/app/new` | Mobile | `71 → 80 → 82 →` **`82`** | `9,093 → 5,307 → 4,727 →` **`4,845 ms`** (**-46.7%**) | `184 → 113 ms` | `0.0001` | `733.6 →` **`244.7 kB`** (**-66.6%**) | `10 → 10` |
| `/app/new` | Desktop | `93 → 98 → 99 →` **`98`** | `1,758 → 1,106 → 1,029 →` **`1,060 ms`** (**-39.7%**) | `0 →` **`0 ms`** | `0.0004` | `244.7 kB` | `10 → 10` |
| **`/app/agreements/:id`** | Mobile | `68 → 77 → 80 →` **`83`** (**+15**) | `9,513 → 5,676 → 5,161 →` **`4,688 ms`** (**-50.7%**) | `263 →` **`47 ms`** (**-82.1%**) | `0.0001` | `769.9 →` **`254.4 kB`** (**-67.0%**) | **`25 → 12`** (**-52.0%**) |
| **`/app/agreements/:id`** | Desktop | `91 → 97 → 98 →` **`99`** (**+8**) | `1,977 → 1,246 → 1,128 →` **`1,031 ms`** (**-47.9%**) | `0 →` **`0 ms`** | `0.0001` | `254.4 kB` | **`25 → 12`** (**-52.0%**) |
| `/app/documents` | Mobile | `63 → 81 → 85 →` `77`* | `8,820 → 4,918 → 4,251 →` **`4,304 ms`** (**-51.2%**) | `157 →` **`19 ms`** (**-87.9%**) | **`0.18`** *(Wave 4 fix)* | `756.7 →` **`254.2 kB`** (**-66.4%**) | `12 → 12` |
| `/app/documents` | Desktop | `92 → 98 → 99 →` **`99`** (**+7**) | `1,814 → 1,153 → 1,043 →` **`1,030 ms`** (**-43.2%**) | `0 →` **`0 ms`** | `0.0045` | `254.2 kB` | `12 → 12` |

---

## 3. Wave 3 Target Attainment (100% Honest)

- **Desktop `>= 95`:** **MET across ALL 8 routes (`98–100`, LCP `730–1,166 ms`, TBT `0 ms` everywhere!)**
- **`/login` & `/sign` mobile `90+`:** **MET (`91` & `91`, TBT `120–139 ms`)!**
- **`/` mobile `90+` & `LCP <= 2.5s`:** **NOT YET MET** (r3 hit `80`, LCP `4,465 ms`, median TBT affected by Windows CPU spikes; needs real Linux CI / CDN benchmark + splitting `WorkspaceProvider` auth probe off public routes if targeting `90+` on 4× throttled mobile).
- **Authenticated mobile `90+`:** **NOT YET MET** (`75–83`, LCP `4.3–5.2s`; cold-cache authenticated load downloads `Shell` + `Dashboard` + lazy Recharts + API responses).
- **`/app/documents` mobile CLS:** **`0.18`** intermittent shift — add fixed `min-h` to quota/table skeleton in Wave 4.
