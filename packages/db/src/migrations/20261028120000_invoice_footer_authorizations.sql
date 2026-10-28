-- Invoice printing authorizations are separate from the legacy POS PTU fields.
-- Existing records remain unset; never infer either issue date from date_issued
-- or the supplier's accreditation dates.
ALTER TABLE document_series
	ADD COLUMN IF NOT EXISTS loose_leaf_permit_no text,
	ADD COLUMN IF NOT EXISTS loose_leaf_permit_issued_at date,
	ADD COLUMN IF NOT EXISTS atp_issued_at date;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'document_series'::regclass
			AND conname = 'document_series_loose_leaf_date_requires_permit'
	) THEN
		ALTER TABLE document_series
			ADD CONSTRAINT document_series_loose_leaf_date_requires_permit
			CHECK (loose_leaf_permit_issued_at IS NULL OR NULLIF(btrim(loose_leaf_permit_no), '') IS NOT NULL);
	END IF;
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'document_series'::regclass
			AND conname = 'document_series_atp_date_requires_number'
	) THEN
		ALTER TABLE document_series
			ADD CONSTRAINT document_series_atp_date_requires_number
			CHECK (atp_issued_at IS NULL OR NULLIF(btrim(atp_no), '') IS NOT NULL);
	END IF;
END $$;
