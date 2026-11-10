-- Add annual report metadata and immutable account-ledger evidence. Existing
-- monthly reports retain their balances and have no invented transaction rows.
ALTER TABLE trial_balance_runs ADD COLUMN IF NOT EXISTS report_scope text NOT NULL DEFAULT 'monthly';
ALTER TABLE trial_balance_runs ADD COLUMN IF NOT EXISTS company_name text;
ALTER TABLE trial_balance_runs ADD COLUMN IF NOT EXISTS currency_code text NOT NULL DEFAULT 'PHP';
ALTER TABLE trial_balance_runs ADD COLUMN IF NOT EXISTS source_fingerprint text;
ALTER TABLE trial_balance_runs ADD COLUMN IF NOT EXISTS ledger_snapshot_available boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS trial_balance_run_ledger_lines (
  id serial PRIMARY KEY,
  trial_balance_run_id integer NOT NULL REFERENCES trial_balance_runs(id) ON DELETE CASCADE,
  source_line_id integer NOT NULL,
  entry_id integer NOT NULL,
  line_no integer NOT NULL,
  account_code text NOT NULL,
  entry_date timestamp NOT NULL,
  reference_no text NOT NULL,
  description text NOT NULL,
  source_module text,
  source_document_type text,
  source_record_id text,
  debit_amount numeric(16,2) NOT NULL DEFAULT '0',
  credit_amount numeric(16,2) NOT NULL DEFAULT '0'
);
CREATE UNIQUE INDEX IF NOT EXISTS trial_balance_ledger_run_source_idx
  ON trial_balance_run_ledger_lines(trial_balance_run_id, source_line_id);
CREATE INDEX IF NOT EXISTS trial_balance_ledger_run_account_date_idx
  ON trial_balance_run_ledger_lines(trial_balance_run_id, account_code, entry_date);
