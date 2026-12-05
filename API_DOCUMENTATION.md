# AGREE2MET — REST API Documentation & Endpoint Catalogue

**Document Version:** 1.0.0  
**Phase:** Phase 0 — API Architecture & Interface Contracts  
**Protocol:** HTTPS / RESTful JSON  
**Base URL:** `/api/v1`  
**Status:** Draft — Awaiting User Approval  

---

## 1. Global API Conventions

### 1.1 Response Formats
All API responses follow a uniform JSON envelope:

#### Success Response Envelope (HTTP 200, 201)
```json
{
  "success": true,
  "data": { ... },
  "message": "Operation completed successfully.",
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 142,
    "totalPages": 8
  }
}
```

#### Error Response Envelope (HTTP 4xx, 5xx)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The provided agreement data is invalid.",
    "details": [
      {
        "field": "expirationDate",
        "issue": "Expiration date must be strictly after the effective date."
      }
    ]
  },
  "timestamp": "2026-11-26T06:45:00.000Z"
}
```

### 1.2 Authentication, Session Delivery & CSRF Defense
- **Tokens Delivered Exclusively via HttpOnly Cookies:**  
  Authentication tokens (`access_token`, `refresh_token`) are transported **strictly via `HttpOnly`, `SameSite=Strict` cookies** (`Secure` in production). Tokens are never transmitted in JSON response bodies or URL query parameters. Browser clients do not use Bearer authorization headers.
  - `access_token`: 15-minute lifetime, `HttpOnly`, `SameSite=Strict`, `Path=/`.
  - `refresh_token`: 14-day rolling lifetime, `HttpOnly`, `SameSite=Strict`, `Path=/api/v1/auth`. Enforces token family reuse detection: using a previously-rotated token revokes all active sessions in the family immediately.
  - `csrf_token`: 14-day lifetime, `HttpOnly: false` (accessible to client JavaScript), `SameSite=Strict`, `Path=/`.
- **CSRF Defense Strategy:**  
  All state-modifying requests (`POST`, `PUT`, `PATCH`, `DELETE`) require the custom header:  
  `X-Requested-With: XMLHttpRequest`  
  Additionally, a double-submit CSRF token (`X-CSRF-Token`) matching the `csrf_token` cookie is validated on mutating operations.
- **SameSite Deployment Context:**  
  Assumes that the client application (`app.agree2met.com`) and API (`api.agree2met.com`) are deployed on same-site domains. Deep links from transactional emails (e.g. `/sign/:token`, `/verify-email?token=...`) initiate standard top-level browser GET navigation to the frontend SPA, which then issues same-site API queries with custom headers.
- **Hashed Token Resolution:**  
  All endpoints accepting authentication or invitation tokens (e.g., password reset, email verification, guest signing) compute the SHA-256 hash of the incoming token before querying the database (`verification_token_hash`, `password_reset_token_hash`, `invitation_token_hash`, `refresh_token_hash`). Plaintext tokens are never stored or logged.
- **No Sensitive Tokens in URL Query Strings:**  
  URLs must never include sensitive access tokens or secret keys in query parameters (such as `?token=...`), which leak via browser history, proxy server logs, and HTTP Referer headers. Document downloads use authenticated endpoints or short-lived, single-use signed download tickets.

---

## 2. Comprehensive Endpoint Index

| Module | Method | Endpoint Path | Description | Access Control |
|---|---|---|---|---|
| **System** | `GET` | `/health` | Health check verifying DB, Redis & S3 | Public |
| **Auth** | `POST` | `/auth/register` | Register new user account | Public |
| **Auth** | `POST` | `/auth/login` | Authenticate & issue HttpOnly JWT cookies | Public |
| **Auth** | `POST` | `/auth/logout` | Revoke active session & clear cookies | Authenticated |
| **Auth** | `POST` | `/auth/refresh-token` | Rotate refresh token cookie & issue new access cookie | Public (Cookie) |
| **Auth** | `GET` | `/auth/sessions` | List all active sessions for current user | Authenticated |
| **Auth** | `DELETE`| `/auth/sessions/:id` | Revoke specific session by ID | Authenticated |
| **Auth** | `GET` | `/auth/google` | Initiate Google OAuth 2.0 OIDC flow | Public |
| **Auth** | `GET` | `/auth/google/callback` | Handle Google OAuth callback & set cookies | Public |
| **Auth** | `POST` | `/auth/verify-email` | Verify email address using token | Public |
| **Auth** | `POST` | `/auth/forgot-password` | Request password reset email | Public |
| **Auth** | `POST` | `/auth/reset-password` | Submit new password using reset token | Public |
| **Auth** | `GET` | `/auth/me` | Fetch authenticated user profile & memberships | Authenticated |
| **Users** | `GET` | `/users/profile` | Retrieve detailed user profile & settings | Authenticated |
| **Users** | `PUT` | `/users/profile` | Update profile information | Authenticated |
| **Users** | `POST` | `/users/avatar` | Upload user profile avatar (Phase 1 S3) | Authenticated |
| **Users** | `PUT` | `/users/password` | Change account password | Authenticated |
| **Users** | `GET` | `/users/notification-preferences`| Retrieve notification preference toggles | Authenticated |
| **Users** | `PUT` | `/users/notification-preferences`| Update notification preference toggles | Authenticated |
| **Users** | `POST` | `/users/export-data` | Request complete JSON archive of personal data | Authenticated |
| **Users** | `DELETE`| `/users/account` | Request account deletion with safeguard checks | Authenticated |
| **Orgs** | `GET` | `/organizations` | List organizations user belongs to | Authenticated |
| **Orgs** | `POST` | `/organizations` | Create new organization workspace | Authenticated |
| **Orgs** | `GET` | `/organizations/:id/members` | List organization team members | Org Admin |
| **Orgs** | `POST` | `/organizations/:id/members` | Invite new member to organization | Org Admin |
| **Orgs** | `POST` | `/organizations/invitations/accept` | Accept an organization team invite | Authenticated |
| **Categories**| `GET` | `/agreement-categories` | List system & organization agreement categories | Authenticated |
| **Categories**| `POST` | `/categories` | Create custom agreement category | Org Admin |
| **Categories**| `GET` | `/categories/:id` | Get details of a single category | Authenticated |
| **Categories**| `PUT` | `/categories/:id` | Update custom category details | Org Admin |
| **Categories**| `DELETE`| `/categories/:id` | Delete custom category (if unused) | Org Admin |
| **Dashboard** | `GET` | `/dashboard/stats` | Retrieve aggregate KPI metrics (total, running, deltas) | Authenticated |
| **Dashboard** | `GET` | `/dashboard/activity` | Retrieve recent activity stream (cursor pagination) | Authenticated |
| **Dashboard** | `GET` | `/dashboard/deadlines` | Retrieve agreements with upcoming deadlines | Authenticated |
| **Dashboard** | `GET` | `/dashboard/recent` | Retrieve latest agreements created | Authenticated |
| **Analytics** | `GET` | `/analytics/overview` | Time series, distributions, percentiles, financial totals | Authenticated |
| **Analytics** | `GET` | `/analytics/export.csv` | Stream RFC 4180 CSV with formula injection defense | Authenticated |
| **Agreements**| `GET` | `/agreements` | Paginated list with filtering & search | Authenticated |
| **Agreements**| `POST` | `/agreements` | Create draft agreement (Wizard save) | Authenticated |
| **Agreements**| `POST` | `/agreements/bulk` | Bulk mutate agreements (archive, unarchive, delete-draft) | Creator / Admin |
| **Agreements**| `GET` | `/agreements/:id` | Get full agreement details, clauses, parties | Authenticated |
| **Agreements**| `PUT` | `/agreements/:id` | Update agreement details and clauses (Drafts only)| Creator / Admin |
| **Agreements**| `PATCH`| `/agreements/:id/status` | Execute state transition (Send, Cancel) | Creator / Admin |
| **Agreements**| `POST` | `/agreements/:id/duplicate`| Clone existing agreement into a new draft | Authenticated |
| **Agreements**| `POST` | `/agreements/:id/archive` | Archive agreement (hide from active views) | Creator / Admin |
| **Agreements**| `POST` | `/agreements/:id/unarchive` | Unarchive agreement | Creator / Admin |
| **Agreements**| `DELETE`| `/agreements/:id` | Delete draft agreement (Draft only, no audit) | Creator / Admin |
| **Agreements**| `POST` | `/agreements/:id/documents/pdf` | Request idempotent compiled PDF document generation | Authenticated |
| **Agreements**| `GET` | `/agreements/:id/documents` | List compiled PDF documents & attachments for agreement | Authenticated |
| **Agreements**| `GET` | `/agreements/:id/audit` | Fetch complete tamper-evident audit trail | Authenticated |
| **Documents** | `GET` | `/documents` | Paginated organization document library | Authenticated |
| **Documents** | `GET` | `/documents/:id` | Retrieve status, page count, and metadata of document | Authenticated |
| **Documents** | `GET` | `/documents/:id/download` | Generate short-lived presigned download URL for document | Authenticated |
| **Parties** | `POST` | `/agreements/:id/parties/:partyId/invite` | Send initial invitation email to participant | Creator / Admin |
| **Parties** | `POST` | `/agreements/:id/parties/:partyId/resend-invite` | Resend invitation email | Creator / Admin |
| **Parties** | `DELETE`| `/agreements/:id/parties/:partyId/invite` | Revoke invitation token | Creator / Admin |
| **Documents** | `POST` | `/agreements/:id/documents` | Upload supplementary document attachment | Creator / Admin |
| **Documents** | `GET` | `/agreements/:id/documents` | List all documents and versions for agreement | Authenticated |
| **Documents** | `GET` | `/agreements/:id/documents/:docId/download` | Get authenticated short-lived download URL | Authenticated |
| **Documents** | `DELETE`| `/agreements/:id/documents/:docId` | Delete supplementary attachment | Creator / Admin |
| **Versions** | `GET` | `/agreements/:id/versions` | List snapshot version history | Authenticated |
| **Versions** | `GET` | `/agreements/:id/versions/:versionNumber` | Get snapshot payload for specific version | Authenticated |
| **Signing** | `GET` | `/signing/invitation/:token` | Validate token & fetch agreement for signing | Public (Hashed) |
| **Signing** | `POST` | `/signing/consent` | Record affirmative electronic consent | Public (Hashed) |
| **Signing** | `POST` | `/signing/sign` | Submit electronic signature | Public (Hashed) |
| **Signing** | `POST` | `/signing/decline` | Decline agreement with reason | Public (Hashed) |
| **Reminders** | `GET` | `/agreements/:id/reminders` | List scheduled reminders for agreement | Creator / Admin |
| **Reminders** | `POST` | `/agreements/:id/reminders` | Schedule manual reminder for pending party | Creator / Admin |
| **Reminders** | `DELETE`| `/reminders/:id` | Cancel a scheduled reminder | Creator / Admin |
| **Notifications**|`GET`| `/notifications` | List user in-app notifications | Authenticated |
| **Notifications**|`PATCH`| `/notifications/:id/read` | Mark single notification as read | Authenticated |
| **Notifications**|`POST`| `/notifications/read-all`| Mark all notifications as read | Authenticated |
| **AI** | `GET` | `/ai/conversations` | List user AI assistant conversation threads | Authenticated |
| **AI** | `GET` | `/ai/conversations/:id` | Get message history for conversation thread | Authenticated |
| **AI** | `DELETE`| `/ai/conversations/:id` | Delete conversation thread | Authenticated |
| **AI** | `POST` | `/ai/draft-clause` | Generate legal clause from prompt | Authenticated |
| **AI** | `POST` | `/ai/explain-clause`| Translate legalese clause into plain English| Authenticated |
| **AI** | `POST` | `/ai/summarize` | Executive summary of agreement terms | Authenticated |
| **AI** | `POST` | `/ai/review-risks` | Identify missing standard clauses & risks | Authenticated |

---

## 3. Detailed Request / Response Payloads (Sample Contracts)

### 3.1 Health Check

#### `GET /api/v1/health`
- **Access Control:** Public
- **Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "timestamp": "2026-11-26T06:50:00.000Z",
    "services": {
      "database": "connected",
      "redis": "connected",
      "storage": "connected"
    }
  },
  "message": "All system services operational."
}
```
- **Error Codes:** `503 Service Unavailable` if PostgreSQL, Redis, or S3 connection fails.

