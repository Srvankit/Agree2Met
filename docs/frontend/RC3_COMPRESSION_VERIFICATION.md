# Agree2Met RC-3 Wave 1 — Production HTTP Compression Verification

**Branch:** `perf/rc3-wave1`  
**Server:** `client/server-prod.mjs` + `client/server-prod-utils.mjs` + `client/scripts/precompress-assets.mjs`  
**New Runtime Dependencies:** **`0`** (uses built-in Node.js `node:zlib` only)

---

## 1. Architecture & Design Decisions

- **Build-time precompression (`npm --prefix client run build`):** Runs `vite build && node scripts/precompress-assets.mjs` to emit `.br` (quality `6`) and `.gz` (level `9`) sidecars strictly for eligible text/code assets (`>= 1024` bytes) in `dist/client/` when strictly smaller than raw.
- **Measured precompression output:** **`60` eligible static assets precompressed** — `3,437.0 kB` raw → **`1,014.5 kB` gzip (-70.5%)** / **`943.5 kB` brotli (-72.5%)**.
- **Runtime negotiation (`negotiateEncoding`):** RFC 9110 `Accept-Encoding` parser supporting `br`, `gzip`, `identity`, `*`, and `q=` quality values (including `q=0` explicit opt-out).
- **Dynamic SSR scripts (`/_ssr-script/<sha256>.js`):** Compressed on demand with a bounded LRU-like cache (`DEFAULT_MAX_SSR_SCRIPTS * 2`).
- **Docker compatibility:** `docker/Dockerfile.client` line 60 copies the entire `/app/client/dist` directory, so `.br`/`.gz` sidecars are included automatically with zero changes to Phase 12C or `Dockerfile.client`.
- **BREACH/CRIME side-channel protection:** Dynamic **SSR HTML responses are intentionally left uncompressed** (`Content-Encoding` omitted).
- **Already-compressed binaries excluded:** `.woff2`, `.woff`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.ico`, `.wasm` are never compressed and do not receive `Vary: Accept-Encoding`.
- **No double compression:** Direct requests ending in `.br`/`.gz` are never re-compressed.

---

## 2. Live HTTP Header & Round-Trip Verification (`verify_compression_live.mjs`)

Probed against live `node client/server-prod.mjs` (`http://127.0.0.1:3101`):

| Check | Status | `Content-Encoding` | `Vary` | `Cache-Control` | `nosniff` | Raw Bytes | Wire Bytes | Delta | Exact Byte Match |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `index-*.js` (`br, gzip`) | `200` | `br` | `Accept-Encoding` | `public, max-age=31536000, immutable` | `nosniff` | `427,327` | **`120,904`** | **-71.7%** | `true` (`CL` match: `true`) |
| `index-*.js` (`gzip`) | `200` | `gzip` | `Accept-Encoding` | `public, max-age=31536000, immutable` | `nosniff` | `427,327` | **`129,086`** | **-69.8%** | `true` (`CL` match: `true`) |
| `index-*.js` (`br;q=0, gzip;q=0, identity`) | `200` | *(none)* | `Accept-Encoding` | `public, max-age=31536000, immutable` | `nosniff` | `427,327` | `427,327` | `0%` | `true` |
| `index-*.js` (`br;q=0.5, gzip;q=0.9`) | `200` | `gzip` | `Accept-Encoding` | — | — | `427,327` | `129,086` | **-69.8%** | `true` |
| `HEAD index-*.js` (`br`) | `200` | `br` | — | — | — | — | `0` body (`CL: 120904`) | — | `true` |
| `styles-*.css` (`br, gzip`) | `200` | `br` | `Accept-Encoding` | — | — | `149,102` | **`31,679`** | **-78.8%** | `true` |
| `*.woff2` (`br, gzip`) | `200` | *(none)* | *(none)* | — | — | `25,960` | `25,960` | `0%` | `true` |
| `/` SSR HTML (`br, gzip`) | `200` | *(none)* | — | — | — | `94,906` | `94,906` | `0%` (BREACH guard) | externalized script: `true` |
| `/_ssr-script/<sha256>.js` (`613 B`) | `200` | *(none `< 1024 B`)* | `Accept-Encoding` | `public, max-age=31536000, immutable` | `nosniff` | `613` | `613` | `0%` | `true` |
| Traversal `/assets/../../package.json` | `404` | — | — | — | — | — | — | — | blocked |

---

## 3. Automated Regression Coverage

- [server-prod-compression.test.ts](file:///c:/Users/AnkitAccess/Agree2Met/client/src/test/server-prod-compression.test.ts) — **`4/4` PASS** (`25ms`) covering RFC 9110 negotiation, binary exclusions, `< 1024 B` threshold, Brotli/Gzip round-trip byte identity, sidecar resolution, and path-traversal rejection.
- [server-prod-csp.test.ts](file:///c:/Users/AnkitAccess/Agree2Met/client/src/test/server-prod-csp.test.ts) — PASS (strict CSP script externalization intact without `'unsafe-inline'`).
- [vite-security.test.ts](file:///c:/Users/AnkitAccess/Agree2Met/client/src/test/vite-security.test.ts) — **`5/5` PASS** (`1,755ms`).
- `node ops/verify-client-prod-bundle.mjs client/dist` — **`EXIT=0`** (`263` JS files, `VITE_APP_MODE=real`, `0` demo/mock keys).
