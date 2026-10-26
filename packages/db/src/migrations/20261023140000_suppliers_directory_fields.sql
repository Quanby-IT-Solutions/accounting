-- Add the editable supplier directory fields without rewriting existing records.
-- Legacy rows retain their is_active-derived status until explicitly edited.
ALTER TABLE suppliers
	ADD COLUMN IF NOT EXISTS philgeps_no text,
	ADD COLUMN IF NOT EXISTS contact_person text,
	ADD COLUMN IF NOT EXISTS category text,
	ADD COLUMN IF NOT EXISTS notes text,
	ADD COLUMN IF NOT EXISTS status text;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'suppliers'::regclass
			AND conname = 'suppliers_status_allowed'
	) THEN
		ALTER TABLE suppliers
			ADD CONSTRAINT suppliers_status_allowed
			CHECK (status IS NULL OR status IN ('Active', 'Inactive', 'Blacklisted'));
	END IF;
END $$;