---

### 3.2 Authentication & Sessions

#### `POST /api/v1/auth/register`
- **Access Control:** Public
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`
- **Request Body:**
```json
{
  "email": "alex.rivera@example.com",
  "password": "SecurePassword!2026",
  "firstName": "Alex",
  "lastName": "Rivera",
  "organizationName": "Rivera Consulting"
}
```
- **Response Body (201 Created):**
```json
{
  "success": true,
  "data": {
    "message": "If this email is not already registered, a verification link has been sent."
  }
}
```
- **Anti-Enumeration:** Always returns the same 201 message even if the email already exists.
- **Error Codes:** `400 Bad Request` (Password < 10 characters or too common).

#### `POST /api/v1/auth/login`
- **Access Control:** Public
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`
- **Request Body:**
```json
{
  "email": "alex.rivera@example.com",
  "password": "SecurePassword!2026"
}
```
- **Response Headers:**  
  `Set-Cookie: access_token=eyJhbGciOi...; Path=/; HttpOnly; SameSite=Strict; Max-Age=900`  
  `Set-Cookie: refresh_token=sec_rf_...; Path=/api/v1/auth; HttpOnly; SameSite=Strict; Max-Age=1209600`  
  `Set-Cookie: csrf_token=...; Path=/; SameSite=Strict; Max-Age=1209600`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "c1f7b0a2-8923-4c91-b384-5a7e112d83b1",
      "email": "alex.rivera@example.com",
      "isEmailVerified": true,
      "profile": {
        "displayName": "Alex Rivera",
        "avatarUrl": "https://..."
      }
    }
  },
  "message": "Authentication successful. Session established."
}
```
- **Security Protections:**
  - Tokens are never returned in JSON response bodies.
  - Progressive lockout: 5 consecutive failed attempts lock the account for 15 minutes (`423 ACCOUNT_LOCKED`).
  - Unverified email accounts are blocked (`403 EMAIL_NOT_VERIFIED`).

#### `POST /api/v1/auth/refresh-token`
- **Access Control:** Public (requires `refresh_token` cookie and `X-CSRF-Token` header)
- **Response Headers:** Rotates `access_token` and `refresh_token` cookies with new cryptographically generated tokens in the same family.
- **Token Family Reuse Detection:** If a previously-rotated refresh token is presented again (indicating token compromise), all active sessions in the token family are immediately revoked and the request is rejected with `401 REFRESH_TOKEN_REUSE_DETECTED`.

#### `POST /api/v1/auth/verify-email`
- **Access Control:** Public
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`
- **Request Body:** `{ "token": "raw_hex_token_from_email" }`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "message": "Email verified successfully. You may now log in."
}
```
- **Error Codes:** `400 Bad Request` (Invalid or expired token).

#### `POST /api/v1/auth/resend-verification`
- **Access Control:** Public
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`
- **Request Body:** `{ "email": "alex.rivera@example.com" }`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "message": "If this email exists and is not verified, a new link has been sent."
  }
}
```
- **Anti-Enumeration:** Uniform response regardless of whether the email exists.

#### `POST /api/v1/auth/forgot-password`
- **Access Control:** Public
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`
- **Request Body:** `{ "email": "alex.rivera@example.com" }`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "message": "If an account exists with this email, a password reset link has been sent."
  }
}
```
- **Anti-Enumeration:** Uniform response regardless of whether the email exists.

#### `POST /api/v1/auth/reset-password`
- **Access Control:** Public
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`
- **Request Body:**
```json
{
  "token": "raw_hex_token_from_email",
  "password": "NewStrongPassword!2026"
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "message": "Password has been successfully reset. All existing sessions have been revoked."
}
```
- **Security Protections:** Enforces password minimum 10 characters and common-password blacklist check. All existing sessions in `user_sessions` are revoked immediately.

