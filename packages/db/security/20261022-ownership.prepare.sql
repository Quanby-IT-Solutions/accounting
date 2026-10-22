-- PREPARED ONLY. Not registered with the application migration runner.
-- Do not execute against production until ownership evidence and a restored copy
-- have been reviewed. No existing row is assigned to a guessed company.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
DO $$ BEGIN
  IF current_setting('app.approve_security_schema', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Prepared security schema: explicit reviewed rollout required';
  END IF;
END $$;

ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS company_id text REFERENCES companies(id) ON DELETE RESTRICT;
ALTER TABLE ar_invoices ADD COLUMN IF NOT EXISTS company_id text REFERENCES companies(id) ON DELETE RESTRICT;
ALTER TABLE treasury_bank_accounts ADD COLUMN IF NOT EXISTS company_id text REFERENCES companies(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS suppliers_company_id_security_idx ON suppliers(company_id);
CREATE INDEX IF NOT EXISTS ar_invoices_company_id_security_idx ON ar_invoices(company_id);
CREATE INDEX IF NOT EXISTS treasury_bank_accounts_company_id_security_idx ON treasury_bank_accounts(company_id);

-- Child AR payment/line/memo and bank transaction/reconciliation ownership must
-- be checked through their parent. NULL legacy ownership stays quarantined.
-- Further legacy billing/task/tax/return/readings modules remain platform-only
-- until a separately reviewed tenant-aware implementation covers every query.

ALTER TABLE chart_of_accounts ADD CONSTRAINT chart_of_accounts_id_company_security_unique UNIQUE (id, company_id);
CREATE TABLE company_finance_account_mappings (
  company_id text NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  finance_account_id integer NOT NULL REFERENCES finance_chart_accounts(id) ON DELETE RESTRICT,
  chart_account_id integer NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, finance_account_id),
  UNIQUE (company_id, chart_account_id),
  FOREIGN KEY (chart_account_id, company_id) REFERENCES chart_of_accounts(id, company_id) ON DELETE RESTRICT
);
CREATE INDEX company_finance_account_mapping_chart_idx ON company_finance_account_mappings(chart_account_id);

CREATE TABLE company_files (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  company_id text NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  uploaded_by_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  object_key text NOT NULL UNIQUE,
  purpose text NOT NULL CHECK (purpose IN ('profile', 'signatures', 'receipt-template-logos', 'supplier-invoices')),
  content_type text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 5242880),
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX company_files_company_idx ON company_files(company_id);
CREATE INDEX company_files_uploader_idx ON company_files(uploaded_by_id);
COMMIT;
