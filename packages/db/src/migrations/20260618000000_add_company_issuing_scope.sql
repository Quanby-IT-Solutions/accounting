-- Add issuing scope, invoice strategy, and DTI/PSIC descriptor to companies
-- Backfills existing companies to goods_and_services / single_mixed (BIR RMC 77-2024)

DO $$ BEGIN
  CREATE TYPE issuing_scope AS ENUM ('goods_only', 'services_only', 'goods_and_services');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE invoice_strategy AS ENUM ('single_mixed', 'separate_goods_services');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS issuing_scope issuing_scope NOT NULL DEFAULT 'goods_and_services',
  ADD COLUMN IF NOT EXISTS invoice_strategy invoice_strategy NOT NULL DEFAULT 'single_mixed',
  ADD COLUMN IF NOT EXISTS dti_psic_descriptor text,
  ADD COLUMN IF NOT EXISTS default_goods_invoice_title text,
  ADD COLUMN IF NOT EXISTS default_services_invoice_title text;
