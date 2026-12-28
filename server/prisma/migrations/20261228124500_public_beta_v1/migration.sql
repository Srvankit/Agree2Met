-- Public Beta v1.0 additive migration.
-- Preserves all 37 existing tables, triggers, indexes, and data untouched.
-- Apply manually by owner on remote staging AFTER review; never run at Render startup.

CREATE TABLE "user_auth_identities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "provider_subject" VARCHAR(255) NOT NULL,
    "provider_email" VARCHAR(255) NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "linked_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ,

    CONSTRAINT "user_auth_identities_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "user_auth_identities_provider_check" CHECK ("provider" IN ('LOCAL', 'GOOGLE'))
);

CREATE UNIQUE INDEX "user_auth_identities_provider_provider_subject_key"
    ON "user_auth_identities"("provider", "provider_subject");

CREATE UNIQUE INDEX "user_auth_identities_user_id_provider_key"
    ON "user_auth_identities"("user_id", "provider");

CREATE INDEX "idx_auth_identities_user"
    ON "user_auth_identities"("user_id");

ALTER TABLE "user_auth_identities"
    ADD CONSTRAINT "user_auth_identities_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill any existing LOCAL users idempotently.
INSERT INTO "user_auth_identities" ("user_id", "provider", "provider_subject", "provider_email", "email_verified")
SELECT "id", 'LOCAL', "id"::text, "email", "is_email_verified"
FROM "users"
WHERE "password_hash" IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE TABLE "security_email_outbox" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "purpose" VARCHAR(40) NOT NULL,
    "recipient_email" VARCHAR(255) NOT NULL,
    "subject" VARCHAR(300) NOT NULL,
    "payload_json" JSONB NOT NULL DEFAULT '{}',
    "delivery_key" VARCHAR(220) NOT NULL,
    "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "next_retry_at" TIMESTAMPTZ,
    "sent_at" TIMESTAMPTZ,
    "last_error" VARCHAR(300),
    "expires_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_email_outbox_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "security_email_outbox_status_check"
      CHECK ("status" IN ('PENDING', 'SENT', 'RETRYABLE_FAILED', 'PERMANENT_FAILED', 'DUPLICATE_SUPPRESSED'))
);

CREATE UNIQUE INDEX "security_email_outbox_delivery_key_key"
    ON "security_email_outbox"("delivery_key");

CREATE INDEX "idx_security_email_outbox_status_retry"
    ON "security_email_outbox"("status", "next_retry_at");

CREATE INDEX "idx_security_email_outbox_recipient_purpose"
    ON "security_email_outbox"("recipient_email", "purpose", "created_at");

ALTER TABLE "security_email_outbox"
    ADD CONSTRAINT "security_email_outbox_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "vault_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "sanitized_filename" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(150) NOT NULL,
    "file_size_bytes" BIGINT NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "quarantine_key" VARCHAR(500),
    "scan_status" VARCHAR(32) NOT NULL DEFAULT 'PENDING_SCAN',
    "scan_detail" VARCHAR(200),
    "scanned_at" TIMESTAMPTZ,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vault_documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vault_documents_scan_status_check"
      CHECK ("scan_status" IN ('PENDING_SCAN', 'CLEAN', 'INFECTED', 'SCAN_ERROR')),
    CONSTRAINT "vault_documents_size_positive_check"
      CHECK ("file_size_bytes" > 0)
);

CREATE INDEX "idx_vault_docs_owner_deleted_created"
    ON "vault_documents"("owner_user_id", "deleted_at", "created_at");

CREATE INDEX "idx_vault_docs_org_deleted"
    ON "vault_documents"("organization_id", "deleted_at");

CREATE INDEX "idx_vault_docs_scan_status_created"
    ON "vault_documents"("scan_status", "created_at");

ALTER TABLE "vault_documents"
    ADD CONSTRAINT "vault_documents_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "vault_documents"
    ADD CONSTRAINT "vault_documents_owner_user_id_fkey"
    FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "storage_deletion_outbox" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "storage_key" VARCHAR(500) NOT NULL,
    "file_size_bytes" BIGINT NOT NULL DEFAULT 0,
    "reason" VARCHAR(40) NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "last_error" VARCHAR(200),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "storage_deletion_outbox_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "storage_deletion_outbox_status_check"
      CHECK ("status" IN ('PENDING', 'DELETED', 'FAILED'))
);

CREATE INDEX "idx_storage_deletion_outbox_status_created"
    ON "storage_deletion_outbox"("status", "created_at");
