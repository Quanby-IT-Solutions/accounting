ALTER TABLE "companies"
	ADD COLUMN IF NOT EXISTS "zip_code" text NOT NULL DEFAULT '',
	ADD COLUMN IF NOT EXISTS "vat_taxpayer_classification" text NOT NULL DEFAULT 'small',
	ADD COLUMN IF NOT EXISTS "tax_relief" text NOT NULL DEFAULT 'no',
	ADD COLUMN IF NOT EXISTS "tax_relief_details" text;
