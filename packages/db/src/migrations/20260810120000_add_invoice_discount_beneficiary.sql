ALTER TABLE "sales_invoices"
	ADD COLUMN IF NOT EXISTS "discount_beneficiary_name" text,
	ADD COLUMN IF NOT EXISTS "discount_beneficiary_address" text;
