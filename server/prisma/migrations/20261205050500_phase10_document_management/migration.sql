-- Ensure PostgreSQL extensions required for composite trigram GIN indexes exist on clean empty databases
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "btree_gin";

-- AlterTable
ALTER TABLE "agreement_versions" ADD COLUMN     "canonical_version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "agreement_attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "agreement_id" UUID NOT NULL,
    "agreement_version_id" UUID,
    "uploaded_by" UUID NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "sanitized_filename" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(150) NOT NULL,
    "file_size_bytes" BIGINT NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "scan_status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "scanned_at" TIMESTAMPTZ,
    "deleted_at" TIMESTAMPTZ,
    "purge_after" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agreement_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrity_checks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "agreement_id" UUID NOT NULL,
    "requested_by" UUID,
    "trigger_source" VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
    "status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "overall_result" VARCHAR(30),
    "audit_chain_valid" BOOLEAN,
    "version_hashes_valid" BOOLEAN,
    "results" JSONB,
    "error_message" TEXT,
    "started_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integrity_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_storage_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "storage_quota_bytes" BIGINT NOT NULL DEFAULT 1073741824,
    "purge_retention_days" INTEGER NOT NULL DEFAULT 30,
    "max_upload_bytes" INTEGER NOT NULL DEFAULT 10485760,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_storage_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_attachments_org_ag_del" ON "agreement_attachments"("organization_id", "agreement_id", "deleted_at");

-- CreateIndex
CREATE INDEX "idx_attachments_purge" ON "agreement_attachments"("deleted_at", "purge_after");

-- CreateIndex
CREATE INDEX "idx_attachments_ag_sha256" ON "agreement_attachments"("agreement_id", "sha256");

-- CreateIndex
CREATE UNIQUE INDEX "uq_agreement_attachment_active_sha256" ON "agreement_attachments"("agreement_id", "sha256") WHERE "deleted_at" IS NULL;

-- CreateIndex
CREATE INDEX "idx_integrity_org_ag_created" ON "integrity_checks"("organization_id", "agreement_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_integrity_ag_status" ON "integrity_checks"("agreement_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "organization_storage_settings_organization_id_key" ON "organization_storage_settings"("organization_id");

-- CreateIndex
CREATE INDEX "idx_agreement_parties_name_trgm" ON "agreement_parties" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "idx_agreement_parties_company_trgm" ON "agreement_parties" USING GIN ("company_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "idx_agreements_org_title_trgm" ON "agreements" USING GIN ("organization_id" uuid_ops, "title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "idx_agreements_org_ref_trgm" ON "agreements" USING GIN ("organization_id" uuid_ops, "reference_number" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "agreement_attachments" ADD CONSTRAINT "agreement_attachments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_attachments" ADD CONSTRAINT "agreement_attachments_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_attachments" ADD CONSTRAINT "agreement_attachments_agreement_version_id_fkey" FOREIGN KEY ("agreement_version_id") REFERENCES "agreement_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_attachments" ADD CONSTRAINT "agreement_attachments_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_checks" ADD CONSTRAINT "integrity_checks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_checks" ADD CONSTRAINT "integrity_checks_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_checks" ADD CONSTRAINT "integrity_checks_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_storage_settings" ADD CONSTRAINT "organization_storage_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_storage_settings" ADD CONSTRAINT "organization_storage_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
