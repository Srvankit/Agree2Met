# Agree2Met RC-3 — Production-Build Performance Baseline

**Branch:** `test/rc2-integrated-acceptance` (built in `VITE_APP_MODE=real`, **no optimizations applied**)  
**Server under test:** `node client/server-prod.mjs` (`http://127.0.0.1:3100`, `NODE_ENV=production`, **zero compression enabled — verbatim repo behavior**)  
**Browser:** Playwright Chromium `1255` (`chrome-win64/chrome.exe`) via Lighthouse CLI (`--only-categories=performance`)  
**Methodology:** 3 sequential comparable runs per route × preset (`mobile` default throttling, `desktop` preset). **Median** reported below.  
**Environment caveat:** Local Windows loopback server (`TTFB` reflects loopback SSR latency, not real WAN/TLS/CDN). Compression was **not** altered for baseline integrity.

---

## 1. Public Route Lighthouse Medians (`client/server-prod.mjs`, 3 Runs Each)

| Route | Preset | Median Score (Runs) | FCP | LCP | TBT | CLS | TTFB (warm) | JS Transfer (Raw) | JS Bootup | CSS Transfer (Raw) | Fonts (Req / KB) | Reqs | Total Transfer | Long Tasks |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | **Mobile** | **47** (33 / 47 / 64) | `2,402 ms` | **`9,309 ms`** | **`1,032 ms`** | `0.0614` | `27 ms` *(run 1 cold: `9,646 ms`)* | **`755.6 kB`** | `895 ms` | **`170.9 kB`** | `5` / `129.5 kB` | **`64`** | **`1,169.1 kB`** | **`11`** |
| `/` | **Desktop** | **89** (91 / 89 / 89) | `620 ms` | `2,085 ms` | `7 ms` | `0` | `11 ms` | `755.6 kB` | `145 ms` | `170.9 kB` | `5` / `129.5 kB` | `64` | `1,169.1 kB` | `2` |
| `/login` | **Mobile** | **71** (72 / 71 / 68) | `2,153 ms` | **`8,076 ms`** | `178 ms` | `0.0003` | `8 ms` | `709.5 kB` | `419 ms` | `170.9 kB` | `1` / `47.4 kB` | `61` | `963.4 kB` | `6` |
| `/login` | **Desktop** | **93** (93 / 93 / 91) | `482 ms` | `1,740 ms` | `0 ms` | `0.0001` | `5 ms` | `709.5 kB` | `115 ms` | `170.9 kB` | `5` / `130.9 kB` | `65` | `1,047.0 kB` | `0` |
| `/sign` | **Mobile** | **73** (73 / 72 / 73) | `2,010 ms` | **`7,910 ms`** | `119 ms` | `0.0006` | `4 ms` | `734.7 kB` | `371 ms` | `170.9 kB` | `1` / `47.4 kB` | `60` | `981.4 kB` | `5` |
| `/sign` | **Desktop** | **93** (93 / 93 / 95) | `500 ms` | `1,767 ms` | `0 ms` | `0.0001` | `4 ms` | `734.7 kB` | `88 ms` | `170.9 kB` | `1` / `47.4 kB` | `60` | `981.4 kB` | `0` |

> **LCP Element diagnostic note:** Lighthouse CLI JSON returned no legacy `largest-contentful-paint-element` node snippet in this version (`n/a`), though `lcp-breakdown-insight` and `render-blocking-insight` confirmed render-blocking CSS (`844–1,276 ms`) + uncompressed JS execution dominate mobile LCP.

### Authenticated Routes Status (Pending Docker Restart)
The 5 protected routes (`/app`, `/app/agreements`, `/app/new`, `/app/agreements/:id`, `/app/documents`) require PostgreSQL (`:5433`), Redis (`:6379`), S3 (`:9000`), and Express API (`:5000`). Because Docker Desktop stopped during the host server restart, **live authenticated Lighthouse timings are PENDING** — static production chunk sizes are measured below from the real-mode build.

---

## 2. Production Opportunity Audits (Lighthouse Mobile Run 2)

| Route | `unused-javascript` | `unused-css-rules` | `render-blocking-insight` |
| --- | --- | --- | --- |
| `/` | **`293.4 kB`** (`1,650 ms` est. savings) | `66.9 kB` (`300 ms`) | `844 ms` est. savings |
| `/login` | **`298.7 kB`** (`1,500 ms` est. savings) | `67.0 kB` (`300 ms`) | `1,276 ms` est. savings |
| `/sign` | **`326.5 kB`** (`1,650 ms` est. savings) | `67.0 kB` (`300 ms`) | `1,259 ms` est. savings |

