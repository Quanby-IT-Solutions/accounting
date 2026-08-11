ALTER TABLE "sales_invoices"
	ADD COLUMN IF NOT EXISTS "document_type" "series_doc_type" NOT NULL DEFAULT 'sales_invoice';

UPDATE "sales_invoices"
SET "document_type" = 'sales_invoice'
WHERE "document_type" IS NULL;
