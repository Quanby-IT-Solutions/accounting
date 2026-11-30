-- Reviewed catalog classifications and beneficiary verification are additive
-- evidence only. Existing catalog items and invoices are not reclassified.
ALTER TABLE products_services
	ADD COLUMN IF NOT EXISTS statutory_discount_classification jsonb;

ALTER TABLE sales_invoice
	ADD COLUMN IF NOT EXISTS statutory_benefit_verification jsonb;

ALTER TABLE sales_invoice_line
	ADD COLUMN IF NOT EXISTS exclude_from_statutory_benefit boolean NOT NULL DEFAULT false;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'products_services'::regclass
			AND conname = 'products_services_statutory_classification_object'
	) THEN
		ALTER TABLE products_services
			ADD CONSTRAINT products_services_statutory_classification_object
			CHECK (
				statutory_discount_classification IS NULL
				OR jsonb_typeof(statutory_discount_classification) = 'object'
			);
	END IF;
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'sales_invoice'::regclass
			AND conname = 'sales_invoice_statutory_verification_object'
	) THEN
		ALTER TABLE sales_invoice
			ADD CONSTRAINT sales_invoice_statutory_verification_object
			CHECK (
				statutory_benefit_verification IS NULL
				OR jsonb_typeof(statutory_benefit_verification) = 'object'
			);
	END IF;
END $$;
