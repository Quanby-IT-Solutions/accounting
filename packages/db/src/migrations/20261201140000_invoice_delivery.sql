-- How the customer should receive a sales invoice. Additive only.
-- Existing invoice rows stay null until a user chooses a method.

ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS delivery_method text;
ALTER TABLE sales_invoice ADD COLUMN IF NOT EXISTS delivery_email text;
