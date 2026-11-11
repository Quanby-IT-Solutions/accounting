-- Purchase orders remain non-posting commitments. Their actual payments are
-- separately posted supplier advances, never manufactured supplier invoices.
ALTER TABLE public.ap_purchase_orders
  ADD COLUMN IF NOT EXISTS reference_no text,
  ADD COLUMN IF NOT EXISTS due_date timestamp,
  ADD COLUMN IF NOT EXISTS amount_paid numeric(16,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS balance_due numeric(16,2),
  ADD COLUMN IF NOT EXISTS payment_status ap_invoice_payment_status NOT NULL DEFAULT 'for_payment',
  ADD COLUMN IF NOT EXISTS attachment_key text,
  ADD COLUMN IF NOT EXISTS attachment_url text,
  ADD COLUMN IF NOT EXISTS attachment_file_name text,
  ADD COLUMN IF NOT EXISTS attachment_mime_type text,
  ADD COLUMN IF NOT EXISTS attachment_size integer;
UPDATE public.ap_purchase_orders SET balance_due = greatest(total_amount - amount_paid, 0)
WHERE balance_due IS NULL;
ALTER TABLE public.ap_purchase_orders ALTER COLUMN balance_due SET DEFAULT 0;
ALTER TABLE public.ap_purchase_orders ALTER COLUMN balance_due SET NOT NULL;
ALTER TABLE public.ap_purchase_order_lines ADD COLUMN IF NOT EXISTS atc text;
ALTER TABLE public.ap_vouchers ALTER COLUMN supplier_invoice_id DROP NOT NULL;
ALTER TABLE public.ap_vouchers ADD COLUMN IF NOT EXISTS purchase_order_id integer
  REFERENCES public.ap_purchase_orders(id) ON DELETE RESTRICT;
ALTER TABLE public.ap_vouchers ADD COLUMN IF NOT EXISTS supplier_advance_account_id integer
  REFERENCES public.chart_of_accounts(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS ap_vouchers_purchase_order_idx ON public.ap_vouchers(purchase_order_id);
CREATE INDEX IF NOT EXISTS ap_vouchers_supplier_advance_account_idx ON public.ap_vouchers(supplier_advance_account_id);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ap_vouchers_exactly_one_source'
    AND conrelid = 'public.ap_vouchers'::regclass) THEN
    ALTER TABLE public.ap_vouchers ADD CONSTRAINT ap_vouchers_exactly_one_source
      CHECK (num_nonnulls(supplier_invoice_id, purchase_order_id) = 1);
  END IF;
END $$;
