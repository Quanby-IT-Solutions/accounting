ALTER TABLE companies
	ADD COLUMN IF NOT EXISTS invoice_strategy text NOT NULL DEFAULT 'single_mixed';

ALTER TABLE companies
	DROP CONSTRAINT IF EXISTS companies_invoice_strategy_check;

ALTER TABLE companies
	ADD CONSTRAINT companies_invoice_strategy_check
	CHECK (invoice_strategy IN ('single_mixed', 'separate_goods_services'));
