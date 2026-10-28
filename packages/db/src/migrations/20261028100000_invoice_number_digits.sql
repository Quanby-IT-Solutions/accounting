-- Keep invoice formatting consistent across all of a company's template layouts.
ALTER TABLE companies
	ADD COLUMN IF NOT EXISTS invoice_number_digits integer NOT NULL DEFAULT 6;

-- Schema push can add the column before custom migrations run. Record the
-- initialization on this column so subsequent runs preserve deliberate choices.
DO $$
BEGIN
	IF COALESCE(col_description(
		'companies'::regclass,
		(SELECT attnum FROM pg_attribute
		 WHERE attrelid = 'companies'::regclass AND attname = 'invoice_number_digits')
	), '') NOT LIKE '%Legacy widths initialized by 20261028100000.%' THEN
		UPDATE companies AS company
		SET invoice_number_digits = LEAST(12, GREATEST(
			6,
			company.invoice_number_digits,
			COALESCE((
				SELECT MAX(length(series.next_no::text))
				FROM document_series AS series
				WHERE series.company_id = company.id
					AND series.document_type IN ('invoice', 'sales_invoice', 'service_invoice', 'billing_invoice')
					AND series.is_primary = true
					AND series.is_active = true
					AND series.status = 'active'
					AND series.next_no <= series.end_no
			), 6),
			COALESCE((
				SELECT MAX(length(invoice.invoice_no))
				FROM sales_invoices AS invoice
				WHERE invoice.company_id = company.id AND invoice.invoice_no ~ '^[0-9]+$'
			), 6)
		));
		COMMENT ON COLUMN companies.invoice_number_digits IS
			'Invoice serial width (6-12 digits). Legacy widths initialized by 20261028100000.';
	END IF;
END $$;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'companies'::regclass
			AND conname = 'companies_invoice_number_digits_allowed'
	) THEN
		ALTER TABLE companies
			ADD CONSTRAINT companies_invoice_number_digits_allowed
			CHECK (invoice_number_digits BETWEEN 6 AND 12);
	END IF;
END $$;

-- Twelve-digit serials and the exhausted cursor (last number + 1) exceed int4.
ALTER TABLE document_series
	ALTER COLUMN start_no TYPE bigint USING start_no::bigint,
	ALTER COLUMN next_no TYPE bigint USING next_no::bigint,
	ALTER COLUMN end_no TYPE bigint USING end_no::bigint;
