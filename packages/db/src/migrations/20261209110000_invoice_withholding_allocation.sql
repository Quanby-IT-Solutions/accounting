ALTER TABLE sales_invoice
	ADD COLUMN IF NOT EXISTS withholding_tax_allocation jsonb;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'sales_invoice'::regclass
			AND conname = 'sales_invoice_withholding_allocation_object'
	) THEN
		ALTER TABLE sales_invoice
			ADD CONSTRAINT sales_invoice_withholding_allocation_object
			CHECK (withholding_tax_allocation IS NULL OR jsonb_typeof(withholding_tax_allocation) = 'object');
	END IF;
END $$;