#### `POST /api/v1/auth/logout`
- **Access Control:** Authenticated
- **Response Headers:** Clears `access_token`, `refresh_token`, and `csrf_token` cookies (`Max-Age=0`).
- **Response Body (200 OK):**
```json
{
  "success": true,
  "message": "Session terminated successfully."
}
```

#### `GET /api/v1/auth/me`
- **Access Control:** Authenticated
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "c1f7b0a2-8923-4c91-b384-5a7e112d83b1",
    "email": "alex.rivera@example.com",
    "isEmailVerified": true,
    "profile": {
      "displayName": "Alex Rivera",
      "avatarUrl": "https://..."
    },
    "organization": {
      "id": "e4b2d8c1-1234-4567-89ab-cdef01234567",
      "name": "Acme Corporation",
      "role": "OWNER"
    }
  }
}
```

#### `GET /api/v1/auth/sessions`
- **Access Control:** Authenticated
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "id": "b3e2a1d0-9988-7766-5544-33221100aabb",
      "userAgent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      "ipAddress": "192.168.1.105",
      "isCurrentSession": true,
      "createdAt": "2026-11-26T05:30:00.000Z",
      "expiresAt": "2026-12-03T05:30:00.000Z"
    }
  ]
}
```

#### `DELETE /api/v1/auth/sessions/:id`
- **Access Control:** Authenticated
- **Response Body (200 OK):**
```json
{
  "success": true,
  "message": "Session revoked successfully."
}
```
- **Error Codes:** `404 Not Found`, `403 Forbidden` (Cannot revoke another user's session).

---

### 3.3 Public Digital Signing Portal

#### `GET /api/v1/signing/invitation/:token`
- **Access Control:** Public (Token resolved by SHA-256 hash lookup in database)
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "agreement": {
      "id": "f8e7d6c5-b4a3-2109-8765-fedcba987654",
      "title": "Master Services Agreement - Q3 Development",
      "creatorName": "Alex Rivera",
      "status": "AWAITING_SIGNATURES",
      "expirationDate": "2026-12-15",
      "clauses": [
        {
          "sectionNumber": "1.0",
          "title": "Scope of Work",
          "content": "Contractor shall provide software design and engineering services."
        }
      ],
      "paymentTerms": {
        "totalAmount": 15000.00,
        "currency": "USD"
      }
    },
    "signer": {
      "partyId": "9a8b7c6d-5e4f-3a2b-1c0d-ef9876543210",
      "name": "TechVentures Global Inc.",
      "email": "procurement@techventures.com",
      "hasConsent": false
    }
  }
}
```
- **Error Codes:** `404 Not Found` (Invalid or expired token), `410 Gone` (Agreement already completed, expired, or cancelled).

#### `POST /api/v1/signing/sign`
- **Access Control:** Public (Token resolved via SHA-256 hash)
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`
- **Request Body:**
```json
{
  "token": "sec_tok_89fa32bc10de7890fe",
  "signatureType": "DRAWN",
  "signatureData": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
  "typedSignatureText": null,
  "consentAcknowledged": true,
  "consentStatement": "I consent to transact electronically and to apply my electronic signature to this document."
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "status": "SIGNED",
    "signedAt": "2026-11-26T06:55:30.123Z",
    "allSignersCompleted": true,
    "downloadUrl": "/api/v1/agreements/f8e7d6c5-b4a3-2109-8765-fedcba987654/documents/doc-executed/download"
  },
  "message": "Signature verified and recorded successfully."
}
```
- **Error Codes:** `400 Bad Request` (Missing consent or signature payload), `409 Conflict` (Simultaneous signing race detected; transaction aborted and rolled back), `410 Gone` (Agreement expired).

