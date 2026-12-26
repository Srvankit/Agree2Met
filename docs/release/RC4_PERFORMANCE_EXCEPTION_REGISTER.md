# Agree2Met — RC-4 Temporary Performance Exception Register

**Status:** **Temporary Integration Exceptions Only** (owner-approved for RC-4 integration preparation; **NOT** permanent production performance acceptance).  
**Measured Revision:** `01777192d205445c66fc22b94c2c5f984ecb0fae`  
**Workflow Run:** [51835530407](https://github.com/Srvankit/Agree2Met/actions/runs/51835530407) (`ubuntu-latest`, Node 24, Playwright Chromium, Lighthouse `13.7.0`, `NODE_ENV=production` build, Brotli/Gzip + dynamic `Inter` preload, isolated `agree2met_test`, `AI_PROVIDER=fake`, `5` mobile + `3` desktop sequential cold-cache runs per route).  
**Application Source Equivalence:** Zero `client/src/` or `server/src/` edits occurred after `0177719` (only `e2e/a11y-responsive.spec.ts`, `.gitleaksignore`, and `docs/release/`).

---

## 1. Preserved Release Targets (Unchanged)

- Desktop Lighthouse: **`>= 95`** *(actual Linux CI: **8/8 MET, `99–100`**)*
- Mobile Lighthouse: **`>= 90`** *(actual Linux CI: **6/8 MET**)*
- Mobile LCP: **`<= 2,500 ms`** *(actual Linux CI: **4/8 MET**)*
- Mobile TBT: **`<= 200 ms`** *(actual Linux CI: **8/8 MET, `38–186 ms`**)*
- CLS: **`<= 0.1`** *(actual Linux CI: **8/8 MET, `0.0000–0.0079`**)*
- Deterministic budgets: unchanged (`client/scripts/check-perf-budgets.mjs`).

---

## 2. Approved Temporary Integration Exceptions

| Route | Mobile Score (`min / med / max`) | Median LCP ms (`min / max`) | Desktop Score | Mobile TBT | CLS (Max) | Root Bottleneck & User Impact | Staging Verification & Re-Optimization Trigger |
| --- | :---: | :---: | :---: | :---: | :---: | --- | --- |
| **`/sign`** | `93 / 93 / 94` | `3,215` (`3,108 / 3,219`) | `100` | `38 ms` | `0.0002` | Tokenless `"Link unavailable"` state waits for JS mount on 4× CPU + Slow 4G (`FCP` fast, zero interactivity lag). | Benchmark real tokenized `/sign#<token>` on staging HTTPS + CDN; revisit if real-world CrUX p75 LCP `> 2.5s`. |
| **`/app/new`** | `91 / 91 / 99` | `2,765` (`1,533 / 2,808`) | `100` | `55 ms` | `0` | Authenticated `ssr: false` 6-step builder + live preview (`Source Serif 4` font + `Shell`). | Measure warm-cache & real-network LCP on staging; optimize if CrUX p75 LCP `> 2.5s`. |
| **`/app/agreements`** | `83 / 83 / 83` | `4,581` (`4,569 / 4,599`) | `100` | `112 ms` | `0.0002` | LCP element is live DB row (`Allsafe Cybersecurity - EMPLOYMENT OFFER`) painted after `ssr: false` mount + lazy `Shell` + `GET /agreements`. | Measure with same-origin reverse proxy (eliminates `OPTIONS` CORS preflights!) on staging; revisit if p75 LCP `> 3.0s`. |
| **`/app/agreements/:id`** | `83 / 83 / 84` | `4,478` (`4,429 / 4,498`) | `99` | `125 ms` | `0.0001` | LCP element is live agreement title (`Stark Industries - SALES AGREEMENT`) painted after `GET /agreements/:id` (`12` total reqs, down from `25`). | Measure with same-origin proxy on staging (drops `12 → 6` reqs!); revisit if p75 LCP `> 3.0s`. |

*Note: All **64** raw measurements from run `51835530407` are retained in GitHub Actions artifact `linux-lighthouse-rc4` (`retention-days: 30`). No Wave 5 initiated.*
