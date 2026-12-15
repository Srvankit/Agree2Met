# Pre-Launch Legal & Compliance Review Guide

> [!WARNING]
> **Not Legal Advice:** This document is an engineering inventory for **qualified legal counsel**. Nothing in Agree2Met or this repository constitutes legal advice or certifies regulatory compliance (ESIGN, UETA, eIDAS, GDPR, CCPA, SOC 2, HIPAA, or sector-specific rules) without independent legal review and deployment controls.

---

## 1. Placeholder Legal Content in the Application That Must Be Replaced

Before public launch, qualified counsel should draft or approve final text replacing all application placeholders:
1. **Terms of Service & Privacy Policy (`<Legal>` in [`client/src/pages/Landing.jsx`](../client/src/pages/Landing.jsx)):** Replace beta placeholder text rendered on [`/terms`](../client/src/routes/terms.tsx) and [`/privacy`](../client/src/routes/privacy.tsx) (linked from the Landing footer and `/register` via [`client/src/pages/Auth.jsx`](../client/src/pages/Auth.jsx)) with final counsel-approved documents.
2. **Beta Notice & Legal Disclaimer:** [`client/src/pages/Landing.jsx`](../client/src/pages/Landing.jsx) currently states that Agree2Met provides basic electronic signature workflows during beta and that legal validity depends on jurisdiction and document type. Confirm final customer-facing wording with counsel.

---

## 2. Sub-Processor & Infrastructure Data Flows (Review & Disclose)

Agree2Met does **not** ship third-party analytics trackers or telemetry SDKs by default. Counsel should review and list exact active sub-processors chosen for your deployment in your Privacy Policy / Data Processing Addendum (DPA):

| Role | Provider / Technology | Data Processed | Configuration Notes |
|---|---|---|---|
| **Compute Hosting** | Customer VPS Provider (Ubuntu 24.04 + Docker) | All application DB records, session cookies, logs | Choose jurisdiction/region explicitly (e.g., EU vs US). |
| **Object Storage** | **Cloudflare R2** (or S3-compatible provider) | Draft PDFs, Executed PDFs, uploaded attachments | Private bucket; short-lived presigned URLs (300s default). |
| **Off-Site Encrypted Backups** | **Restic -> Separate R2 Bucket / Provider** | Encrypted PostgreSQL dumps + S3 storage manifest/objects | Client-side encrypted (`RESTIC_PASSWORD_FILE`) before upload. |
| **Transactional Email (SMTP)** | Operator-configured ESP (e.g., Postmark / SES / Resend) | Recipient emails, user/signer names, notification text, signing links | Outbound only; SPF/DKIM/DMARC domain alignment required. |
| **AI Assistant (Optional)** | **Disabled by default (`AI_PROVIDER=off`)**; optional Google Gemini API | User-selected agreement clauses/text when explicitly triggered | Must remain `off` unless organization admins opt in and sub-processor disclosure / customer notice is updated. |
| **Malware Scanning** | **Self-hosted ClamAV container** (`SCANNER_MODE=clamav`) | Uploaded attachment byte streams over internal Docker network | Runs locally on the VPS; files do **not** leave the server. |

---

## 3. Data Retention, Audit Trails & Erasure Trade-Offs

Counsel should validate and harmonize published retention periods across the following technical mechanisms:
1. **PostgreSQL Operational Records:** Users, organizations, agreements, `SignatureRequest` consent records (IP address, User-Agent, timestamp, electronic consent acknowledgement), and SHA-256 hash-chained `AuditEvent` records persist until explicit account/organization erasure workflows.
2. **Soft-Deleted Attachments vs. Bucket Versioning:** Deleting an attachment soft-deletes in SQL first; purging deletes the active object key in R2. When R2 Object Versioning is active (recommended for ransomware/accidental-delete protection), noncurrent versions survive until the bucket lifecycle expiration window (e.g., `30-90 days`). Document this delay honestly in data deletion commitments or implement explicit `versionId` deletion for formal GDPR erasure requests.
3. **Encrypted Backup Retention (`ops/backup.sh`):** Nightly snapshots follow **7 daily / 4 weekly / 6 monthly** retention (**up to ~6 months**). Right-to-erasure disclosures must clarify how encrypted immutable backups age out or how restoration re-applies tombstones.
4. **Logs:** API and worker logs emit structured JSON (redacting passwords, cookies, authorization headers, signing tokens, and secrets) rotated locally (`20m x 5 files` per container). Do **not** retain unredacted PII indefinitely in external log sinks.

---

## 4. Electronic Signature Consent Wording & Jurisdictions

Counsel should review the exact consent screen in [`client/src/pages/Signing.jsx`](../client/src/pages/Signing.jsx):
- Confirm disclosure language covering consent to conduct transactions electronically, hardware/software requirements to download Executed PDFs, ability to withdraw consent before signing, and how to request paper copies.
- Confirm exclusions per target jurisdiction:
  - **United States (ESIGN Act / UETA):** Typical carve-outs (wills, trusts, family law, certain UCC articles, court orders, hazardous transport notices).
  - **European Union / UK (eIDAS):** Distinguish **Simple Electronic Signatures (SES)** — which Agree2Met implements cleanly with consent capture, OTP/access-code option, and SHA-256 tamper-evident certificate — from **Qualified Electronic Signatures (QES)** issued by accredited Trust Service Providers (Agree2Met does **not** issue QES certificates).
  - **India (IT Act 2000) & Other Jurisdictions:** Review excluded instruments (negotiable instruments other than cheques under specified rules, powers of attorney, trusts, wills, contracts for sale/conveyance of immovable property) and Aadhaar/DSC statutory requirements where applicable.

---

## 5. Security Contact & Regulatory Readiness

- Publish a dedicated security & privacy contact address (e.g., `security@<domain>`, `privacy@<domain>`, and optional `/.well-known/security.txt` once domain ownership is established).
- Establish breach notification SLAs matching applicable laws (e.g., 72-hour GDPR supervisory notice, state breach notification statutes).
