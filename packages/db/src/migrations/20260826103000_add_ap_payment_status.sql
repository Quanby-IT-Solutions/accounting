DO $$
BEGIN
  CREATE TYPE ap_invoice_payment_status AS ENUM ('for_payment', 'paid');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE ap_supplier_invoices
  ADD COLUMN IF NOT EXISTS payment_status ap_invoice_payment_status NOT NULL DEFAULT 'for_payment';

UPDATE ap_supplier_invoices
SET payment_status = CASE
  WHEN balance_due <= 0 THEN 'paid'::ap_invoice_payment_status
  ELSE 'for_payment'::ap_invoice_payment_status
END;

CREATE INDEX IF NOT EXISTS ap_si_payment_status_idx ON ap_supplier_invoices (payment_status);
