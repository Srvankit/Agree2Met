# Agree2Met RC-3 — Optimization Plan (Measured Bottlenecks Only)

**Status:** **Waves 1–4 COMPLETED (`perf/rc3-wave4`) — RC-3 Final Acceptance: CONDITIONAL PASS** (pending Linux CI benchmark/visual baselines & owner approval on mobile cold-cache exceptions).  
**Wave 4 Results:** [RC3_WAVE4_PERFORMANCE_COMPARISON.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_WAVE4_PERFORMANCE_COMPARISON.md) & [RC3_FINAL_ACCEPTANCE_REPORT.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_FINAL_ACCEPTANCE_REPORT.md) — `/app/documents` mobile CLS **`0.1800 → 0.0004` (Score `100`!)**, `/` mobile fonts **`3 → 2` (`-21.5 kB`)** & median TBT **`863 → 294 ms` (`r3: 150 ms`)**, `/sign` desk **`100` (`3/3`)** / mob **`94`**, `/app/agreements` & `/app/new` desk **`100`**, ALL 8 desktop routes **`98–100`**, ALL CLS **`0.0000–0.0018`**, deterministic budgets PASS.  
**Wave 3 Results:** [RC3_WAVE3_COMPLETION_REPORT.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_WAVE3_COMPLETION_REPORT.md) — closed & verified at **`7335f39`** (`52/52` backend, `34/34` client, `91/91` effective Playwright, `/app/agreements/:id` API calls **`25 → 12` (-52.0%)**).  
**Wave 2 Results:** [RC3_WAVE2_FINAL_ACCEPTANCE_REPORT.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_WAVE2_FINAL_ACCEPTANCE_REPORT.md) — `91/91` effective Playwright, `0` axe / `0` layout issues across `169` scans & `260` checks, beat Wave 1 on every A/B median.  
**Wave 1 Results:** [RC3_WAVE1_PERFORMANCE_COMPARISON.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_WAVE1_PERFORMANCE_COMPARISON.md) — `/` mobile **`47 → 69`**, `/` desktop **`89 → 97`**, `/app` mobile **`66 → 72`**, `/app/documents` mobile **`63 → 81` (`CLS 0.18 → 0`)**.  
**Baseline:** [RC3_PERFORMANCE_BASELINE.md](file:///c:/Users/AnkitAccess/Agree2Met/docs/frontend/RC3_PERFORMANCE_BASELINE.md) (`/` mobile score **`47`**, LCP **`9,309 ms`**, TBT **`1,032 ms`**, `64` requests, `1,169.1 kB` uncompressed).

---

## Top 10 Measured Performance Bottlenecks (Ranked)

| Rank | Bottleneck (Measured Evidence) | Expected Impact | Complexity | Regression Risk | Security Implications |
| --- | --- | --- | --- | --- | --- |
| **1** | **Zero HTTP compression in `client/server-prod.mjs`** (`755.6 kB` JS + `170.9 kB` CSS served raw; `br` reduces JS `-71.7%` and CSS `-78.8%`, saving `~680 kB` on `/` alone) | **Very High** (`-3 to -4s` mobile LCP, `+25–35` mobile Lighthouse score) | Low (`zlib` Brotli/Gzip with `Vary: Accept-Encoding` or reverse-proxy compression) | Low | Set `Vary: Accept-Encoding`; avoid compressing authenticated HTML if BREACH risk applies (prefer compressing immutable `/assets/*` and `/_ssr-script/*` first). |
| **2** | **Eager root bundle pulls workspace/UI shell onto public routes** (`__root.tsx` imports `Shell`, `WorkspaceProvider`, `Button`, `pages.module.css`; `293–327 kB` unused JS & `67 kB` unused CSS on `/`, `/login`, `/sign`) | **Very High** (`-200 to -300 kB` raw JS & `-1s` parse/compile on mobile) | Medium (split `_authenticated` layout route for `WorkspaceProvider` & `Shell`) | Medium (verify auth redirects, theme toggle, SSR hydration) | Must preserve `RequireAuth` gate and session scrubbing in real mode. |
| **3** | **50–53 separate JS `<script>` requests per initial route load** (`60–65` total requests on `/`, `/login`, `/sign`) | **High** (eliminates request queue & waterfall overhead on high-latency mobile links) | Low–Medium (`vite.config.ts` manual vendor chunks for `react`, `@tanstack`, `@radix-ui`) | Low–Medium | None; keeps hashed immutable `/assets/*` URLs and CSP intact. |
| **4** | **Eager `recharts` (`424.2 kB` raw / `99.4 kB` br) inside Dashboard & Analytics** (`CategoryVolumeChart-BUvcx1c8.js`) | **High** on `/app` & `/app/analytics` (`-100 kB` br initial Dashboard load) | Low (`React.lazy` + `<Suspense>` around chart components with existing skeleton) | Low | None. |
| **5** | **Eager multi-family `@fontsource` loading on `/` (`5` files, `129.5 kB`) & `34` legacy `.woff` files (`462.3 kB` in `dist/`)** | **Medium–High** (drops `~82 kB` non-UI fonts from `/` first paint; reduces CLS `0.0614 → ~0`) | Low (lazy-load `Source Serif 4` on document/signing views; evaluate variable mono or defer `JetBrains Mono`; strip `.woff` fallback for modern browsers) | Low (check fallback metrics & CLS) | None (100% self-hosted, zero external Google Fonts CSP changes). |
| **6** | **Render-blocking CSS (`170.9 kB` raw; `844–1,276 ms` est. Lighthouse savings; `67 kB` unused)** | **Medium** (improves FCP & LCP across all routes) | Medium (remove legacy `pages.module.css` from `__root.tsx`; move to route-scoped imports) | Low–Medium (check legacy pages still styled) | None. |
| **7** | **Cold-start SSR TTFB spike (`9,646 ms` run 1 vs `11–27 ms` warm)** in `client/server-prod.mjs` | **Medium** (eliminates slow first request after container deploy) | Low (warm-up health probe against `/` during readiness check or pre-import route chunks) | Low | Health endpoint must stay lightweight and unauthenticated. |
| **8** | **`client/server-prod.mjs` CSP externalization round-trip (`/_ssr-script/<sha256>.js`)** | **Low–Medium** (avoid extra serial script fetch latency before hydration) | Low (`Link: <...>; rel=preload; as=script` header) | Low | **Preserve strict CSP** — do NOT re-inline scripts or add `'unsafe-inline'`. |
| **9** | **Non-asset static files cached only `max-age=300` & unoptimized `client/package.json` runtime dependencies** (`embla-carousel-react`, `react-day-picker`, `vaul`, etc. already stripped in Docker `prod-deps`, verify zero accidental imports in `src/`) | **Low** (repeat-visit speed & build-time cleanliness) | Low (audit unused imports & `vite-tsconfig-paths` → native Vite 8 `resolve.tsconfigPaths`) | Low | Smaller attack surface when unused deps are removed cleanly. |
| **10** | **Remaining `MetricCard.tsx` nested `<button>` inside `<Link>` + `16px` `<summary>` targets + duplicate desktop Dashboard `+ New Agreement` CTA** | **UX / Accessibility** (zero perf regression, cleaner DOM & SC 2.5.8 compliance) | Low | Low | None. |

---

## Recommended RC-3 Phased Execution Order

1. **Wave 1 (Low risk, highest immediate ROI):**
   - Enable Brotli/Gzip compression in `client/server-prod.mjs` for static `/assets/*` and `/_ssr-script/*` (with `Vary: Accept-Encoding`, keeping HTML compression decision explicit for BREACH hygiene) + `preload` header for externalized SSR scripts.
   - Lazy-load `recharts` chart components in `Dashboard.tsx` and `Analytics.tsx`.
   - Fix `MetricCard.tsx` nested `<button>` inside `<Link>`, `ActivityTrendChart.tsx` / `StatusDistributionChart.tsx` `<summary>` `min-h-6`, and remove duplicate desktop Dashboard CTA.
2. **Wave 2 (Bundling & Fonts):**
   - Add conservative `build.rollupOptions.output.manualChunks` in `client/vite.config.ts` to cut initial script requests from `50+` down to `~8–12`.
   - Migrate `vite-tsconfig-paths` to Vite 8 native `resolve.tsconfigPaths: true`.
   - Scope `Source Serif 4` and `JetBrains Mono` CSS imports so `/` loads only `Inter Variable` above the fold (`-82 kB` on landing).
3. **Wave 3 (Route Splitting):**
   - Move `WorkspaceProvider`, `Shell`, and `pages.module.css` out of `__root.tsx` into the authenticated `/app` layout so public routes (`/`, `/login`, `/sign`) avoid loading workspace code and CSS.
4. **Wave 4 (Re-measure & Gate):**
   - Re-run the exact same 3-run mobile/desktop Lighthouse benchmark (plus authenticated routes once Docker is running) and full `server` + `client` + Playwright regression suites.
   - Confirm strict CSP tests (`server-prod-csp.test.ts`, `vite-security.test.ts`) stay green.
   - Target mobile Lighthouse on `/`: **`>= 85`**, LCP **`<= 2.5s`**, TBT **`<= 200 ms`**, CLS **`< 0.05`**.

---

## Explicit Non-Changes

- `pdfjs-dist` (`434.5 kB`) is **already** dynamically imported (`DocumentPreviewDialog.tsx:73`) — keep as-is.
- CSP externalization of inline SSR scripts is a **security invariant** — never weaken it for benchmark points.
- No Docker production image builds or Phase 12C work in this plan.
