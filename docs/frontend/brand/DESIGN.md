# Agree2Met — Brand & Product Design Specification

Version 1.0 · 27 December 2026 · Frontend brand refresh proposal

## 1. Brand foundation

Agree2Met is an agreement management SaaS for creating, collaborating on, sharing, signing and tracking agreements. Its interface should feel like a precise, trustworthy legal workspace rather than a generic dashboard template. The supplied identity board is the visual source of truth: angular A, teal verification check, exact name capitalization **Agree2Met**, and accent-colored numeral 2.

| Attribute | Direction |
|---|---|
| Positioning | An organized workspace for the agreement lifecycle |
| Brand personality | Confident, clear, composed, professional, approachable |
| Suggested marketing line | Agreements. Made clearer. |
| Supporting copy | Create, manage and sign in one workspace. |
| Voice | Direct, active, concise; factual rather than promotional |
| Avoid | Guarantees of legal enforceability or security, fake trust badges, invented customer counts or testimonials, decorative gradients and excessive cards |

The brand mark is not a cryptographic verification indicator. Never use it by itself to claim a document is signed or integrity-verified. Keep real verification status bound to authoritative existing data and labels.

## 2. Logo system

The supplied board is retained unchanged in 06-reference. All scalable marks are independently reconstructed vectors based on it, not the original design source. The navy A and check geometry are hand drawn from the largest mark; the outlined wordmark is Montserrat-based. Production colors are normalized from representative board colors; minor geometry/type/color differences from the bitmap are expected. Owner should approve the reconstructed vectors before replacing live assets.

| Variant | Appropriate use |
|---|---|
| horizontal-light | Marketing header, light app sidebar, login/register and footer |
| horizontal-dark | Midnight marketing blocks, dark navigation, dark login |
| stacked-light | Brand covers, onboarding illustration, presentations |
| stacked-dark | Dark covers or branded backgrounds |
| icon-light / icon-dark | Narrow sidebar, compact header, avatar where appropriate |
| wordmark | Only where mark is already present or unavailable space favors text |
| mono-black / mono-white | One-color output, print or contexts requiring a monochrome logo |
| app-icon | Favicons, profile pictures, touch icons |

Use SVG by default; PNG alternatives are exported at 800/1600 px widths and icon versions at 512/1024 px. SVG logo glyphs are outlined, so no font download is needed to display them.

### Placement and protection
- Keep clear space around the artwork equal to at least one quarter of the visible icon height. SVGs have only minimal built-in padding; layout must supply remaining clear space.
- Suggested minimum visible sizes: horizontal lockup 136 px wide; stacked 112 px wide; icon 24 px wide (32+ preferred); favicon exceptions at 16/32 px. For print, test legibility at actual output size; no arbitrary stretching.
- Default marketing header visual width 166–184 px. Sidebar 148–160 px. Collapsed sidebar 32 px. Auth logo 170–190 px. Footer 148 px.
- Do not rotate, skew, add outlines/glows, recolor arbitrary parts, compress disproportionately, put on noisy photographic backgrounds, or use the screenshot of the identity board as a website logo.
- Use the dark artwork on midnight/navy surfaces and the light artwork on white/paper. Choose a monochrome version for restricted color printing.
- Accessible logo links use an accessible name such as "Agree2Met home"; decorative duplicates use empty alt. SVG title alone is not a substitute for link labeling.

## 3. Color and theme

| Role | Value | Purpose |
|---|---|---|
| Agreement navy | #132A49 | Core logo, headings, light primary action |
| Verification teal | #13B8A4 | Brand highlight, check, chart emphasis (with labels) |
| Midnight | #091A32 | Dark background, dark text on bright accent |
| Paper | #F4F8FB | Light workspace background |
| White | #FFFFFF | Light surfaces, dark logo |
| Ink | #101010 | Monochrome logo |

