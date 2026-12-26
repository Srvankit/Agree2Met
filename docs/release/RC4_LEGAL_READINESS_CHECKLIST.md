# Agree2Met — RC-4 Legal Readiness & User Trust Checklist

**Status:** **AUDIT COMPLETE / BLOCKED ON OWNER ENTITIES & QUALIFIED LEGAL COUNSEL**  
**Notice:** This is an engineering audit checklist, **not legal advice**. Zero company details, addresses, jurisdictions, certifications, or retention guarantees have been invented.

---

## 1. Existing Legal Surfaces Audited

- **`/privacy` & `/terms`** ([Landing.tsx](../../client/src/pages/Landing.tsx), `routes/privacy.tsx`, `routes/terms.tsx`): clearly marked **`Legal · Draft placeholder`** — **must** be replaced with counsel-approved legal copy before public launch.
- **Registration consent** (`/register`): checkbox with links to `/terms` and `/privacy`; `REGISTRATION_MODE=invite-only` default in production.
- **Signing consent** (`/sign`): consent-first workflow requiring explicit electronic consent acknowledgement before signature capture, IP/User-Agent/timestamp recorded, clear non-binding legal notice.
- **User trust audit (`client/src/`):** Verified **0** fake testimonials, **0** fabricated customer stats, **0** SOC 2 / ISO 27001 / HIPAA badges, **0** `lorem ipsum`, **0** exposed production `localhost:5000` UI strings.

---

## 2. Verified Technical Data Flows (Inputs for Legal Counsel)

- **Cookies / Sessions:** HttpOnly session cookies (real API mode); zero third-party ad/analytics trackers shipped.
- **Storage:** Private S3-compatible bucket (e.g., Cloudflare R2) with short-lived presigned URLs (`300s` default).
- **Malware Scanning:** Self-hosted ClamAV (`SCANNER_MODE=clamav`) over internal Docker network — uploaded files do not leave host.
- **Backups (Phase 12C pending):** Client-side encrypted Restic snapshots (`7d/4w/6m` retention — up to ~6 months).
- **AI Processing (Optional):** `AI_PROVIDER=off` by default; optional Google Gemini API receives redacted text only when org admin opts in.
- **Audit Records:** SHA-256 hash-chained `AuditEvent` & immutable `Signature` rows (DB trigger prevents mutation).

---

## 3. Unresolved Owner Decisions Required Before Public Launch

- [ ] Legal entity name, registered business address, and governing jurisdiction / venue.
- [ ] Dedicated support, privacy (`privacy@<domain>`), and security (`security@<domain>`) email addresses.
- [ ] Final sub-processor list (VPS host region, R2 bucket region, SMTP ESP, optional Gemini API).
- [ ] Final data retention & GDPR/erasure policy (accounting for R2 Object Versioning window + ~6-month encrypted backups + immutable audit records).
- [ ] ESIGN / UETA / eIDAS (SES vs QES distinction) / IT Act 2000 consent disclosures & excluded document types.
- [ ] Breach notification SLA & account termination / data export terms.
- [ ] Replace placeholder text in [Landing.tsx](../../client/src/pages/Landing.tsx) `Legal` component after counsel approval.
