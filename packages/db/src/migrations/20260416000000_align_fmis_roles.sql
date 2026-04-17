BEGIN;

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role_new') THEN
		CREATE TYPE user_role_new AS ENUM (
			'system_admin',
			'department_user',
			'budget_officer',
			'accounting_officer',
			'treasury_collections_officer',
			'procurement_bac_officer',
			'supply_property_officer',
			'inspection_officer',
			'internal_auditor'
		);
	END IF;
END;
$$;

ALTER TABLE approval_workflow_steps
	ADD COLUMN IF NOT EXISTS designation_label text;

ALTER TABLE document_approval_steps
	ADD COLUMN IF NOT EXISTS designation_label text;

ALTER TABLE users
	ALTER COLUMN role DROP DEFAULT;

ALTER TABLE approval_workflow_steps
	ALTER COLUMN approver_role TYPE user_role_new
	USING (
		CASE approver_role::text
			WHEN 'superadmin' THEN 'system_admin'
			WHEN 'enduser' THEN 'department_user'
			WHEN 'accounting' THEN 'accounting_officer'
			WHEN 'supply' THEN 'supply_property_officer'
			WHEN 'inspection' THEN 'inspection_officer'
			ELSE approver_role::text
		END
	)::user_role_new;

ALTER TABLE document_approval_steps
	ALTER COLUMN approver_role TYPE user_role_new
	USING (
		CASE approver_role::text
			WHEN 'superadmin' THEN 'system_admin'
			WHEN 'enduser' THEN 'department_user'
			WHEN 'accounting' THEN 'accounting_officer'
			WHEN 'supply' THEN 'supply_property_officer'
			WHEN 'inspection' THEN 'inspection_officer'
			ELSE approver_role::text
		END
	)::user_role_new;

ALTER TABLE users
	ALTER COLUMN role TYPE user_role_new
	USING (
		CASE role::text
			WHEN 'superadmin' THEN 'system_admin'
			WHEN 'enduser' THEN 'department_user'
			WHEN 'accounting' THEN 'accounting_officer'
			WHEN 'supply' THEN 'supply_property_officer'
			WHEN 'inspection' THEN 'inspection_officer'
			ELSE role::text
		END
	)::user_role_new;

ALTER TABLE users
	ALTER COLUMN role SET DEFAULT 'department_user'::user_role_new;

DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
		ALTER TYPE user_role RENAME TO user_role_old;
	END IF;
END;
$$;

ALTER TYPE user_role_new RENAME TO user_role;

DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role_old') THEN
		DROP TYPE user_role_old;
	END IF;
END;
$$;

UPDATE approval_workflow_steps
SET designation_label = CASE
	WHEN sequence_no <= 1 THEN 'Department Head'
	WHEN sequence_no = 2 THEN 'Finance Head'
	ELSE 'Local Chief Executive'
END
WHERE designation_label IS NULL;

UPDATE document_approval_steps
SET designation_label = CASE
	WHEN sequence_no <= 1 THEN 'Department Head'
	WHEN sequence_no = 2 THEN 'Finance Head'
	ELSE 'Local Chief Executive'
END
WHERE designation_label IS NULL;

COMMIT;
