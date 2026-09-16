-- Preserve every existing company's setup, including intentionally empty tables.
-- Only newly created companies may receive the one-time starter records.
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'companies' AND column_name = 'accounts_initialized_at') THEN
  ALTER TABLE companies ADD COLUMN accounts_initialized_at timestamp DEFAULT now();
  UPDATE companies SET accounts_initialized_at = now();
 END IF;
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'companies' AND column_name = 'tax_codes_initialized_at') THEN
  ALTER TABLE companies ADD COLUMN tax_codes_initialized_at timestamp DEFAULT now();
  UPDATE companies SET tax_codes_initialized_at = now();
 END IF;
END $$;

ALTER TABLE companies ALTER COLUMN accounts_initialized_at SET DEFAULT now();
ALTER TABLE companies ALTER COLUMN tax_codes_initialized_at SET DEFAULT now();