---

## 3. Production Build Asset Inventory (`client/dist/client/assets/`)

### Totals: Raw vs Gzip vs Brotli
| Extension | Files | Raw | Gzip | Brotli (q=5) | Compression Ratio (br) |
| --- | --- | --- | --- | --- | --- |
| `.js` | `118` | `2,037.4 kB` | `614.2 kB` | `576.0 kB` | **-71.7%** |
| `.woff2` | `39` | `583.0 kB` | `583.9 kB` | `583.0 kB` | pre-compressed |
| `.woff` *(legacy)* | `34` | `462.3 kB` | `461.4 kB` | `460.1 kB` | pre-compressed |
| `.css` | `2` | `170.4 kB` | `38.9 kB` | `36.1 kB` | **-78.8%** |

### Top JS Chunks (Raw / Gzip / Brotli)
| Chunk | Raw | Gzip | Brotli | Loaded On |
| --- | --- | --- | --- | --- |
| `pdf-73MM3r-P.js` (`pdfjs-dist`) | `434.5 kB` | `129.4 kB` | `120.4 kB` | Lazy (`DocumentPreviewDialog.tsx:73`) |
| `CategoryVolumeChart-BUvcx1c8.js` (`recharts`) | `424.2 kB` | `109.5 kB` | `99.4 kB` | **Eager on `/app` & `/app/analytics`** |
| `index-BGvcEyGa.js` (app entry) | `417.4 kB` | `126.3 kB` | `119.2 kB` | **Eager on EVERY route** |
| `app.agreements._id-BlmxoJw9.js` | `62.6 kB` | `17.3 kB` | `16.6 kB` | Route `/app/agreements/$id` |
| `link-D9cHPoDN.js` | `62.0 kB` | `22.0 kB` | `21.6 kB` | **Eager on EVERY route** |
| `Landing-CqOmxq7Q.js` | `54.2 kB` | `14.0 kB` | `13.4 kB` | Route `/` |
| `Signing-DbRrwNCC.js` | `43.2 kB` | `11.5 kB` | `11.1 kB` | Route `/sign` |
| `app.new-Cxe1TJSG.js` | `34.5 kB` | `10.4 kB` | `9.9 kB` | Route `/app/new` |
| `button-BQGjxOy0.js` | `33.7 kB` | `11.1 kB` | `10.5 kB` | **Eager on EVERY route** |
| `Agreements-CvPhiFJd.js` | `33.0 kB` | `9.8 kB` | `9.4 kB` | Route `/app/agreements` |
| `Documents-BRhjaHXC.js` | `31.7 kB` | `8.6 kB` | `8.3 kB` | Route `/app/documents` |
| `Dashboard-B6BlzezO.js` | `30.6 kB` | `7.6 kB` | `7.3 kB` | Route `/app` |

### Fonts Loaded on Initial Public Routes
- **`/` (5 files, `129.5 kB`):** `inter-latin-wght-normal` (`47.4 kB`), `jetbrains-mono-latin-500` (`21.6 kB`), `jetbrains-mono-latin-400` (`20.9 kB`), `source-serif-4-latin-400-italic` (`19.9 kB`), `source-serif-4-latin-400-normal` (`19.8 kB`).
- **`/login` mobile & `/sign` (1 file, `47.4 kB`):** `inter-latin-wght-normal` only.

### Initial Script Requests Count
- `/`: `51` `<script>` requests (`64` total requests)
- `/login`: `50` `<script>` requests (`61` mobile / `65` desktop total requests)
- `/sign`: `53` `<script>` requests (`60` total requests)

### CSS Composition (`170.4 kB` raw / `36.1 kB` br)
- `styles-r0xRaxeT.css`: `145.4 kB` raw (`33.7 kB` gz / `31.1 kB` br) — Tailwind v4 + all `@fontsource` `@font-face` rules (Cyrillic, Greek, Vietnamese, Latin-ext, Latin × 3 families).
- `index-ZI800_Wr.css`: `25.0 kB` raw (`5.2 kB` gz / `5.0 kB` br) — legacy `pages.module.css` bundled eagerly via `__root.tsx`.

---

## 4. Reproducible Command

```powershell
node C:/Users/AnkitAccess/.gemini/antigravity/brain/4f5d45b0-50a8-46d1-a3eb-32552acb98e3/scratch/run_lh_baseline.mjs
```
(Starts `client/server-prod.mjs` on `127.0.0.1:3100`, runs 3× mobile + 3× desktop Lighthouse per route against Playwright Chromium, prints exact medians, and shuts down cleanly.)
