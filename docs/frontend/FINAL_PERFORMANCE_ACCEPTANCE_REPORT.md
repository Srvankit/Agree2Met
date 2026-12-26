# Agree2Met Frontend 2.0 — Final Performance Acceptance Report (UI Phase 10)

> **Overall Performance Verdict:** **FAIL / CONDITIONAL**  
> **Why:** Real desktop Lighthouse runs against the production build (`vite preview` on `http://localhost:4173`) scored **`47` / `68` / `73`**, below the **`≥ 90`** Performance target due to simulated-throttling **`LCP` of `4.3–5.8 s`** and **`TBT` of `540 ms`** on `/`. However, **`CLS` (`0–0.003`)**, **Accessibility (`98–100`)**, **Best Practices (`96`)**, and **Public SEO (`100`)** all **PASS**.

---

## 1. Test Environment & Methodology

- **Build:** `VITE_APP_MODE=real NODE_ENV=production npm --prefix client run build` (`Vite v8.1.7`, `2,551` transformed modules, `1.82s` build time).
- **Server:** Local `vite preview --port 4173 --strictPort` (serves uncompressed/no-Brotli static assets from `client/dist/client/` on loopback IPv6 `localhost`).
- **Tooling:** `lighthouse` + `chrome-launcher` using Playwright's headless Chromium (`chrome-win64/chrome.exe`), desktop form factor (`1440×900`, `deviceScaleFactor: 1`), `throttlingMethod: 'simulate'`.
- **Important caveats:**
  - Simulated Lighthouse throttling applies conservative CPU/network modeling and is **lab data, not CrUX / real-user field data**.
  - Field **INP** is unavailable in lab runs; `TBT` is reported as the lab proxy.
  - `vite preview` does not apply production Nginx Brotli/gzip compression or immutable `Cache-Control` headers.
  - Authenticated `/app/*` routes could not be audited by Lighthouse against the live server because `:5000` runs `mode: "invite-only"` without owner-supplied dev credentials.

---

## 2. Real Lighthouse Results (Production Build on `http://localhost:4173`)

