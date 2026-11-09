-- Additive only. Existing invoices, payments and returns are not reclassified.
CREATE TABLE IF NOT EXISTS final_withholding_rules (
 id serial PRIMARY KEY, company_id text NOT NULL REFERENCES companies(id),
 category text NOT NULL CHECK (category IN ('WB','WF')),
 payable_account_id integer NOT NULL REFERENCES finance_chart_accounts(id),
 effective_from date NOT NULL, effective_to date NOT NULL,
 configuration jsonb NOT NULL, reviewed_by_id text NOT NULL REFERENCES users(id),
 created_at timestamp NOT NULL DEFAULT now(), CHECK (effective_from <= effective_to)
);
CREATE INDEX IF NOT EXISTS fwt_rules_company_idx ON final_withholding_rules(company_id);
CREATE TABLE IF NOT EXISTS final_withholding_events (
 id serial PRIMARY KEY, company_id text NOT NULL REFERENCES companies(id),
 rule_id integer NOT NULL REFERENCES final_withholding_rules(id),
 journal_line_id integer NOT NULL REFERENCES gl_journal_entry_lines(id),
 supplier_id integer NOT NULL REFERENCES suppliers(id), purchase_invoice_id integer REFERENCES purchase_invoice(id),
 recognition_date date NOT NULL, tax_base numeric(16,2) NOT NULL CHECK (tax_base >= 0),
 tax_withheld numeric(16,2) NOT NULL CHECK (tax_withheld > 0), snapshot jsonb NOT NULL,
 reviewed_by_id text NOT NULL REFERENCES users(id), created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS fwt_event_line_idx ON final_withholding_events(journal_line_id);
CREATE INDEX IF NOT EXISTS fwt_events_period_idx ON final_withholding_events(company_id, recognition_date);
CREATE TABLE IF NOT EXISTS final_withholding_remittances (
 id serial PRIMARY KEY, company_id text NOT NULL REFERENCES companies(id),
 form_id integer NOT NULL REFERENCES bir_form_records(id),
 journal_line_id integer NOT NULL REFERENCES gl_journal_entry_lines(id),
 basic_tax numeric(16,2) NOT NULL CHECK (basic_tax > 0), payment_date date NOT NULL,
 snapshot jsonb NOT NULL, reviewed_by_id text NOT NULL REFERENCES users(id), created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS fwt_remittance_line_idx ON final_withholding_remittances(journal_line_id);
CREATE INDEX IF NOT EXISTS fwt_remittance_form_idx ON final_withholding_remittances(company_id, form_id);
-- An automated original/amendment is unique independently of its display number.
CREATE UNIQUE INDEX IF NOT EXISTS bir_0619f_generation_identity_idx ON bir_form_records
 (company_id, (form_data->>'monthOf'), (form_data->>'taxTypeCode'), (COALESCE(form_data->>'originalFormId','0')))
 WHERE form_type = '0619-F' AND form_data->>'fwtVersion' = '1' AND status <> 'voided';
