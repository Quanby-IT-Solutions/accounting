DO $$ BEGIN
	CREATE TYPE "public"."looseleaf_journal_kind" AS ENUM (
		'sales_book',
		'cash_receipts',
		'purchases_book',
		'cash_disbursements'
	);
EXCEPTION
	WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "looseleaf_source_documents"
	ADD COLUMN IF NOT EXISTS "journal_kind" "looseleaf_journal_kind";

UPDATE "looseleaf_source_documents"
SET "journal_kind" = CASE
	WHEN "document_type" = 'purchase' THEN 'purchases_book'::looseleaf_journal_kind
	ELSE 'sales_book'::looseleaf_journal_kind
END
WHERE "journal_kind" IS NULL;

ALTER TABLE "looseleaf_source_documents"
	ALTER COLUMN "journal_kind" SET DEFAULT 'sales_book',
	ALTER COLUMN "journal_kind" SET NOT NULL;

DROP INDEX IF EXISTS "looseleaf_source_documents_company_reference_idx";

CREATE UNIQUE INDEX IF NOT EXISTS "looseleaf_source_documents_company_journal_reference_idx"
	ON "looseleaf_source_documents" USING btree ("company_id", "journal_kind", "reference_no");

CREATE INDEX IF NOT EXISTS "looseleaf_source_documents_company_journal_date_idx"
	ON "looseleaf_source_documents" USING btree ("company_id", "journal_kind", "document_date");
