CREATE TYPE branch_status AS ENUM ('draft', 'active', 'for_review', 'archived');

ALTER TABLE branches
	ADD COLUMN IF NOT EXISTS branch_type    text,
	ADD COLUMN IF NOT EXISTS contact_email  text,
	ADD COLUMN IF NOT EXISTS contact_phone  text,
	ADD COLUMN IF NOT EXISTS notes          text,
	ADD COLUMN IF NOT EXISTS status         branch_status NOT NULL DEFAULT 'active';

UPDATE branches SET status = CASE WHEN is_active THEN 'active' ELSE 'archived' END;
