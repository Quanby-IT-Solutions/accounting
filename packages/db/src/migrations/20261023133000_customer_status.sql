-- Preserve all existing customer values and legacy active/archived states.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS status text;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'customers'::regclass
			AND conname = 'customers_status_allowed'
	) THEN
		ALTER TABLE customers
			ADD CONSTRAINT customers_status_allowed
			CHECK (status IS NULL OR status IN ('draft', 'active', 'for_review', 'archived'));
	END IF;
END $$;
