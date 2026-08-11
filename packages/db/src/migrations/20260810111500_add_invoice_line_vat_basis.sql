ALTER TABLE "sales_invoice_lines"
	ADD COLUMN IF NOT EXISTS "vat_inclusive" boolean NOT NULL DEFAULT true;
