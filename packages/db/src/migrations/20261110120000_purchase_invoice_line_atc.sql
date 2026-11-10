-- Preserve existing invoices and their header ATCs. A line-level ATC is an
-- optional source fact; historical values must not be inferred or backfilled.
BEGIN;

SET LOCAL lock_timeout = '5s';
ALTER TABLE public.purchase_invoice_line ADD COLUMN IF NOT EXISTS atc text;

COMMIT;
