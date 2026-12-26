# Agree2Met — Public Website, Auth & Onboarding Architecture (UI Phase 3)

This document describes the architecture, route inventory, component modules, registration-mode matrix, SEO posture, and security constraints for Agree2Met's public-facing experience introduced in **UI Phase 3** on branch `feat/frontend-transformation`.

---

## 1. Design Language

- **Identity:** Precision Legal Workspace (extended for editorial marketing expression while sharing the exact Phase 1 OKLCH tokens and typography).
- **Typography:**
  - `Inter Variable` — headings, UI labels, navigation, body prose.
  - `Source Serif 4` — document preview excerpts, illustrative signature preview, AI draft output.
  - `JetBrains Mono` — eyebrows, technical metadata, checksum/hash previews, version tags.
- **Color & Themes:** Light and dark themes driven by `[data-theme]` and `lib/theme.ts` (`light` / `dark` / `system` persisted in `agree2met-theme`). No competing token palette.
- **Content Integrity:** All copy is grounded strictly in implemented repository capabilities. No pricing tiers, trial durations, testimonials, customer logos, user counts, legal enforceability guarantees, or security certifications (`eIDAS`, `ESIGN`, `UETA`, `SOC 2`, `ISO 27001`, `HIPAA`) are claimed.

---

## 2. Public Route Inventory

| Route | Route File | Page Component | Layout | Purpose |
|---|---|---|---|---|
| `/` | `client/src/routes/index.tsx` | `Landing` (`Landing.tsx`) | `MarketingHeader` + `MarketingFooter` | Primary marketing landing page (never redirects logged-in users; header swaps CTAs) |
| `/landing` | `client/src/routes/landing.tsx` | `Landing` (`Landing.tsx`) | `MarketingHeader` + `MarketingFooter` | Alias to public marketing landing page |
| `/login` | `client/src/routes/login.tsx` | `Auth` (`Auth.tsx`, `mode="login"`) | `AuthLayout` | Email/password sign-in, safe `?redirect=` forwarding, demo presets in demo mode only |
| `/register` | `client/src/routes/register.tsx` | `Auth` (`Auth.tsx`, `mode="register"`) | `AuthLayout` | Account registration respecting `open` / `invite-only` / `closed` server modes |
| `/auth` | `client/src/routes/auth.tsx` | `Auth` (`Auth.tsx`) | `AuthLayout` | Unified auth entry supporting query-param driven modes |
| `/forgot-password` | `client/src/routes/forgot-password.tsx` | `Auth` (`Auth.tsx`, `mode="forgot"`) | `AuthLayout` | Password recovery request form |
| `/reset-password` | `client/src/routes/reset-password.tsx` | `Auth` (`Auth.tsx`, `mode="reset"`) | `AuthLayout` | Token-based password reset form with inline strength meter |
| `/verify-email` | `client/src/routes/verify-email.tsx` | `Auth` (`Auth.tsx`, `mode="verify"`) | `AuthLayout` | Email verification handler with resend cooldown |
| `/accept-invitation` | `client/src/routes/accept-invitation.tsx` | `AcceptInvitation` (`AcceptInvitation.tsx`) | `AuthLayout` | Organization invitation onboarding; forwards `?redirect=` and `&invite=` to both `/login` and `/register` |
| `/status` | `client/src/routes/status.tsx` | `StatusPage` (`StatusPage.tsx`) | `MarketingHeader` + `MarketingFooter` | Public service health page (cleaned of Phase 1/dev-host leaks) |
| `/privacy` | `client/src/routes/privacy.tsx` | `Legal` (`Landing.tsx`) | `MarketingHeader` + `MarketingFooter` | Privacy policy placeholder page (explicitly marked beta placeholder) |
| `/terms` | `client/src/routes/terms.tsx` | `Legal` (`Landing.tsx`) | `MarketingHeader` + `MarketingFooter` | Terms of use placeholder page (explicitly marked beta placeholder) |
| `/sign`, `/sign/$token` | `client/src/routes/sign.*.tsx` | `Signing` | Dedicated signing portal | Public consent-first signing routes (unchanged in Phase 3; Phase 1 PDF download gate preserved) |

---

## 3. Component Architecture

### `client/src/components/marketing/`

