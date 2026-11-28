-- CreateTable
CREATE TABLE "agreement_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "agreement_id" UUID NOT NULL,
    "agreement_version_id" UUID NOT NULL,
    "document_type" VARCHAR(50) NOT NULL DEFAULT 'GENERATED_PDF',
    "status" VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    "storage_key" VARCHAR(500),
    "file_size_bytes" BIGINT,
    "sha256" VARCHAR(64),
    "page_count" INTEGER,
    "error_code" VARCHAR(100),
    "error_message" TEXT,
    "requested_by" UUID NOT NULL,
    "template_version" VARCHAR(20) NOT NULL DEFAULT 'v1',
    "generated_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agreement_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_agreement_docs_org_status" ON "agreement_documents"("organization_id", "status");

-- CreateIndex
CREATE INDEX "idx_agreement_docs_agreement" ON "agreement_documents"("agreement_id");

-- CreateIndex
CREATE UNIQUE INDEX "agreement_documents_agreement_version_id_document_type_temp_key" ON "agreement_documents"("agreement_version_id", "document_type", "template_version");

-- AddForeignKey
ALTER TABLE "agreement_documents" ADD CONSTRAINT "agreement_documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_documents" ADD CONSTRAINT "agreement_documents_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_documents" ADD CONSTRAINT "agreement_documents_agreement_version_id_fkey" FOREIGN KEY ("agreement_version_id") REFERENCES "agreement_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_documents" ADD CONSTRAINT "agreement_documents_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "uq_agreement_party_email" RENAME TO "agreement_parties_agreement_id_email_key";

-- RenameIndex
ALTER INDEX "uq_agreement_version" RENAME TO "agreement_versions_agreement_id_version_number_key";

-- RenameIndex
ALTER INDEX "uq_audit_agreement_seq" RENAME TO "audit_events_agreement_id_seq_key";

-- RenameIndex
ALTER INDEX "uq_org_idempotency_key" RENAME TO "idempotency_keys_organization_id_key_key";

-- RenameIndex
ALTER INDEX "uq_org_reference_counter" RENAME TO "organization_reference_counters_organization_id_year_key";

-- PostgreSQL pg_trgm Extension & GIN Trigram Search Indexes
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "idx_agreements_title_trgm" ON "agreements" USING gin ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "idx_agreements_ref_trgm" ON "agreements" USING gin ("reference_number" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "idx_parties_name_trgm" ON "agreement_parties" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "idx_parties_company_trgm" ON "agreement_parties" USING gin ("company_name" gin_trgm_ops);