---

### 3.6 AI Agreement Assistant

#### `POST /api/v1/ai/explain-clause`
- **Access Control:** Authenticated
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`
- **Request Body:**
```json
{
  "clauseText": "Each party shall indemnify, defend, and hold harmless the other party and its officers, directors, employees, and agents from and against any third-party claims arising out of gross negligence or willful misconduct."
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "summary": "Both parties agree to cover legal costs and liabilities if sued by a third party because of intentional wrongdoing or extreme recklessness.",
    "keyObligations": [
      "Pay legal fees if a lawsuit occurs due to your intentional misconduct.",
      "Cover damages if proven grossly negligent."
    ],
    "riskLevel": "MODERATE",
    "disclaimer": "Disclaimer: Agree2Met AI provides informational assistance only and does not constitute formal legal advice. Consult licensed legal counsel."
  }
}
```
- **Error Codes:** `400 Bad Request` (Empty clause), `429 Too Many Requests` (AI usage quota reached), `503 Service Unavailable` (Upstream AI provider error).

---

### 3.7 Agreement Management, Search & PDF Generation Engines (Phase 6)

#### `POST /api/v1/agreements/bulk`
- **Access Control:** Authenticated (Requires Creator role for drafts/archive or Org Admin)
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`, `X-Organization-ID: <org_id>`
- **Request Body:**
```json
{
  "action": "archive",
  "agreementIds": [
    "c8a14963-3d0d-45bf-a621-e8d1976a26df",
    "f1b8022a-cf3c-41ad-a2f0-7b2432924fa6"
  ]
}
```
*Allowed actions:* `"archive"`, `"unarchive"`, `"delete-draft"`.
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "action": "archive",
    "successCount": 2,
    "failureCount": 0,
    "successful": [
      "c8a14963-3d0d-45bf-a621-e8d1976a26df",
      "f1b8022a-cf3c-41ad-a2f0-7b2432924fa6"
    ],
    "failed": []
  },
  "message": "Bulk archive completed: 2 succeeded, 0 failed."
}
```
- **Error Codes:** `400 Bad Request` (Invalid action or empty list), `403 Forbidden` (Insufficient permissions).

---

#### `POST /api/v1/agreements/:id/documents/pdf`
- **Access Control:** Authenticated (Member of tenant organization)
- **Request Headers:** `Content-Type: application/json`, `X-Requested-With: XMLHttpRequest`, `X-Organization-ID: <org_id>`
- **Request Body (Optional):**
```json
{
  "versionNumber": 1,
  "templateVersion": "standard"
}
```
- **Response Body (202 Accepted if queued / 200 OK if already generated):**
```json
{
  "success": true,
  "data": {
    "id": "761c56cb-efd9-4824-9dfa-977ca226d97e",
    "organizationId": "1b582697-3f9e-4c7b-b5d7-b3531bfa2b73",
    "agreementId": "c8a14963-3d0d-45bf-a621-e8d1976a26df",
    "agreementVersionId": "486c9d72-b8d4-4ae4-bd2e-503ce37c0908",
    "documentType": "GENERATED_PDF",
    "status": "PROCESSING",
    "storageKey": null,
    "fileSizeBytes": null,
    "sha256": null,
    "pageCount": null,
    "requestedBy": "00000000-0000-0000-0000-000000000001",
    "templateVersion": "standard",
    "generatedAt": null,
    "createdAt": "2026-11-28T18:15:20.123Z"
  },
  "message": "PDF compilation initiated."
}
```
- **Error Codes:** `404 Not Found` (Agreement or version not found), `403 Forbidden` (Cross-tenant access).

---

#### `GET /api/v1/documents/:id`
- **Access Control:** Authenticated (Member of tenant organization)
- **Request Headers:** `X-Organization-ID: <org_id>`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "761c56cb-efd9-4824-9dfa-977ca226d97e",
    "organizationId": "1b582697-3f9e-4c7b-b5d7-b3531bfa2b73",
    "agreementId": "c8a14963-3d0d-45bf-a621-e8d1976a26df",
    "agreementVersionId": "486c9d72-b8d4-4ae4-bd2e-503ce37c0908",
    "documentType": "GENERATED_PDF",
    "status": "READY",
    "storageKey": "documents/1b582697-3f9e-4c7b-b5d7-b3531bfa2b73/c8a14963-3d0d-45bf-a621-e8d1976a26df/v1-pdf-standard.pdf",
    "fileSizeBytes": 54829,
    "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "pageCount": 3,
    "requestedBy": "00000000-0000-0000-0000-000000000001",
    "templateVersion": "standard",
    "generatedAt": "2026-11-28T18:15:23.456Z",
    "createdAt": "2026-11-28T18:15:20.123Z",
    "agreement": {
      "id": "c8a14963-3d0d-45bf-a621-e8d1976a26df",
      "referenceNumber": "A2M-2026-0001",
      "title": "Master Services Agreement",
      "status": "DRAFT"
    },
    "agreementVersion": {
      "versionNumber": 1,
      "createdAt": "2026-11-28T18:00:00.000Z"
    }
  }
}
```