Raw teal is a brand adornment, not the default text on a white background. Use semantic accent #087D70 for light-theme text/buttons and #5CDBCA in dark mode. Dark-theme primary is brand teal with midnight foreground. The semantic themes in `04-design-system/brand-tokens.json` and `brand-tokens.css` are the canonical implementation reference. See `CONTRAST.md` for calculated contrast pairs. Decorative dividers may be low contrast; interactive field boundaries use the control-border token, not the soft border.

### State mapping (preserve API values)
| Lifecycle state | Suggested visual intent |
|---|---|
| DRAFT | Neutral |
| PENDING_REVIEW | Info |
| AWAITING_SIGNATURES | Warning |
| PARTIALLY_SIGNED | Info or warning, with explicit progress label |
| COMPLETED | Success |
| CANCELLED | Neutral with explicit label |
| REJECTED | Danger |
| EXPIRED | Warning or neutral with explicit label |

Do not derive authentication, permissions, status or progress from colors. Pair color with labels/icons. Avoid red for routine pending actions; reserve destructive styling for true destructive actions.

## 4. Typography, icons and composition

- UI family: Inter or the existing locally bundled sans font mapped to equivalent roles; keep the current self-hosted font assets if already optimized. Use system fallback rather than new external font dependencies. Wordmark is outlined and separate from UI typography.
- Optional document-only reading font: Georgia or existing approved document font. Do not change signed or generated PDF typography/layout without an explicit product requirement and separate regression validation.
- Typography scale: landing hero 56/64 (mobile 34/42), page title 32/40 (mobile 26/34), section 24/32, card 18/26, body 14/22 (forms and mobile may use 16/24), label 13/18, metadata 12/18. Numbers and dates use tabular figures where beneficial.
- Spacing uses 4 px increments: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96. Use 24–32 px page gutters desktop and 16 px mobile. 1200 px max marketing width. Sidebar target 248 px, header 64 px, mobile navigation uses existing accessible drawer.
- Radius 6/10/14/20 px; pill for statuses only. Thin borders, generous whitespace, minimal shadow. No visual effects in critical legal content. Use existing Lucide icons consistently, not additional icon packages. 16–20 px standard icons; 44 px recommended target size for interactive elements.
- Motion 120–240 ms, no transition required for critical feedback; respect prefers-reduced-motion. Preserve keyboard focus, skip links, dialogs, accessible names, reduced motion, and meaningful reading order.

## 5. Component language

| Component | Design spec |
|---|---|
| Button | 44 px target height; navy primary on light, teal on dark, outlined secondary, text ghost; destructive uses danger with clear wording. Keep pending/disabled/aria-busy behavior. |
| Form input/select | Label above, concise hint, visible focus ring 2 px with 2 px offset, persistent error linked via aria-describedby, not color alone. Do not alter validation. |
| Card | 14 px radius, surface, thin border, 20–24 px padding. Use shadow only for raised popovers/dialogs. |
| Sidebar | Logo at top; grouped navigation, active route has tint and text/icon state, account bottom; collapse responsively. |
| Table | Clear headings, compact 48–56 px rows, text status labels, selection/action menus accessible, pagination and sorting visible. On mobile keep existing usable layout; avoid page-wide overflow. |
| Badge | Semantic background + text; label and icon if meaningful; avoid tokenizing statuses as purely decorative colors. |
| Dialog | Title, short context, actions ordered consistently; focus trap and Escape per existing behavior. Keep destructive confirmation. |
| Toast/alert | Factual success or error copy; live region, actionable retry, never show secrets or unnecessary user data. |
| Skeleton/empty | Reserved dimensions, no distracting motion; useful next action only when authorized. |
| Charts | Existing accessible labels, legend and data summary; use navy/teal and semantic secondary colors, never identical hues as sole encoding. |

## 6. Page-level application

