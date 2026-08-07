ALTER TABLE "ap_supplier_invoices"
	ADD COLUMN IF NOT EXISTS "attachment_key" text,
	ADD COLUMN IF NOT EXISTS "attachment_url" text,
	ADD COLUMN IF NOT EXISTS "attachment_file_name" text,
	ADD COLUMN IF NOT EXISTS "attachment_mime_type" text,
	ADD COLUMN IF NOT EXISTS "attachment_size" integer;

ALTER TABLE "ap_supplier_invoices"
	DROP CONSTRAINT IF EXISTS "ap_supplier_invoices_attachment_size_check";

ALTER TABLE "ap_supplier_invoices"
	ADD CONSTRAINT "ap_supplier_invoices_attachment_size_check"
	CHECK ("attachment_size" IS NULL OR "attachment_size" >= 0);
