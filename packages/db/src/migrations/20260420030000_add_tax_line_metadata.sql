ALTER TABLE ap_invoice_lines
ADD COLUMN IF NOT EXISTS account_code text,
ADD COLUMN IF NOT EXISTS tax_type_id integer REFERENCES tax_types(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS ap_invoice_lines_account_code_idx ON ap_invoice_lines (account_code);
CREATE INDEX IF NOT EXISTS ap_invoice_lines_tax_type_idx ON ap_invoice_lines (tax_type_id);

ALTER TABLE ar_invoice_lines
ADD COLUMN IF NOT EXISTS account_code text,
ADD COLUMN IF NOT EXISTS tax_type_id integer REFERENCES tax_types(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS ar_invoice_lines_account_code_idx ON ar_invoice_lines (account_code);
CREATE INDEX IF NOT EXISTS ar_invoice_lines_tax_type_idx ON ar_invoice_lines (tax_type_id);
