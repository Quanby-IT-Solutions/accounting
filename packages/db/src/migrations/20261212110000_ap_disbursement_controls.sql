ALTER TABLE public.ap_vouchers
  ADD COLUMN IF NOT EXISTS payment_bank text,
  ADD COLUMN IF NOT EXISTS approved_at timestamp;

ALTER TABLE public.reconciliation_items
  ADD COLUMN IF NOT EXISTS treasury_transaction_id integer
  REFERENCES public.treasury_bank_transactions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS reconciliation_items_treasury_transaction_idx
  ON public.reconciliation_items (treasury_transaction_id);
