ALTER TABLE "sales_invoices"
	ADD COLUMN IF NOT EXISTS "business_style" text,
	ADD COLUMN IF NOT EXISTS "terms" text,
	ADD COLUMN IF NOT EXISTS "osca_pwd_id_no" text,
	ADD COLUMN IF NOT EXISTS "cardholder_signature" text,
	ADD COLUMN IF NOT EXISTS "sc_pwd_discount" numeric(16, 2) NOT NULL DEFAULT 0,
	ADD COLUMN IF NOT EXISTS "withholding_tax" numeric(16, 2) NOT NULL DEFAULT 0,
	ADD COLUMN IF NOT EXISTS "additional_vat" numeric(16, 2) NOT NULL DEFAULT 0;

ALTER TABLE "sales_invoice_lines"
	ADD COLUMN IF NOT EXISTS "unit" text NOT NULL DEFAULT 'unit';

UPDATE "sales_invoices"
SET "additional_vat" = "output_vat_amount"
WHERE "additional_vat" = 0
	AND "output_vat_amount" > 0;