| Component | Responsibility |
|---|---|
| `MarketingHeader.tsx` | Sticky blurred header, `Features`/`How it works`/`Security`/`FAQ` links, Radix `Solutions` & `Resources` dropdowns, light/dark toggle, auth/registration-mode-aware CTAs, mobile `Sheet` drawer |
| `MarketingFooter.tsx` | Brand block, Product / Solutions / Resources real-destination link columns, beta legal disclaimer |
| `SectionHeading.tsx` | Standardized mono eyebrow + editorial heading + supporting copy block |
| `ProductPreview.tsx` | Interactive 3-tab browser mockup (`Workspace`, `Document preview`, `Audit chain`), clearly labelled as illustrative |
| `FeatureShowcase.tsx` | Asymmetrical editorial bento grid (`md:grid-cols-6`, `grid-cols-1` mobile with `min-w-0` guards) featuring bespoke mini UI visualizations and categories strip |
| `WorkflowSection.tsx` | Interactive 5-stage agreement lifecycle switcher (`Create → Collaborate → Review → Sign → Manage`) |
| `AiWorkspaceSection.tsx` | Interactive 5-mode ARIA `tablist` AI demonstration (`Draft clause`, `Explain clause`, `Summarize`, `Review risks`, `Chat`) with privacy redaction notes & non-legal-advice disclaimer |
| `SecuritySection.tsx` | Verified architectural safeguards grid (HTTPS/TLS + HSTS, private object storage + signed URLs, SHA-256 audit chain, RBAC + HttpOnly cookies + CSRF, access-code signing gates, client-side checksum verification) |
| `SolutionsSection.tsx` | Realistic audience scenarios (Freelancers, Startups, SMBs, Internal teams, Recurring agreements) without fabricated customer stories |
| `FAQSection.tsx` | Radix `Accordion` with 7 grounded FAQs |
| `FinalCTA.tsx` | Final registration/dashboard conversion banner respecting auth and `registrationMode` |

### `client/src/components/auth/`

| Component | Responsibility |
|---|---|
| `AuthLayout.tsx` | Split-screen desktop layout (focused 400px form column + editorial security highlight panel with dot grid & serif agreement card), compact single-column mobile layout, theme toggle |
| `AuthFormField.tsx` | Accessible `AuthFormField` wrapper and `PasswordField` with inline visibility toggle positioned inside the input border |

---

## 4. Registration Mode & Auth-State Matrix

`Auth.tsx` merges `authService.getRegistrationConfig` and `authService.getRegistrationMode` via `Promise.all` to preserve existing service and test contracts across both `registration-mode-ui.test.tsx` and `landing-auth-flow.test.tsx`.

| State | Header CTA | Landing Hero / Final CTA | `/register` Behavior |
|---|---|---|---|
| Logged in | `Go to dashboard` (`/app`) | `Go to dashboard` (`/app`) | Redirects to safe `?redirect=` or `/app` |
| Logged out · `open` | `Log in` + `Get started` | `Create account` + `Explore product` | Full registration form |
| Logged out · `invite-only` | `Log in` + `Have an invitation? Sign up` | Shows `data-testid="landing-invite-only-note"` | Shows `data-testid="registration-invite-only-notice"`; forwards `?invite=` token |
| Logged out · `closed` | `Log in` | Hides signup CTA | Hides signup form; displays `data-testid="registration-closed-notice"` |
| Demo mode (`!isServiceReal('auth')`) | Standard logged-out or dashboard CTA | Standard CTAs | Shows `data-testid="auth-demo-banner"` and `data-testid="auth-demo-presets"` (`2x2` mobile / `4x1` desktop grid); hidden in real mode |

---

## 5. SEO, CSP & Security Posture

- **SSR & Strict CSP:** All client and server routes build cleanly under `VITE_APP_MODE=real NODE_ENV=production`. Zero inline executable scripts introduced; `server-prod-csp.test.ts` continues to pass (`4/4`).
- **Fonts:** 100% self-hosted (`Inter Variable`, `Source Serif 4`, `JetBrains Mono`) — zero third-party font CDNs or tracking scripts.
- **No Demo Leaks:** `vite-security.test.ts` ensures zero `agree2met-demo-*` keys appear in production bundles.
- **Safe Redirects:** `?redirect=` is validated through `validateSafeRedirect(redir, '/app')` to prevent open redirects.
- **Invitation Onboarding Fix:** `AcceptInvitation.tsx` forwards both `?redirect=` and `&invite=` to `/register`, resolving the prior drop when new invitees created an account.
- **Known Backend Release Blocker (Unchanged):** The previously documented potential tenant-isolation issue in `getCategoryTemplateClauses(categoryId)` remains untouched in `server/` and is tracked as a production release blocker outside UI Phase 3.