1. **Landing and public information:** horizontal brand in nav, clear value proposition and a realistic product preview only when approved; primary action should reflect actual invite-only/availability behavior. Preserve public legal/status routes; no fake reviews, compliance badges or security guarantees. Footer simple and organized.
2. **Auth:** high-contrast logo, predictable form, real registration availability and invite-only message, existing password/CSRF/anti-enumeration handling unchanged.
3. **Dashboard and app shell:** brand header/sidebar, hierarchy of page title and clear next action, consistent card and table styling, existing analytics and API responses retained.
4. **Agreement repository and filters:** consistent search, chips, responsive table, menu actions, selection states; no changes to permission gating, filtered access, archive/delete or confirmations.
5. **Creation wizard:** stepper, autosave indicator and guarded navigation remain visible. No change to final confirmation, optimistic locks, three-path conflict modal or backend validation.
6. **Agreement detail and document workspace:** document reading remains central. Keep lifecycle labels, signing progress, tabs, versions, attachments, audit timeline, reminders, downloads, security notices and all API contracts. Prevent logo/style assets from triggering external requests inside PDF rendering.
7. **Signing portal:** brand as calm header; ensure consent, signer identity, document access, drawing/typing signature capture, confirmation, expired/invalid links and status copy stay semantically accurate. Never treat the brand checkmark as an executed signature.
8. **Settings, account, notification, AI assistant:** visually consistent components, existing capability/permission boundaries, settings values and confirmation patterns unchanged.
9. **Emails & generated documents:** PNG/SVG only where supported by trusted local assets and existing security controls. Email image needs alt text and must not introduce tracking or unsafe remote rendering. No change to signed document content, verification certificates or PDF worker controls without separate approval.

## 7. Integration handoff (React / TanStack / Tailwind)

Repository reported as `C:\Users\AnkitAccess\Agree2Met`; this package is standalone and no project files have been edited. Verify actual current paths and theme architecture on the latest main before doing work.

Recommended destination structure (adapt to actual repository):

```text
client/public/brand/
  agree2met-horizontal-light.svg
  agree2met-horizontal-dark.svg
  agree2met-icon-light.svg
  agree2met-icon-dark.svg
  agree2met-stacked-light.svg
  agree2met-stacked-dark.svg
client/public/favicon.svg
client/public/favicon.ico
client/public/apple-touch-icon.png
client/public/icon-192x192.png
client/public/icon-512x512.png
client/public/icon-maskable-512x512.png
client/public/og-image.png
docs/frontend/DESIGN.md
```

- Inventory current hardcoded logos, CSS theme variables, favicons, social metadata, auth/public/app layouts. Use one reusable BrandLogo component with variant and theme props or existing theme-aware approach. Keep width/height or aspect-ratio reserved to avoid layout shifts; use local assets and no added fetches. Image attr widths match CSS display dimensions or preserve intrinsic ratio.
- Map named semantic tokens to existing shadcn/Tailwind variables instead of wholesale replacement, checking dark theme selector and Tailwind v4 syntax. Examples: background/foreground, card, primary/primary-foreground, muted/muted-foreground, accent, destruction and ring. Do not introduce a second theme source of truth. Reference the CSS/JSON for desired colors, then adopt selectively.
- Connect favicons and existing metadata to local public files; preserve robots, content policy, no-store and referrer rules. Add only manifest fields if the app already supports a manifest, or implement separately with testing.
- Treat Open Graph and repository social cards as proposed brand assets. No external brand dependencies or changes to canonical URLs or legal statements.
- Work on a dedicated feature branch from latest main, preserve all actual user data and existing backend production logic. Split commits into asset integration, theme mapping, and validation. Don't push, merge or deploy without owner approval.
- Validate light/dark, 320/375/390/768/1024/1440/1920 widths, keyboard navigation, screen reader names and focus; use existing unit/E2E/visual/axe checks, production build and smoke. Review baseline diffs manually before approving them. Do not weaken assertions or regenerate blindly.
