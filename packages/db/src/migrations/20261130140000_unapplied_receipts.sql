-- Allow a receipt that is not applied to a sales invoice.
-- Existing payment rows are not read or updated. Down is a no-op.
ALTER TABLE sales_payments ALTER COLUMN sales_invoice_id DROP NOT NULL;
ALTER TABLE sales_payments ADD COLUMN IF NOT EXISTS company_id text;
