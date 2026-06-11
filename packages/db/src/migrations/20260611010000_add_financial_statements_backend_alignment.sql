-- Financial Statements backend alignment
-- Expands financial_statement_runs into a full statement-run lifecycle and adds
-- the line + annotation tables that back the Financial Statements module.

BEGIN;

-- Status moves from the shared report_status enum to free text so the statement
-- lifecycle (draft|generated|reviewed|approved|exported|archived) is self-contained.
ALTER TABLE financial_statement_runs
	ALTER COLUMN status DROP DEFAULT;

ALTER TABLE financial_statement_runs
	ALTER COLUMN status TYPE text USING status::text;

ALTER TABLE financial_statement_runs
	ALTER COLUMN status SET DEFAULT 'generated';

ALTER TABLE financial_statement_runs
	ADD COLUMN IF NOT EXISTS run_no text,
	ADD COLUMN IF NOT EXISTS period_id integer,
	ADD COLUMN IF NOT EXISTS fiscal_year text,
	ADD COLUMN IF NOT EXISTS period_label text,
	ADD COLUMN IF NOT EXISTS is_comparative boolean NOT NULL DEFAULT false,
	ADD COLUMN IF NOT EXISTS comparative_period_id integer,
	ADD COLUMN IF NOT EXISTS comparative_fiscal_year text,
	ADD COLUMN IF NOT EXISTS comparative_period_label text,
	ADD COLUMN IF NOT EXISTS trial_balance_run_id integer,
	ADD COLUMN IF NOT EXISTS trial_balance_variance numeric(16,2) NOT NULL DEFAULT '0',
	ADD COLUMN IF NOT EXISTS is_trial_balance_balanced boolean NOT NULL DEFAULT false,
	ADD COLUMN IF NOT EXISTS net_amount numeric(16,2) NOT NULL DEFAULT '0',
	ADD COLUMN IF NOT EXISTS comparative_net_amount numeric(16,2) NOT NULL DEFAULT '0',
	ADD COLUMN IF NOT EXISTS source_entry_count integer NOT NULL DEFAULT 0,
	ADD COLUMN IF NOT EXISTS source_line_count integer NOT NULL DEFAULT 0,
	ADD COLUMN IF NOT EXISTS export_format text,
	ADD COLUMN IF NOT EXISTS notes text,
	ADD COLUMN IF NOT EXISTS reopen_reason text,
	ADD COLUMN IF NOT EXISTS amend_reason text,
	ADD COLUMN IF NOT EXISTS reviewed_by_id text,
	ADD COLUMN IF NOT EXISTS reviewed_at timestamp,
	ADD COLUMN IF NOT EXISTS approved_by_id text,
	ADD COLUMN IF NOT EXISTS approved_at timestamp,
	ADD COLUMN IF NOT EXISTS exported_by_id text,
	ADD COLUMN IF NOT EXISTS exported_at timestamp,
	ADD COLUMN IF NOT EXISTS archived_by_id text,
	ADD COLUMN IF NOT EXISTS archived_at timestamp,
	ADD COLUMN IF NOT EXISTS updated_at timestamp NOT NULL DEFAULT now();

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'financial_statement_runs_period_id_fk') THEN
		ALTER TABLE financial_statement_runs
			ADD CONSTRAINT financial_statement_runs_period_id_fk
			FOREIGN KEY (period_id) REFERENCES gl_periods(id) ON DELETE SET NULL;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'financial_statement_runs_comparative_period_id_fk') THEN
		ALTER TABLE financial_statement_runs
			ADD CONSTRAINT financial_statement_runs_comparative_period_id_fk
			FOREIGN KEY (comparative_period_id) REFERENCES gl_periods(id) ON DELETE SET NULL;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'financial_statement_runs_trial_balance_run_id_fk') THEN
		ALTER TABLE financial_statement_runs
			ADD CONSTRAINT financial_statement_runs_trial_balance_run_id_fk
			FOREIGN KEY (trial_balance_run_id) REFERENCES trial_balance_runs(id) ON DELETE SET NULL;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'financial_statement_runs_reviewed_by_id_fk') THEN
		ALTER TABLE financial_statement_runs
			ADD CONSTRAINT financial_statement_runs_reviewed_by_id_fk
			FOREIGN KEY (reviewed_by_id) REFERENCES users(id) ON DELETE SET NULL;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'financial_statement_runs_approved_by_id_fk') THEN
		ALTER TABLE financial_statement_runs
			ADD CONSTRAINT financial_statement_runs_approved_by_id_fk
			FOREIGN KEY (approved_by_id) REFERENCES users(id) ON DELETE SET NULL;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'financial_statement_runs_exported_by_id_fk') THEN
		ALTER TABLE financial_statement_runs
			ADD CONSTRAINT financial_statement_runs_exported_by_id_fk
			FOREIGN KEY (exported_by_id) REFERENCES users(id) ON DELETE SET NULL;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'financial_statement_runs_archived_by_id_fk') THEN
		ALTER TABLE financial_statement_runs
			ADD CONSTRAINT financial_statement_runs_archived_by_id_fk
			FOREIGN KEY (archived_by_id) REFERENCES users(id) ON DELETE SET NULL;
	END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS financial_statement_run_no_idx
	ON financial_statement_runs (run_no);
CREATE INDEX IF NOT EXISTS financial_statement_type_idx
	ON financial_statement_runs (statement_type);
CREATE INDEX IF NOT EXISTS financial_statement_status_idx
	ON financial_statement_runs (status);

CREATE TABLE IF NOT EXISTS financial_statement_lines (
	id serial PRIMARY KEY,
	financial_statement_run_id integer NOT NULL REFERENCES financial_statement_runs(id) ON DELETE CASCADE,
	line_no integer NOT NULL,
	section text NOT NULL,
	label text NOT NULL,
	account_id integer REFERENCES finance_chart_accounts(id) ON DELETE SET NULL,
	account_code text,
	classification text,
	normal_balance account_normal_balance,
	amount numeric(16,2) NOT NULL DEFAULT '0',
	comparative_amount numeric(16,2) NOT NULL DEFAULT '0',
	variance numeric(16,2) NOT NULL DEFAULT '0',
	is_subtotal boolean NOT NULL DEFAULT false,
	is_total boolean NOT NULL DEFAULT false,
	created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS financial_statement_lines_run_line_idx
	ON financial_statement_lines (financial_statement_run_id, line_no);
CREATE INDEX IF NOT EXISTS financial_statement_lines_run_idx
	ON financial_statement_lines (financial_statement_run_id);
CREATE INDEX IF NOT EXISTS financial_statement_lines_account_idx
	ON financial_statement_lines (account_id);

CREATE TABLE IF NOT EXISTS financial_statement_annotations (
	id serial PRIMARY KEY,
	financial_statement_run_id integer NOT NULL REFERENCES financial_statement_runs(id) ON DELETE CASCADE,
	user_id text REFERENCES users(id) ON DELETE SET NULL,
	author_name text,
	comment text NOT NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS financial_statement_annotations_run_idx
	ON financial_statement_annotations (financial_statement_run_id);
CREATE INDEX IF NOT EXISTS financial_statement_annotations_user_idx
	ON financial_statement_annotations (user_id);

COMMIT;
