-- Add optional ATC metadata used by AP invoice reads and annual withholding support.
-- No existing invoice, tax amount, posting, or balance is changed.
ALTER TABLE public.purchase_invoice ADD COLUMN IF NOT EXISTS atc text;