| Route | Performance *(target ≥ 90)* | Accessibility *(target ≥ 95)* | Best Practices *(target ≥ 95)* | SEO *(target ≥ 95 public)* | FCP | LCP *(target ≤ 2.5 s)* | CLS *(target ≤ 0.1)* | TBT | SI | Transfer |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` *(Landing)* | **47** *(MISS)* | **98** *(PASS)* | **96** *(PASS)* | **100** *(PASS)* | `1.5 s` | **5.8 s** *(MISS)* | **0.003** *(PASS)* | `540 ms` | `1.7 s` | `540.9 KB` |
| `/login` | **68** *(MISS)* | **100** *(PASS)* | **96** *(PASS)* | **100** *(PASS)* | `1.2 s` | **5.2 s** *(MISS)* | **0** *(PASS)* | `190 ms` | `1.2 s` | `454.1 KB` |
| `/sign/nonexistent-phase10-lh` | **73** *(MISS)* | **100** *(PASS)* | **96** *(PASS)* | `63` *(expected: `noindex, nofollow`)* | `1.1 s` | **4.3 s** *(MISS)* | **0** *(PASS)* | `160 ms` | `1.1 s` | `370.8 KB` |

> **Why SEO is `63` on `/sign/$token`:** Intentional security/privacy behavior from UI Phase 9 — `/sign` and `/sign/$token` emit `<meta name="robots" content="noindex, nofollow">` so secret signing links are never indexed by search engines. Public routes (`/` and `/login`) both score **`100`**.

---

## 3. Exact Production Bundle Sizes (`client/dist/client/assets/`, 193 Files)

### Totals
| Category | Total Raw | Total Gzipped | Notes |
|---|---:|---:|---|
| JavaScript *(all chunks incl. lazy)* | `2,036.0 KB` | `613.1 KB` | Not initial transfer — route & dialog split |
| CSS *(all stylesheets)* | `170.3 KB` | `38.9 KB` | Single token system (`styles-*.css`: `145.3 KB` raw / `33.7 KB` gz) |
| WOFF2 Self-Hosted Fonts | `582.7 KB` | — | `Inter Variable`, `Source Serif 4`, `JetBrains Mono` (zero external font CDN) |

### Largest Chunks & Loading Strategy
| Asset | Raw | Gzipped | Strategy |
|---|---:|---:|---|
| `pdf-73MM3r-P.js` | `434.5 KB` | `129.4 KB` | **Lazy** (loaded only when opening PDF preview) |
| `CategoryVolumeChart-DUZNkjwP.js` | `424.2 KB` | `109.5 KB` | **Lazy** (Recharts — Dashboard / Analytics only) |
| `index-CJWJBOvh.js` | `417.3 KB` | `126.3 KB` | **Eager** initial application bundle |
| `styles-Cu4yzHAH.css` | `145.3 KB` | `33.7 KB` | **Eager** global stylesheet |
| `inter-latin-ext-wght-normal-DO1Apj_S.woff2` | `83.1 KB` | — | Subset loaded only if latin-ext glyphs used |
| `app.agreements._id-ixBGAU-h.js` | `62.3 KB` | `17.1 KB` | Route-split (`/app/agreements/$id`) |
| `link-Bxf6kQe4.js` | `62.0 KB` | `22.0 KB` | Shared router/link chunk |
| `Landing-BUeY5-Sq.js` | `54.2 KB` | `14.0 KB` | Route-split (`/`) |
| `inter-latin-wght-normal-Dx4kXJAl.woff2` | `47.1 KB` | — | Primary UI font (latin subset) |
| `Signing-DiHxhXfX.js` | `43.2 KB` | `11.5 KB` | Route-split (`/sign`, `/sign/$token`) |
| `app.new-C5uhy3Jh.js` | `34.4 KB` | `10.3 KB` | Route-split (`/app/new`) |
| `button-CK5_fmXF.js` | `33.7 KB` | `11.1 KB` | Shared UI primitive chunk |
| `Agreements-BAAse52A.js` | `33.0 KB` | `9.7 KB` | Route-split (`/app/agreements`, `/app/archive`) |
| `Documents-Cd08qXp0.js` | `31.7 KB` | `8.6 KB` | Route-split (`/app/documents`) |
| `Dashboard-B-4WAFLE.js` | `30.6 KB` | `7.6 KB` | Route-split (`/app`) |

*(Note: Full JS total is not initial page load; `pdf.js` and Recharts remain strictly lazy-loaded. Build time `1.82s` is not browser load time.)*

---

## 4. Root Cause of Simulated-Throttling LCP / TBT Miss & Recommendations

1. **Large eager `index-*.js` (`417.3 KB` raw / `126.3 KB` gz):** React, TanStack Router/Query, and core shared dependencies parse & hydrate before the hero/login heading paints LCP under Lighthouse simulated throttling.
2. **Uncompressed local `vite preview` server:** Production Nginx serves Brotli/gzip + HTTP/2 + long-lived cache headers for hashed assets, which significantly reduces transfer bytes vs `540.9 KB` raw reported locally.
3. **Font & CSS critical path:** Preloading `inter-latin-wght-normal` (`47.1 KB`) and ensuring `font-display: swap` / removing unused WOFF legacy fallbacks will shorten first text paint.
4. **Heavy Landing showcase hydration (`TBT 540 ms`):** Deferring below-the-fold marketing interactive previews with lazy mounting/code-splitting will cut main-thread blocking on `/`.

### Recommended Follow-Up (Post-Acceptance Optimization Pass)
- Enable Brotli + gzip + immutable caching in production Nginx (and re-run Lighthouse against the real production container build).
- Split vendor chunks (`react`, `tanstack`, `radix`) and defer below-the-fold landing sections.
- Preload `inter-latin-wght-normal` WOFF2 in root document `<head>` and audit `@fontsource` legacy `.woff` assets.
- Re-benchmark authenticated routes (`/app`, `/app/agreements`, `/app/agreements/$id`) once disposable test credentials or CI `agree2met_test` Lighthouse runs are available.