---

#### `GET /api/v1/documents/:id/download`
- **Access Control:** Authenticated (Member of tenant organization)
- **Request Headers:** `X-Organization-ID: <org_id>`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "downloadUrl": "http://127.0.0.1:9000/agree2met-dev/documents/...?...X-Amz-Signature=...",
    "filename": "Agreement_A2M-2026-0001_v1.pdf"
  }
}
```
*Note:* The presigned download URL expires in 300 seconds (5 minutes) and enforces `Content-Disposition: attachment; filename="<sanitized_name>"`.

---

#### `GET /api/v1/documents`
- **Access Control:** Authenticated (Member of tenant organization)
- **Query Parameters:** `page` (default 1), `limit` (default 10, max 100), `status` (`PENDING`, `PROCESSING`, `READY`, `FAILED`), `search` (filter on agreement title or reference number).
- **Request Headers:** `X-Organization-ID: <org_id>`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "id": "761c56cb-efd9-4824-9dfa-977ca226d97e",
      "organizationId": "1b582697-3f9e-4c7b-b5d7-b3531bfa2b73",
      "agreementId": "c8a14963-3d0d-45bf-a621-e8d1976a26df",
      "documentType": "GENERATED_PDF",
      "status": "READY",
      "fileSizeBytes": 54829,
      "pageCount": 3,
      "templateVersion": "standard",
      "generatedAt": "2026-11-28T18:15:23.456Z",
      "agreement": {
        "id": "c8a14963-3d0d-45bf-a621-e8d1976a26df",
        "referenceNumber": "A2M-2026-0001",
        "title": "Master Services Agreement",
        "status": "DRAFT"
      }
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "limit": 10,
    "totalPages": 1
  }
}
```

---

#### `GET /api/v1/agreements` (PostgreSQL Trigram GIN Search)
- **Access Control:** Authenticated
- **Query Parameters:**
  - `q`: Search query matched across agreement title, reference number, counterparty name, and counterparty company name. Uses PostgreSQL `pg_trgm` GIN indexes. Special SQL wildcard characters (`%`, `_`, `\`) are strictly escaped.
  - `sortBy`: `'createdAt'`, `'title'`, `'status'`, `'expirationDate'`, `'referenceNumber'`, or `'relevance'`.
  - `sortOrder`: `'asc'` or `'desc'`.
  - `page`, `limit`, `status`, `categoryId`, `from`, `to`.
- **Response Body (200 OK):** Returns paginated list of matching agreements and `meta` pagination envelope.

---

## 9. Collaboration & Electronic Signing APIs (Phase 7)

### 9.1 Creator Collaboration Endpoints

#### `POST /api/v1/agreements/:id/send`
- **Access Control:** Authenticated (Owner, Admin, or Draft Creator)
- **Description:** Freezes agreement content into an immutable version snapshot, generates 32-byte cryptographically secure random invitation tokens, hashes tokens via SHA-256 for database persistence, transitions status to `AWAITING_SIGNATURES`, and dispatches initial invitations (PARALLEL: all signers; SEQUENTIAL: first sequence tier only).
- **Request Headers:** `X-Organization-ID: <org_id>`
- **Request Body:**
```json
{
  "expiryDays": 30,
  "message": "Please review and execute the Master Services Agreement."
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "agreement": {
      "id": "c8a14963-3d0d-45bf-a621-e8d1976a26df",
      "status": "AWAITING_SIGNATURES",
      "rowVersion": 2
    },
    "invitationsSent": 2,
    "totalSigners": 2
  },
  "message": "Agreement sent for signature. 2 invitations dispatched."
}
```

---

#### `POST /api/v1/agreements/:id/invitations/:partyId/resend`
- **Access Control:** Authenticated (Tenant Member)
- **Description:** Rotates invitation token, invalidates old token, sets new 30-day expiration, enforces a 10-minute cooldown (returns 429 `COOLDOWN_ACTIVE` if called within 10 minutes of previous dispatch), and sends email via BullMQ.
- **Request Headers:** `X-Organization-ID: <org_id>`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "invitation": {
      "id": "party-uuid",
      "status": "SENT",
      "sentAt": "2026-11-29T18:00:00.000Z"
    }
  },
  "message": "Invitation resent successfully."
}
```

---

