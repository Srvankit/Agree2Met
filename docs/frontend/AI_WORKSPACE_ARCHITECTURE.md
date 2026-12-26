# Agree2Met — AI Workspace Architecture (UI Phase 8)

## 1. Layout & Capabilities

`/app/ai` and the `AppShell` AI Drawer share `client/src/pages/AI.jsx`, styled with a cohesive two-pane **Precision Legal Workspace** layout (`grid-cols-1 lg:grid-cols-[260px_1fr]`).

- **Supported backend modes:** `draft-clause` (`OWNER`/`ADMIN`/`MEMBER` only), `explain-clause`, `summarize`, `review-risks`, and `chat`.
- **Persistent conversation history (real mode):** Backed strictly by `/api/v1/ai/conversations` (list, load, rename, delete) and `/api/v1/ai/messages/:id/feedback`. Demo mode uses isolated in-memory/mock workspace data clearly labelled `"Simulated AI · Demo mode"`.
- **Suggested prompt chips:** Populate the composer text only — never auto-submit without explicit user action.
- **No fabricated streaming or credits:** Displays static org limits (`userPerHour`, `orgPerDay`, `maxInputChars`) from `GET /api/v1/organizations/:id/ai-settings` only. No fake remaining balance, model name, or simulated token streaming.

## 2. Safety & Privacy Controls

- **Privacy redaction notice:** Displayed whenever an agreement context is attached (`"The text of this agreement will be sent to the AI provider (contact details are removed first)"`).
- **Unconfigured / disabled states:** Clearly shows `ai-not-configured-banner` when `providerConfigured === false` (`AI_PROVIDER=off`) and disabled banner when `aiEnabled === false`, disabling submission controls.
- **Untrusted output handling:** All assistant text renders strictly as plain JSX text nodes (`whitespace-pre-wrap`); zero `dangerouslySetInnerHTML`, zero automatic mutation of agreements.
- **Insert-into-agreement guard:** Disabled for `VIEWER` role and frozen agreements (`SENT`, `AWAITING_SIGNATURES`, `PARTIALLY_SIGNED`, `COMPLETED`, `CANCELLED`, `REJECTED`, `EXPIRED`).
- **Cancellation & race safety:** `AbortController` cancels in-flight requests cleanly; switching organizations clears AI caches (`aiService.clearCache(orgId)`) and resets active conversation state.
- **Disclaimer:** Explicitly communicates outputs are informational and do not constitute legal advice.
