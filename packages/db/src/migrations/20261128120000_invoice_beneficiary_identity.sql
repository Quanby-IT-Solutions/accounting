-- Capture the beneficiary's declared ID separately from the legacy SC/PWD
-- discount switch. Existing invoices stay unset; no identities are inferred.
ALTER TABLE sales_invoice
	ADD COLUMN IF NOT EXISTS beneficiary_id_type text,
	ADD COLUMN IF NOT EXISTS beneficiary_id_no text;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'sales_invoice'::regclass
			AND conname = 'sales_invoice_beneficiary_id_pair_valid'
	) THEN
		ALTER TABLE sales_invoice
			ADD CONSTRAINT sales_invoice_beneficiary_id_pair_valid
			CHECK (
				(beneficiary_id_type IS NULL AND beneficiary_id_no IS NULL)
				OR (
					beneficiary_id_type IS NOT NULL
					AND beneficiary_id_type IN (
						'senior_citizen', 'pwd', 'national_athlete_coach', 'solo_parent',
						'medal_of_valor_awardee', 'medal_of_valor_dependent'
					)
					AND beneficiary_id_no IS NOT NULL
					AND length(btrim(beneficiary_id_no)) BETWEEN 1 AND 120
					AND beneficiary_id_no = btrim(beneficiary_id_no)
					AND beneficiary_id_no !~ '^[[:space:]]|[[:space:]]$'
				)
			);
	END IF;
END $$;