#### `DELETE /api/v1/agreements/:id/invitations/:partyId`
- **Access Control:** Authenticated (Owner, Admin, or Creator)
- **Description:** Revokes outstanding invitation for a counterparty, transitions party request status to `REVOKED`, nullifies tokens, and appends `INVITATION_REVOKED` to audit trail.
- **Request Headers:** `X-Organization-ID: <org_id>`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": { "success": true },
  "message": "Invitation revoked successfully."
}
```

---

#### `GET /api/v1/agreements/:id/signing-status`
- **Access Control:** Authenticated (Tenant Member)
- **Description:** Returns live participation status across all parties. Never exposes raw invitation tokens, token hashes, or access codes.
- **Request Headers:** `X-Organization-ID: <org_id>`
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "agreementId": "c8a14963-3d0d-45bf-a621-e8d1976a26df",
    "status": "AWAITING_SIGNATURES",
    "totalSignersCount": 2,
    "completedSignersCount": 1,
    "participants": [
      {
        "id": "party-1-uuid",
        "name": "Alex Morgan",
        "email": "alex@client.com",
        "role": "SIGNER",
        "signingSequence": 1,
        "status": "SIGNED",
        "sentAt": "2026-11-29T10:00:00.000Z",
        "firstViewedAt": "2026-11-29T10:15:00.000Z",
        "consentedAt": "2026-11-29T10:16:00.000Z",
        "signedAt": "2026-11-29T10:20:00.000Z",
        "canResend": false,
        "cooldownRemainingSeconds": 0
      },
      {
        "id": "party-2-uuid",
        "name": "Jordan Lee",
        "email": "jordan@vendor.com",
        "role": "SIGNER",
        "signingSequence": 2,
        "status": "SENT",
        "sentAt": "2026-11-29T10:20:00.000Z",
        "firstViewedAt": null,
        "consentedAt": null,
        "signedAt": null,
        "canResend": true,
        "cooldownRemainingSeconds": 0
      }
    ]
  }
}
```

---

#### `POST /api/v1/agreements/:id/cancel`
- **Access Control:** Authenticated (Owner, Admin, or Creator)
- **Description:** Immediately revokes all active signing requests, transitions agreement status to `CANCELLED`, records cancellation reason, and appends `AGREEMENT_CANCELLED` to audit trail.
- **Request Headers:** `X-Organization-ID: <org_id>`
- **Request Body:**
```json
{
  "reason": "Commercial renegotiation in progress"
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "agreement": {
      "id": "c8a14963-3d0d-45bf-a621-e8d1976a26df",
      "status": "CANCELLED",
      "cancellationReason": "Commercial renegotiation in progress"
    }
  },
  "message": "Agreement cancelled successfully."
}
```

---

### 9.2 Public Signing Portal Endpoints

Public signing endpoints are unauthenticated (no login session required) and protected via signing tokens delivered in request body or `X-Signing-Token` header. Rate limiting: 30 requests/minute per IP (`signingRateLimiter`).

#### `POST /api/v1/signing/open`
- **Description:** Resolves signing invitation by hashing incoming token and matching `invitationTokenHash`. Enforces token expiration, access code verification (5 attempts max before lockout), records `firstViewedAt` on initial visit, and sets security headers `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.
- **Request Body:**
```json
{
  "token": "4a8c9e...",
  "accessCode": "123456"
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "session": {
      "participantId": "party-uuid",
      "name": "Alex Morgan",
      "email": "alex@client.com",
      "role": "SIGNER",
      "status": "VIEWED",
      "signingSequence": 1,
      "requiresAccessCode": false,
      "hasConsented": false,
      "hasSigned": false,
      "document": {
        "id": "agr-uuid",
        "referenceNumber": "A2M-2026-0001",
        "title": "Master Services Agreement",
        "clauses": [ ... ],
        "parties": [ ... ]
      },
      "consentText": "I consent to transact electronically and to apply my electronic signature to this document."
    }
  }
}
```

---

#### `POST /api/v1/signing/consent`
- **Description:** Records affirmative electronic signature disclosure consent with timestamp and SHA-256 hash.
- **Request Body:**
```json
{
  "token": "4a8c9e..."
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "success": true,
    "consentedAt": "2026-11-29T10:16:00.000Z"
  },
  "message": "Electronic consent recorded successfully."
}
```

---

#### `POST /api/v1/signing/sign`
- **Description:** Electronically signs agreement. Uses interactive database transaction with `SELECT ... FOR UPDATE` row locking to guarantee serial execution. Stores signature image in private S3 bucket (`signatures/:orgId/:agrId/:partyId.png`), hashes image and canonical document, appends `AGREEMENT_SIGNED` audit event, advances sequential queue (if applicable), and transitions agreement to `COMPLETED` when last signer signs (enqueuing executed PDF job).
- **Request Body:**
```json
{
  "token": "4a8c9e...",
  "signatureType": "DRAWN",
  "signatureImageBase64": "data:image/png;base64,iVBORw0KGgo..."
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "success": true,
    "status": "COMPLETED",
    "signedAt": "2026-11-29T10:20:00.000Z"
  },
  "message": "Document successfully signed."
}
```

---

#### `POST /api/v1/signing/decline`
- **Description:** Declines to sign the agreement. Minimum 5-character reason required. Transitions agreement to `REJECTED`, revokes remaining outstanding invitation tokens, and appends `AGREEMENT_DECLINED` audit event.
- **Request Body:**
```json
{
  "token": "4a8c9e...",
  "reason": "Payment milestones in Section 3 are unacceptable."
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "success": true,
    "status": "REJECTED",
    "declinedAt": "2026-11-29T10:25:00.000Z"
  },
  "message": "Agreement declined."
}
```

---

#### `POST /api/v1/signing/review`
- **Description:** Reviewer/Approver submits decision (`APPROVED` or `CHANGES_REQUESTED`) with optional commentary.
- **Request Body:**
```json
{
  "token": "4a8c9e...",
  "decision": "APPROVED",
  "comment": "All commercial terms verified."
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "success": true,
    "decision": "APPROVED"
  },
  "message": "Review submitted successfully."
}
```

---

#### `POST /api/v1/signing/download`
- **Description:** Returns a 5-minute presigned download URL for the final executed PDF. Accessible only when agreement is `COMPLETED`.
- **Request Body:**
```json
{
  "token": "4a8c9e..."
}
```
- **Response Body (200 OK):**
```json
{
  "success": true,
  "data": {
    "downloadUrl": "http://localhost:9000/agree2met-dev/documents/...presigned...",
    "expiresIn": 300
  }
}
```

---

## 10. Notifications, Preferences & Scheduled Reminders APIs (Phase 8)

All endpoints below require an authenticated cookie session (`authenticate`), `requireOrgMember` (except `/organizations/:id/reminder-defaults`, which validates direct membership in `:id`), `X-Requested-With: XMLHttpRequest`, and CSRF double-submit cookies on mutations (`POST`, `PUT`, `DELETE`). All notifications, preferences, and reminders are strictly scoped to `(organization_id, user_id)`.

| Method | Path | Role / Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/notifications` | Any org member (own rows) | Cursor-paginated feed (`?cursor=&limit=&unreadOnly=&eventType=`) |
| `GET` | `/api/v1/notifications/unread-count` | Any org member (own count) | Returns `{ unreadCount }` with `ETag`; supports `If-None-Match` → `304 Not Modified` |
| `POST` | `/api/v1/notifications/:id/read` | Owner of notification | Marks single notification read (`isRead: true`, `readAt`) |
| `POST` | `/api/v1/notifications/:id/unread` | Owner of notification | Marks single notification unread (`isRead: false`, `readAt: null`) |
| `POST` | `/api/v1/notifications/read-all` | Any org member (own rows) | Bulk marks all unread notifications in active org as read |
| `DELETE` | `/api/v1/notifications/:id` | Owner of notification | Soft-archives (`archivedAt`) a single notification |
| `GET` | `/api/v1/notifications/preferences` | Any org member | Returns 14-event In-App/Email matrix, settings (`timezone`, `digestMode`, `digestHour`, quiet hours), and locked security notice |
| `PUT` | `/api/v1/notifications/preferences` | Any org member | Updates settings & per-event toggles (`timezone` validated as IANA, `HH:mm` times); rejects turning off security emails |
| `GET` | `/api/v1/agreements/:id/reminders` | Any org member | Lists automatic and manual reminders for agreement `:id` |
| `POST` | `/api/v1/agreements/:id/reminders` | `OWNER`, `ADMIN`, or creator `MEMBER` | Schedules a manual reminder (`SIGNER` party or `CREATOR`); rate-limited (`20/min/org+user`) |
| `GET` | `/api/v1/reminders` | Any org member | Org calendar/deadlines reminder feed (`?from=&to=&status=&limit=`) |
| `DELETE` | `/api/v1/reminders/:id` | `OWNER`, `ADMIN`, or creator `MEMBER` | Cancels a pending reminder and appends `REMINDER_CANCELLED` audit event |
| `GET` | `/api/v1/organizations/:id/reminder-defaults` | Any org member of `:id` | Returns org auto-reminder schedule (`enabled`, `signingReminderDays`, `expirationReminderDays`, `maxDailyPerSigner`, `defaultSendHour`) |
| `PUT` | `/api/v1/organizations/:id/reminder-defaults` | `OWNER` or `ADMIN` of `:id` | Updates organization reminder defaults and records `ActivityLog` entry |

