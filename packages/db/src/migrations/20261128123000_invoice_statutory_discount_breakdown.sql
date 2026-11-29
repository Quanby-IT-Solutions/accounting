-- Preserve the verified calculation rate and amounts used by new statutory
-- discounts. No historical rate is inferred or existing financial row rewritten.
ALTER TABLE sales_invoice
	ADD COLUMN IF NOT EXISTS statutory_discount_breakdown jsonb;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'sales_invoice'::regclass
			AND conname = 'sales_invoice_statutory_discount_breakdown_array'
	) THEN
		ALTER TABLE sales_invoice
			ADD CONSTRAINT sales_invoice_statutory_discount_breakdown_array
			CHECK (
				statutory_discount_breakdown IS NULL
				OR jsonb_typeof(statutory_discount_breakdown) = 'array'
			);
	END IF;
END $$;
