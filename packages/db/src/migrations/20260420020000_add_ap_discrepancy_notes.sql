ALTER TABLE ap_invoices
ADD COLUMN IF NOT EXISTS discrepancy_notes text;