---

## 11. AI Agreement Assistant & Organization AI Settings APIs (Phase 9)

All `/api/v1/ai/*` endpoints require `authenticate`, `requireOrgMember`, CSRF headers on mutations (`X-Requested-With: XMLHttpRequest` + double-submit `X-CSRF-Token`), and an organization with `ai_enabled = true` (`organization_ai_settings` defaults to `false` for all organizations).

### Error Codes
| HTTP | Code | Meaning |
|---|---|---|
| `403` | `AI_DISABLED_FOR_ORGANIZATION` | Organization has not enabled AI features in Settings -> Organization |
| `403` | `FORBIDDEN` | Insufficient role (e.g., `VIEWER` calling `/ai/draft-clause` or non-admin updating org AI settings) |
| `413` | `AI_INPUT_TOO_LARGE` | Combined redacted input + history exceeds `AI_MAX_INPUT_CHARS` (default `60,000`) |
| `429` | `AI_RATE_LIMIT_EXCEEDED` / `AI_ORG_DAILY_QUOTA_EXCEEDED` | Exceeded user hourly (`20/hr`) or org daily (`200/day`) limit; includes `Retry-After` header |
| `502` | `AI_BAD_OUTPUT` | Upstream response failed schema validation even after single JSON repair retry |
| `503` | `AI_NOT_CONFIGURED` | Real provider enabled without `AI_API_KEY` or `AI_MODEL` configured on server |
| `503` | `AI_CIRCUIT_OPEN` | Provider circuit breaker open after 5 consecutive upstream failures; includes `Retry-After` |
| `504` | `AI_TIMEOUT` | Upstream provider request exceeded 45s timeout or was aborted on client disconnect |

### Endpoints

| Method | Path | Role / Access | Description |
|---|---|---|---|
| `POST` | `/api/v1/ai/draft-clause` | `OWNER`, `ADMIN`, `MEMBER` | Generates structured clause draft (`title`, `clauseText`, `explanation`, `cautions`) + server disclaimer |
| `POST` | `/api/v1/ai/explain-clause` | Any org member (`VIEWER`+) | Plain-language explanation grounded strictly in supplied clause text + source-grounding note |
| `POST` | `/api/v1/ai/summarize` | Any org member (`VIEWER`+) | Summarizes redacted agreement / draft context into structured key terms and roles |
| `POST` | `/api/v1/ai/review-risks` | Any org member (`VIEWER`+) | Identifies risks + deterministic `missingSections` computed from `category_checklists` in code |
| `POST` | `/api/v1/ai/chat` | Any org member (`VIEWER`+) | Multi-turn context-aware agreement assistant (`conversationId` continuity, off-topic polite refusal) |
| `GET` | `/api/v1/ai/conversations` | Owner of conversations in active org | Cursor-paginated conversation history (`?cursor=&limit=`) |
| `GET` | `/api/v1/ai/conversations/:id` | Owner of conversation in active org | Returns conversation metadata + ordered `ai_messages` (`404` for cross-org / other-user) |
| `PATCH` | `/api/v1/ai/conversations/:id` | Owner of conversation in active org | Renames conversation title (HTML-sanitized) |
| `DELETE` | `/api/v1/ai/conversations/:id` | Owner of conversation in active org | **Hard-deletes** conversation and cascades deletion of all child `ai_messages` (`ON DELETE CASCADE`) |
| `POST` | `/api/v1/ai/messages/:id/feedback` | Owner of message's conversation | Records `UP`, `DOWN`, or `null` message feedback |
| `GET` | `/api/v1/organizations/:id/ai-settings` | Any active member of `:id` | Returns `aiEnabled`, `dataNoticeVersion`, privacy disclosure, and configured quota limits |
| `PUT` | `/api/v1/organizations/:id/ai-settings` | `OWNER` or `ADMIN` of `:id` | Toggles `aiEnabled` (`enabledBy`, `enabledAt`, `dataNoticeVersion`) and writes `ActivityLog` |

