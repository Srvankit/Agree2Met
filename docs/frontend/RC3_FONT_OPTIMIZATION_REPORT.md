# Agree2Met RC-3 Wave 2 — Font & CSS Optimization Report

**Branch:** `perf/rc3-wave2`

---

## 1. Before vs After Font Inventory (`client/dist/client/assets/`)

| Metric | Wave 1 | Wave 2 | Delta |
| --- | --- | --- | --- |
| Legacy `.woff` files | `34` files (`462.3 kB`) | **`0` files (`0.0 kB`)** | **-100%** |
| `.woff2` files | `39` files (`583.0 kB`) | **`19` files (`422.8 kB`)** | **-51.3% files / -27.5% bytes** |
| `Source Serif 4` | Global (`48` files, `646.8 kB` woff+woff2) | Route-scoped **`document-fonts.css`** (`8` `.woff2` files, `152.9 kB`, latin + latin-ext only) | **-76.4% disk / deferred off `/`, `/login`** |
| `JetBrains Mono` | Global (`18` files, `185.1 kB` woff+woff2) | Global **WOFF2-only** (`4` `.woff2` files, `56.5 kB`, latin + latin-ext only) | **-69.5% disk** |
| `Inter Variable` | Full variable `.woff2` (all Unicode subsets kept) | **Unchanged** (preserves full Latin, Latin-ext, Cyrillic, Greek, Vietnamese coverage) | preserved |

### Measured Fonts Loaded on `/` (Verified via `document.fonts` + Lighthouse)
- **Before (Wave 1):** **`5` files (`129.5 kB`)** — `Inter Variable`, `JetBrains Mono 400`, `JetBrains Mono 500`, `Source Serif 4 400`, `Source Serif 4 400 Italic`.
- **After (Wave 2):** **`3` files (`89.8 kB`, -30.7%)** — `['Inter Variable 100 900 normal', 'JetBrains Mono 400 normal', 'JetBrains Mono 500 normal']`. **`Source Serif 4` is 100% deferred off `/`!**
- Document-reading routes importing [document-fonts.css](file:///c:/Users/AnkitAccess/Agree2Met/client/src/styles/document-fonts.css): `Detail.jsx`, `Signing.jsx`, `Wizard.jsx`.

---

## 2. CSS Optimization Results

| Metric | Wave 1 | Wave 2 | Delta |
| --- | --- | --- | --- |
| Global `styles-*.css` (raw / br) | `145.4 kB` / `31.1 kB` br | **`116.7 kB` / `17.3 kB` br** | **-19.7% raw / -44.4% br** |
| Legacy `pages.module.css` on `__root.tsx` | Eager (`25.0 kB` raw / `5.0 kB` br `index-*.css`) | **Removed from `__root.tsx`** (replaced 2 `s['textLink']` uses with Tailwind); split into `pages-*.css` (`19.7 kB` / `3.9 kB` br) | **Removed from public routes!** |
| Lighthouse CSS transfer on `/` & `/login` | `36.5 kB` | **`19.0 kB`** | **-47.9%** |
| Lighthouse CSS transfer on `/sign` | `36.5 kB` | **`23.8 kB`** *(includes `Document` + `pages` styles)* | **-34.8%** |

---

## 3. Visual Verification Screenshots

Fresh Wave 2 public-route screenshots captured in `docs/frontend/screenshots/rc3-wave2/`:
- `01-landing-wave2.png` — directly inspected; crisp typography and balanced preview card.
- `02-login-wave2.png` — directly inspected; clean Georgia serif fallback in illustrative preview card.
- `03-signing-wave2.png` — captured.
- **Authenticated screenshots (`dashboard`, `agreement editor`):** **PENDING Docker Desktop restart** (see blocker note in completion report).
