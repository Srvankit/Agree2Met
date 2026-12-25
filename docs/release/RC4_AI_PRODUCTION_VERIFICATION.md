# Agree2Met — RC-4 AI Production Integration Verification

**Status:** **PASS (Architecture, Security & Offline Fake-Provider Tests) / BLOCKED (Paid Live Gemini Smoke Test Awaiting Owner Approval)**

---

## 1. Verified Architecture (`server/src/services/ai/`, `server/src/config/env.ts`)

| Capability | Implementation | Config / Guard | Status |
| --- | --- | --- | --- |
| Default provider | Safe-off (`AI_PROVIDER=off`) | `z.enum(['gemini', 'fake', 'off']).default('off')` | **PASS** |
| Production provider | `GeminiProvider` (`@google/genai`) | Text/JSON generation only — **no tools, function calling, URL fetch, or DB bindings** | **PASS (source)** |
| Required env vars (live) | `AI_PROVIDER=gemini`, `AI_API_KEY`, `AI_MODEL` | Server-side only; fails closed (`503 AI_NOT_CONFIGURED`) if key/model empty | **PASS** |
| Quotas & rate limits | `AI_RATE_LIMIT_USER_PER_HOUR=20`, `AI_QUOTA_ORG_PER_DAY=200`, `AI_MAX_INPUT_CHARS=60000` | Enforced server-side via Redis + org/day counters | **PASS** |
| Timeout & circuit breaker | `AI_TIMEOUT_MS=45000`, 5 consecutive failures → 60s cooldown | Linked `AbortController`; safe sanitized errors (`504 AI_TIMEOUT`, `503 AI_UPSTREAM_RATE_LIMITED`, `502 AI_UPSTREAM_UNAVAILABLE`) | **PASS** |
| Supported modes | `draft-clause`, `explain-clause`, `summarize`, `review-risks`, `chat` | JSON schema enforced + output parsed/sanitized + `AI_LEGAL_DISCLAIMER` attached | **PASS (fake provider)** |
| PII redaction | `redactor.ts` (linear-time regex, zero ReDoS) | Strips emails, phones, SSN/EIN/passport/driver-license/national-ID/tax-ID/Aadhaar before provider call | **PASS** |

---

## 2. AI Security & Privacy Verification

- **No provider API keys in client bundle:** verified by `vite-security.test.ts` + `ops/verify-client-prod-bundle.mjs`.
- **Tenant isolation & permissions:** all org AI settings & conversations scoped by `organizationId`; tested in `phase9-ai-assistant.test.ts` and `authorization-matrix.test.ts`.
- **Prompt injection & untrusted output:** `buildUntrustedPromptEnvelope` + strict JSON schema + no autonomous mutation capability (insert-without-auto-save verified in Playwright `workflows-notif-ai-resilience.spec.ts` `11F.7`).
- **Safe disabled launch option:** Launching with **`AI_PROVIDER=off`** keeps all core agreement/signing/document workflows 100% operational with honest `"AI assistant is not configured"` UX until owner approves live Gemini verification.

---

## 3. Minimal Live-Provider Smoke-Test Plan (Owner Approval Required — NOT Executed)

- **Provider / Model:** Google Gemini API (`@google/genai`), model selected by owner via `AI_MODEL` (e.g. `gemini-2.5-flash` — verify current pricing & deprecation status before enabling).
- **Env vars needed (server only):** `AI_PROVIDER=gemini`, `AI_API_KEY=<owner key>`, `AI_MODEL=<approved model>`.
- **Request cap:** **3 requests max** (`1` `explain-clause`, `1` `summarize`, `1` `review-risks`) using strictly **synthetic** text containing fake email/phone/SSN to verify redaction + JSON schema + disclaimer.
- **Estimated tokens:** `~1,500–3,000` input + `~1,000–2,000` output total across all 3 calls.
- **Estimated cost:** Under `$0.05` total on Flash-tier models (confirm exact pricing at time of owner approval).
- **Failure / timeout criteria:** `timeout <= 45s`, max 1 manual retry, zero unhandled 500s, zero key leakage in logs/UI, redacted tokens absent from outbound request payload.
- **Current status:** **BLOCKED** — zero paid external API calls executed in RC-4.