---

## 12. Advanced Document Management, Version Diff/Restore & Integrity APIs (Phase 10)

All authenticated endpoints require `authenticate`, `requireOrgMember` (except `/organizations/:id/storage-settings`, which checks direct membership in `:id`), `X-Requested-With: XMLHttpRequest`, and double-submit `X-CSRF-Token` headers on mutating routes. Responses enforce `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store` on presigned downloads.

### Attachment & Storage Error Codes
| HTTP | Code | Meaning |
|---|---|---|
| `400` | `INVALID_FILE_TYPE` / `VALIDATION_ERROR` | Disallowed extension, `.svg`, spoofed magic bytes, password-protected PDF, OOXML macro/XXE/OLE/External rel, zip bomb (`>50MB` uncompressed or `>50:1` ratio), or unsafe filename |
| `409` | `NOT_EDITABLE` | Upload or delete attempted after agreement left `DRAFT` / `PENDING_REVIEW` |
| `409` | `QUOTA_EXCEEDED` / `MAX_ATTACHMENTS_REACHED` | Organization byte quota or 20-attachment-per-agreement limit reached |
| `409` | `DUPLICATE_ATTACHMENT` | Active non-deleted attachment with identical SHA-256 already exists on agreement |
| `413` | `FILE_TOO_LARGE` | Streamed multipart upload exceeded org `maxUploadBytes` (default 10 MB) aborted mid-stream |
| `422` | `MALWARE_DETECTED` | Uploaded file flagged by ClamAV (`INFECTED`) and purged from S3 |
| `503` | `SCANNER_UNAVAILABLE` | `SCANNER_MODE=clamav` configured but ClamAV daemon could not complete `INSTREAM` scan |

### Endpoints
| Method | Path | Role / Access | Description |
|---|---|---|---|
| `POST` | `/api/v1/agreements/:id/attachments` | `OWNER`, `ADMIN`, `MEMBER` (`DRAFT`/`PENDING_REVIEW` only) | Streamed `busboy` multipart upload (`file`, ≤org limit) with early magic-byte check, `yauzl`/PDF/image sanitization, optional ClamAV `INSTREAM` scan, and SHA-256 manifest |
| `GET` | `/api/v1/agreements/:id/attachments` | Any org member (`VIEWER`+) | Lists active attachments with sanitized filenames, scan status, byte sizes, and SHA-256 checksums |
| `GET` | `/api/v1/agreements/:id/attachments/:attachmentId/download` | Any org member (`VIEWER`+) | Generates short-lived presigned S3 URL (`ExpiresIn <= 300s`); accepts `?disposition=inline` or `attachment` (`ResponseContentType` + RFC 5987 `ResponseContentDisposition`) |
| `DELETE` | `/api/v1/agreements/:id/attachments/:attachmentId` | `OWNER`, `ADMIN`, `MEMBER` (`DRAFT`/`PENDING_REVIEW` only) | Soft-deletes attachment (`deletedAt` + org `purgeRetentionDays` retention before BullMQ S3 purge) and appends audit event |
| `GET` | `/api/v1/documents/library` | Any org member (`VIEWER`+) | Unified paginated repository combining generated `PDF`s and `ATTACHMENT`s (`?kind=ALL|PDF|ATTACHMENT&search=&status=&page=&limit=`) |
| `GET` | `/api/v1/documents/storage-usage` | Any org member (`VIEWER`+) | Returns org used bytes, breakdown (`attachmentsBytes`, `documentsBytes`), counts, `quotaBytes`, `maxUploadBytes`, and `percentUsed` |
| `GET` | `/api/v1/organizations/:id/storage-settings` | Active member of `:id` | Returns org quota (`storageQuotaBytes`), `maxUploadBytes`, and `purgeRetentionDays` |
| `PUT` | `/api/v1/organizations/:id/storage-settings` | `OWNER` or `ADMIN` of `:id` | Updates storage quota/upload ceiling/retention days and writes `ActivityLog` entry |
| `POST` | `/api/v1/signing/attachments/:attachmentId/download` | Public signer with valid portal token (`POST` body `{ token }`) | Issues ≤300s presigned attachment download URL for an agreement's attached exhibits (`actorType: 'PARTY'`) |
| `GET` | `/api/v1/agreements/:id/versions/compare` | Any org member (`VIEWER`+) | Structured clause diff (`ADDED`, `REMOVED`, `MODIFIED`, `UNCHANGED`, word-level segments) and metadata delta (`?v1=&v2=`) |
| `POST` | `/api/v1/agreements/:id/versions/:versionNumber/restore` | `OWNER`, `ADMIN`, `MEMBER` | Restores version `vN` as an independent **new `DRAFT`** agreement (idempotent via `Idempotency-Key`; omits signatures/audit/attachments) |
| `POST` | `/api/v1/agreements/:id/integrity-check` | `OWNER`, `ADMIN`, `MEMBER` | Enqueues async `integrity-check-queue` verification (streamed S3 SHA-256, `contentHash`, audit `seq` chain continuity; `INTEGRITY_ALERT` on mismatch) |
| `GET` | `/api/v1/agreements/:id/integrity-checks` | Any org member (`VIEWER`+) | Lists recorded `IntegrityCheck` runs (`overallResult`: `OK`, `MISMATCH`, `MISSING`, `ERROR`) |



