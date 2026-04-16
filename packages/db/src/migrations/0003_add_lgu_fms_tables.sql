BEGIN;

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'lgu_fms_record_type') THEN
		CREATE TYPE lgu_fms_record_type AS ENUM (
			'Budget Proposal',
			'Budget Allocation',
			'Fund Release',
			'Revenue Collection',
			'Expenditure Report',
			'Audit Report'
		);
	END IF;
END $$;

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'lgu_fms_status') THEN
		CREATE TYPE lgu_fms_status AS ENUM (
			'Draft',
			'For Review',
			'Approved',
			'Released',
			'Audited'
		);
	END IF;
END $$;

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'lgu_fms_quarter') THEN
		CREATE TYPE lgu_fms_quarter AS ENUM ('Q1', 'Q2', 'Q3', 'Q4', 'Full Year');
	END IF;
END $$;

CREATE TABLE IF NOT EXISTS lgu_fms_records (
	id serial PRIMARY KEY,
	reference_no text NOT NULL UNIQUE,
	record_type lgu_fms_record_type NOT NULL,
	title text NOT NULL,
	department_name text NOT NULL,
	fiscal_year text NOT NULL,
	prepared_by text NOT NULL,
	prepared_by_designation text,
	reviewed_by text,
	reviewed_by_designation text,
	approved_by text,
	approved_by_designation text,
	status lgu_fms_status NOT NULL DEFAULT 'Draft',
	total_amount numeric(16, 2) NOT NULL DEFAULT 0,
	remarks text,
	submitted_at timestamp,
	approved_at timestamp,
	released_at timestamp,
	audited_at timestamp,
	created_by_id text REFERENCES users(id) ON DELETE SET NULL,
	updated_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lgu_fms_line_items (
	id serial PRIMARY KEY,
	record_id integer NOT NULL REFERENCES lgu_fms_records(id) ON DELETE CASCADE,
	line_no integer NOT NULL DEFAULT 1,
	account_code text,
	particulars text NOT NULL,
	amount numeric(16, 2) NOT NULL DEFAULT 0,
	quarter lgu_fms_quarter NOT NULL DEFAULT 'Full Year',
	fund_source text NOT NULL,
	remarks text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lgu_fms_records_type_idx ON lgu_fms_records(record_type);
CREATE INDEX IF NOT EXISTS lgu_fms_records_status_idx ON lgu_fms_records(status);
CREATE INDEX IF NOT EXISTS lgu_fms_records_fiscal_year_idx ON lgu_fms_records(fiscal_year);
CREATE INDEX IF NOT EXISTS lgu_fms_records_department_idx ON lgu_fms_records(department_name);
CREATE INDEX IF NOT EXISTS lgu_fms_line_items_record_idx ON lgu_fms_line_items(record_id);
CREATE INDEX IF NOT EXISTS lgu_fms_line_items_record_line_idx ON lgu_fms_line_items(record_id, line_no);

COMMIT;
