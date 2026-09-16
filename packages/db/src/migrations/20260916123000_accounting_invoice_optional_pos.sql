-- Company accounting invoices do not require physical POS hardware.
-- Existing POS relationships and foreign-key validation are preserved.
ALTER TABLE sales_invoices ALTER COLUMN branch_id DROP NOT NULL;
ALTER TABLE sales_invoices ALTER COLUMN terminal_id DROP NOT NULL;
