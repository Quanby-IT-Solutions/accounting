-- Retain the original active/archived meaning for legacy rows. New setup writes
-- store the selected workflow status and keep is_active limited to Active rows.
ALTER TABLE chart_of_accounts ADD COLUMN IF NOT EXISTS status text;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'chart_of_accounts'::regclass
			AND conname = 'chart_of_accounts_status_allowed'
	) THEN
		ALTER TABLE chart_of_accounts
			ADD CONSTRAINT chart_of_accounts_status_allowed
			CHECK (status IS NULL OR status IN ('draft', 'active', 'for_review', 'archived'));
	END IF;
END $$;
