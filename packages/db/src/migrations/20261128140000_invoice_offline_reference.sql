-- Preserve a device draft's provisional reference separately from its final
-- server invoice number. Existing invoices retain unknown offline provenance.
ALTER TABLE sales_invoice
	ADD COLUMN IF NOT EXISTS offline_reference text,
	ADD COLUMN IF NOT EXISTS offline_created_at timestamptz;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'sales_invoice'::regclass
			AND conname = 'sales_invoice_offline_reference_pair_valid'
	) THEN
		ALTER TABLE sales_invoice
			ADD CONSTRAINT sales_invoice_offline_reference_pair_valid
			CHECK (
				(offline_reference IS NULL AND offline_created_at IS NULL)
				OR (
					offline_reference IS NOT NULL
					AND offline_created_at IS NOT NULL
					AND offline_reference ~ '^OFF-[0-9]{8}-[0-9]{9}-[0-9A-F]{32}$'
					AND isfinite(offline_created_at)
				)
			);
	END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS sales_invoice_company_offline_reference_unique
	ON sales_invoice (company_id, offline_reference);
