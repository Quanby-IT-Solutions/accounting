-- Add explicit workflow status without changing any existing tax configuration.
-- Null continues to use the legacy is_active meaning until an explicit save.
ALTER TABLE tax_configurations ADD COLUMN IF NOT EXISTS status text;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'tax_configurations'::regclass
			AND conname = 'tax_configurations_status_allowed'
	) THEN
		ALTER TABLE tax_configurations
			ADD CONSTRAINT tax_configurations_status_allowed
			CHECK (status IS NULL OR status IN ('draft', 'active', 'for_review', 'archived'));
	END IF;
END $$;
