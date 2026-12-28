# Agree2Met — Phase 6: Tigris Object Storage Verification Closure Report

**Branch:** `deploy/render-staging`  
**Provider:** Tigris Object Storage (Standard tier, free allowance, no payment method attached)  
**Status:** **Live smoke test PASSED (`privacyProvedByApi=true`).** Backblaze B2 abandoned for current staging due to signup rate limiting.

---

## 1. Verified Tigris Configuration

| Setting | Verified Value |
| :--- | :--- |
| Endpoint | `https://t3.storage.dev` |
| Bucket | `agree2met-staging` |
| Region | `auto` |
| Addressing | Virtual-hosted-style (`STORAGE_FORCE_PATH_STYLE=false`) — required |
| TLS Verification | Enabled (`rejectUnauthorized: true`) |
| Canned ACL Header | Disabled (`STORAGE_SEND_ACL=false`; also auto-disabled by `STORAGE_REGION=auto`) |
| Runtime Access Key | `agree2met-staging-runtime` — bucket-scoped `ReadWrite`, default allowed operations disabled |
| Custom Runtime IAM Policy | Explicitly grants only `s3:GetBucketAcl` and `s3:GetBucketCORS` on `agree2met-staging` |
| Locked SDK Versions | `@aws-sdk/client-s3` `3.1178.0`, `@aws-sdk/s3-request-presigner` `3.1178.0` |

---

## 2. Live Smoke-Test Results

| Check | Result | Classification |
| :--- | :--- | :--- |
| `HeadBucket` | PASS (HTTP `200`) | `supported_ok` |
| `GetBucketPolicyStatus` | PASS (HTTP `200`, `IsPublic=false`) | `supported_ok` |
| `GetBucketAcl` | PASS (HTTP `200`, zero public grants) | `supported_ok` |
| `privacyProvedByApi` | **`true`** (both `GetBucketPolicyStatus` & `GetBucketAcl` verified non-public) | Verified private |
| `GetBucketCors` | HTTP `404` `NoSuchCORSConfiguration` | **`configuration_absent`** *(not a connectivity error; **not** ready for a real frontend)* |
| `GetPublicAccessBlock` | HTTP `501` `NotImplemented` | `not_implemented` *(never treated as proof of privacy)* |
| `GetBucketEncryption` | HTTP `501` `NotImplemented` | `not_implemented` *(never treated as proof of privacy)* |
| `ListBuckets` scope check | HTTP `403` `AccessDenied` | `restricted_permission_denied` *(confirms key isolation)* |
| Anonymous virtual-hosted `GET` | HTTP `403` | Denied as expected |
| `PutObject` / `HeadObject` / `GetObject` | PASS (SHA-256 integrity verified) | Pass |
| Presigned `GET` URL & expiry | PASS (short-lived URL honored, expired URL denied) | Pass |
| Unauthorized-origin CORS `OPTIONS` | No `Access-Control-Allow-Origin` header returned | Denied as expected |
| Authorized-origin CORS check | **Pending** (no real non-demo staging frontend origin exists yet) | Pending |
| Synthetic object cleanup | Deleted and confirmed absent (`HeadObject` `404`) | Pass |

---

## 3. Classification & Security Interpretation

- **HTTP `404 NoSuchCORSConfiguration`** is classified as **`configuration_absent`**, **not** as an unexpected connectivity failure. It explicitly marks **`frontendCorsReady: false`** and **`ready: false`** so a bucket without CORS cannot be mistaken as frontend-ready.
- **HTTP `501 NotImplemented`** (`GetPublicAccessBlock`, `GetBucketEncryption`) is reported as **`not_implemented`** and is **never** treated as proof of security or encryption.
- **Free-tier reminder:** Tigris's standing allowance includes `5 GB` Standard storage, `10,000` Class A requests/month, `100,000` Class B requests/month, and `$0` egress. Absence of a payment method is **not** assumed to be a contractual hard spending cap — keep Render health checks on `/health/live` (zero S3 calls).

---

## 4. Proposed Separate Read-Only Diagnostic Key (Manual — Do NOT Auto-Create)

Rather than giving the Render diagnostic service the `ReadWrite` runtime key, create a separate least-privilege diagnostic credential (`agree2met-staging-diag-readonly`) with **only** read-only bucket metadata/privacy inspection permissions on `agree2met-staging` (no `PutObject`, `GetObject`, `DeleteObject`, `ListObjects`, or `ListBuckets`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:HeadBucket",
        "s3:GetBucketPolicyStatus",
        "s3:GetBucketAcl",
        "s3:GetBucketCORS"
      ],
      "Resource": "arn:aws:s3:::agree2met-staging"
    }
  ]
}
```

- **Default allowed operations:** Disabled.
- Keep `agree2met-staging-runtime` (`ReadWrite`) strictly reserved for the future real Agree2Met backend API.

---

## 5. Exact Future Real-Frontend CORS Rule (When Real Staging Origin Exists)

Do **not** authorize the public synthetic Netlify demo (`https://agree-2-met.netlify.app`). Do **not** use `*`. Because Agree2Met streams all uploads through Express (`putStream`) for malware scanning and EXIF stripping, grant **`GET` and `HEAD` only**:

```json
{
  "CORSRules": [
    {
      "AllowedOrigins": ["https://<REAL_STAGING_FRONTEND_ORIGIN>"],
      "AllowedMethods": ["GET", "HEAD"],
      "AllowedHeaders": ["Range", "If-None-Match", "If-Modified-Since"],
      "ExposeHeaders": ["Content-Length", "Content-Range", "Accept-Ranges"],
      "MaxAgeSeconds": 300
    }
  ]
}
```
