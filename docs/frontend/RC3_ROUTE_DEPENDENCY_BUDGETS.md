# Agree2Met RC-3 Wave 3 — Route Dependency Budgets

**Branch:** `perf/rc3-wave3` (`VITE_APP_MODE=real`, Brotli precompressed)

| Route | Type | Wire JS Budget | Actual Wave 3 Wire JS | Decoded JS | CSS Wire | Fonts | Total Reqs | API Reqs | Forbidden Eager Deps |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | Public | `<= 220 kB` | **`200.1 kB`** | `620.2 kB` | `17.4 kB` | `3` / `89.8 kB` | `37` | `1` (`/auth/me`) | `AppShell`, `recharts`, `pdfjs-dist`, `Source Serif 4` |
| `/login` | Public | `<= 180 kB` | **`155.8 kB`** | `477.0 kB` | `17.4 kB` | `1` / `47.4 kB` | `30` | `1` (`/auth/me`) | `AppShell`, `recharts`, `pdfjs-dist`, `Source Serif 4` |
| `/sign` | Public | `<= 200 kB` | **`182.4 kB`** | `554.2 kB` | `22.2 kB` | `1` / `47.4 kB` | `36` | `0` | `AppShell`, `recharts`, `pdfjs-dist` |
| `/app` | Auth | `<= 360 kB` | **`350.0 kB`** | *(includes lazy Recharts)* | `23.2 kB` | `3` / `89.8 kB` | `73` | `16` | `pdfjs-dist` |
| `/app/agreements` | Auth | `<= 270 kB` | **`256.7 kB`** | — | `23.2 kB` | `2–3` | `71–72` | `12` | `recharts`, `pdfjs-dist` |
| `/app/new` | Auth | `<= 260 kB` | **`244.7 kB`** | — | `23.9 kB` | `5` / `131.1 kB` | `65` | `10` | `recharts`, `pdfjs-dist` |
| `/app/agreements/:id` | Auth | `<= 270 kB` | **`254.4 kB`** | — | `23.9 kB` | `3` / `89.8 kB` | `66` | **`12`** | `recharts`, `pdfjs-dist` (until preview) |
| `/app/documents` | Auth | `<= 270 kB` | **`254.2 kB`** | — | `23.2 kB` | `2–3` | `70–71` | `12` | `recharts`, `pdfjs-dist` (until preview) |

**All 8 routes currently pass every Wave 3 wire-JS and forbidden-dependency budget.**
