# Agree2Met RC-3 Wave 2 — SSR Cold-Start & Script Delivery Report

**Branch:** `perf/rc3-wave2`  
**Server:** `client/server-prod.mjs` + `client/server-prod-utils.mjs`

---

## 1. SSR Cold-Start Investigation (`measure_ssr_cold.mjs`)

Three fresh Node.js processes spawned sequentially against the production build (`PORT=3111..3113`, `NODE_ENV=production`):

| Run | Process Boot (`listening`) | `/healthz` | First `GET /` (cold) | Warm `GET /` (5 requests) |
| --- | --- | --- | --- | --- |
| Run 1 *(cold OS page cache)* | `186.9 ms` | `50.1 ms` | **`4,871.2 ms`** | `13.3, 10.5, 9.2, 8.8, 9.1 ms` |
| Run 2 *(warm OS page cache)* | `82.2 ms` | `5.8 ms` | `356.9 ms` | `12.7, 10.7, 8.7, 8.5, 7.8 ms` |
| Run 3 *(warm OS page cache)* | `85.5 ms` | `5.8 ms` | `367.1 ms` | `11.8, 9.3, 8.7, 8.5, 8.3 ms` |

### Confirmed Root Cause
- The earlier `~4.9–9.6 s` Run-1 TTFB spike was **OS cold page-cache loading of disk modules + first-request lazy TanStack Start SSR route initialization**, NOT Node process startup (`82–86 ms`) or `/healthz` (`5.8 ms`).
- No artificial warm-up endpoint hack was added; `/healthz` remains strictly honest and lightweight.

---

## 2. CSP-Safe HTTP `Link` Preload Header for Externalized SSR Scripts

- Added `buildSsrScriptPreloadHeader(html, maxPreloads = 4)` in [server-prod-utils.mjs](file:///c:/Users/AnkitAccess/Agree2Met/client/server-prod-utils.mjs) and wired it into [server-prod.mjs](file:///c:/Users/AnkitAccess/Agree2Met/client/server-prod.mjs).
- Live verified response on `GET /`:
  - `status: 200`
  - `Content-Encoding: none` (**SSR HTML strictly uncompressed — BREACH mitigation intact**)
  - `link: </_ssr-script/cc530bf8...js>; rel=preload; as=script, </_ssr-script/6ac4f18e...js>; rel=preload; as=script, </_ssr-script/44491343...js>; rel=preload; as=script`
- Security invariants preserved:
  - Strict CSP (`script-src 'self'`, zero `'unsafe-inline'`, zero `'unsafe-eval'`).
  - Zero public caching headers added to SSR HTML responses.
  - Preloaded script URLs are deduplicated and capped at `4`.
  - Unit regression coverage added in [server-prod-csp.test.ts](file:///c:/Users/AnkitAccess/Agree2Met/client/src/test/server-prod-csp.test.ts).
