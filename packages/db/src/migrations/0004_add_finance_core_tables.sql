BEGIN;

CREATE TABLE IF NOT EXISTS finance_fiscal_years (
	year text PRIMARY KEY,
	label text NOT NULL,
	is_active boolean NOT NULL DEFAULT true,
	sort_order integer NOT NULL DEFAULT 0,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS finance_fund_sources (
	id serial PRIMARY KEY,
	code text NOT NULL UNIQUE,
	name text NOT NULL,
	description text,
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS finance_fund_sources_name_idx ON finance_fund_sources(name);

CREATE TABLE IF NOT EXISTS finance_chart_accounts (
	id serial PRIMARY KEY,
	account_code text NOT NULL UNIQUE,
	title text NOT NULL,
	classification text,
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS finance_chart_accounts_title_idx ON finance_chart_accounts(title);

CREATE TABLE IF NOT EXISTS budget_proposal_records (
	id serial PRIMARY KEY,
	reference_no text NOT NULL UNIQUE,
	title text NOT NULL,
	department_id text REFERENCES departments(id) ON DELETE SET NULL,
	department_name text NOT NULL,
	fiscal_year text NOT NULL,
	prepared_by text NOT NULL,
	prepared_by_designation text,
	reviewed_by text,
	reviewed_by_designation text,
	approved_by text,
	approved_by_designation text,
	source_document_type text,
	source_document_no text,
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

CREATE INDEX IF NOT EXISTS budget_proposal_records_status_idx ON budget_proposal_records(status);
CREATE INDEX IF NOT EXISTS budget_proposal_records_fiscal_year_idx ON budget_proposal_records(fiscal_year);
CREATE INDEX IF NOT EXISTS budget_proposal_records_department_idx ON budget_proposal_records(department_name);
CREATE INDEX IF NOT EXISTS budget_proposal_records_source_doc_idx ON budget_proposal_records(source_document_type, source_document_no);

CREATE TABLE IF NOT EXISTS budget_proposal_line_items (
	id serial PRIMARY KEY,
	record_id integer NOT NULL REFERENCES budget_proposal_records(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS budget_proposal_line_items_record_idx ON budget_proposal_line_items(record_id);
CREATE INDEX IF NOT EXISTS budget_proposal_line_items_record_line_idx ON budget_proposal_line_items(record_id, line_no);
CREATE INDEX IF NOT EXISTS budget_proposal_line_items_account_idx ON budget_proposal_line_items(account_code);

CREATE TABLE IF NOT EXISTS budget_allocation_records (
	id serial PRIMARY KEY,
	reference_no text NOT NULL UNIQUE,
	title text NOT NULL,
	department_id text REFERENCES departments(id) ON DELETE SET NULL,
	department_name text NOT NULL,
	fiscal_year text NOT NULL,
	prepared_by text NOT NULL,
	prepared_by_designation text,
	reviewed_by text,
	reviewed_by_designation text,
	approved_by text,
	approved_by_designation text,
	source_document_type text,
	source_document_no text,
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

CREATE INDEX IF NOT EXISTS budget_allocation_records_status_idx ON budget_allocation_records(status);
CREATE INDEX IF NOT EXISTS budget_allocation_records_fiscal_year_idx ON budget_allocation_records(fiscal_year);
CREATE INDEX IF NOT EXISTS budget_allocation_records_department_idx ON budget_allocation_records(department_name);
CREATE INDEX IF NOT EXISTS budget_allocation_records_source_doc_idx ON budget_allocation_records(source_document_type, source_document_no);

CREATE TABLE IF NOT EXISTS budget_allocation_line_items (
	id serial PRIMARY KEY,
	record_id integer NOT NULL REFERENCES budget_allocation_records(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS budget_allocation_line_items_record_idx ON budget_allocation_line_items(record_id);
CREATE INDEX IF NOT EXISTS budget_allocation_line_items_record_line_idx ON budget_allocation_line_items(record_id, line_no);
CREATE INDEX IF NOT EXISTS budget_allocation_line_items_account_idx ON budget_allocation_line_items(account_code);

CREATE TABLE IF NOT EXISTS fund_release_records (
	id serial PRIMARY KEY,
	reference_no text NOT NULL UNIQUE,
	title text NOT NULL,
	department_id text REFERENCES departments(id) ON DELETE SET NULL,
	department_name text NOT NULL,
	fiscal_year text NOT NULL,
	prepared_by text NOT NULL,
	prepared_by_designation text,
	reviewed_by text,
	reviewed_by_designation text,
	approved_by text,
	approved_by_designation text,
	source_document_type text,
	source_document_no text,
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

CREATE INDEX IF NOT EXISTS fund_release_records_status_idx ON fund_release_records(status);
CREATE INDEX IF NOT EXISTS fund_release_records_fiscal_year_idx ON fund_release_records(fiscal_year);
CREATE INDEX IF NOT EXISTS fund_release_records_department_idx ON fund_release_records(department_name);
CREATE INDEX IF NOT EXISTS fund_release_records_source_doc_idx ON fund_release_records(source_document_type, source_document_no);

CREATE TABLE IF NOT EXISTS fund_release_line_items (
	id serial PRIMARY KEY,
	record_id integer NOT NULL REFERENCES fund_release_records(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS fund_release_line_items_record_idx ON fund_release_line_items(record_id);
CREATE INDEX IF NOT EXISTS fund_release_line_items_record_line_idx ON fund_release_line_items(record_id, line_no);
CREATE INDEX IF NOT EXISTS fund_release_line_items_account_idx ON fund_release_line_items(account_code);

CREATE TABLE IF NOT EXISTS revenue_collection_records (
	id serial PRIMARY KEY,
	reference_no text NOT NULL UNIQUE,
	title text NOT NULL,
	department_id text REFERENCES departments(id) ON DELETE SET NULL,
	department_name text NOT NULL,
	fiscal_year text NOT NULL,
	prepared_by text NOT NULL,
	prepared_by_designation text,
	reviewed_by text,
	reviewed_by_designation text,
	approved_by text,
	approved_by_designation text,
	source_document_type text,
	source_document_no text,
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

CREATE INDEX IF NOT EXISTS revenue_collection_records_status_idx ON revenue_collection_records(status);
CREATE INDEX IF NOT EXISTS revenue_collection_records_fiscal_year_idx ON revenue_collection_records(fiscal_year);
CREATE INDEX IF NOT EXISTS revenue_collection_records_department_idx ON revenue_collection_records(department_name);
CREATE INDEX IF NOT EXISTS revenue_collection_records_source_doc_idx ON revenue_collection_records(source_document_type, source_document_no);

CREATE TABLE IF NOT EXISTS revenue_collection_line_items (
	id serial PRIMARY KEY,
	record_id integer NOT NULL REFERENCES revenue_collection_records(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS revenue_collection_line_items_record_idx ON revenue_collection_line_items(record_id);
CREATE INDEX IF NOT EXISTS revenue_collection_line_items_record_line_idx ON revenue_collection_line_items(record_id, line_no);
CREATE INDEX IF NOT EXISTS revenue_collection_line_items_account_idx ON revenue_collection_line_items(account_code);

CREATE TABLE IF NOT EXISTS expenditure_report_records (
	id serial PRIMARY KEY,
	reference_no text NOT NULL UNIQUE,
	title text NOT NULL,
	department_id text REFERENCES departments(id) ON DELETE SET NULL,
	department_name text NOT NULL,
	fiscal_year text NOT NULL,
	prepared_by text NOT NULL,
	prepared_by_designation text,
	reviewed_by text,
	reviewed_by_designation text,
	approved_by text,
	approved_by_designation text,
	source_document_type text,
	source_document_no text,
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

CREATE INDEX IF NOT EXISTS expenditure_report_records_status_idx ON expenditure_report_records(status);
CREATE INDEX IF NOT EXISTS expenditure_report_records_fiscal_year_idx ON expenditure_report_records(fiscal_year);
CREATE INDEX IF NOT EXISTS expenditure_report_records_department_idx ON expenditure_report_records(department_name);
CREATE INDEX IF NOT EXISTS expenditure_report_records_source_doc_idx ON expenditure_report_records(source_document_type, source_document_no);

CREATE TABLE IF NOT EXISTS expenditure_report_line_items (
	id serial PRIMARY KEY,
	record_id integer NOT NULL REFERENCES expenditure_report_records(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS expenditure_report_line_items_record_idx ON expenditure_report_line_items(record_id);
CREATE INDEX IF NOT EXISTS expenditure_report_line_items_record_line_idx ON expenditure_report_line_items(record_id, line_no);
CREATE INDEX IF NOT EXISTS expenditure_report_line_items_account_idx ON expenditure_report_line_items(account_code);

CREATE TABLE IF NOT EXISTS audit_report_records (
	id serial PRIMARY KEY,
	reference_no text NOT NULL UNIQUE,
	title text NOT NULL,
	department_id text REFERENCES departments(id) ON DELETE SET NULL,
	department_name text NOT NULL,
	fiscal_year text NOT NULL,
	prepared_by text NOT NULL,
	prepared_by_designation text,
	reviewed_by text,
	reviewed_by_designation text,
	approved_by text,
	approved_by_designation text,
	source_document_type text,
	source_document_no text,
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

CREATE INDEX IF NOT EXISTS audit_report_records_status_idx ON audit_report_records(status);
CREATE INDEX IF NOT EXISTS audit_report_records_fiscal_year_idx ON audit_report_records(fiscal_year);
CREATE INDEX IF NOT EXISTS audit_report_records_department_idx ON audit_report_records(department_name);
CREATE INDEX IF NOT EXISTS audit_report_records_source_doc_idx ON audit_report_records(source_document_type, source_document_no);

CREATE TABLE IF NOT EXISTS audit_report_line_items (
	id serial PRIMARY KEY,
	record_id integer NOT NULL REFERENCES audit_report_records(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS audit_report_line_items_record_idx ON audit_report_line_items(record_id);
CREATE INDEX IF NOT EXISTS audit_report_line_items_record_line_idx ON audit_report_line_items(record_id, line_no);
CREATE INDEX IF NOT EXISTS audit_report_line_items_account_idx ON audit_report_line_items(account_code);

COMMIT;
