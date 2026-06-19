ALTER TABLE companies
	ADD COLUMN IF NOT EXISTS issuing_scope text NOT NULL DEFAULT 'goods_and_services';

ALTER TABLE companies
	DROP CONSTRAINT IF EXISTS companies_issuing_scope_check;

ALTER TABLE companies
	ADD CONSTRAINT companies_issuing_scope_check
	CHECK (issuing_scope IN ('goods_only', 'services_only', 'goods_and_services'));

ALTER TABLE products_services
	ALTER COLUMN tax_config_id DROP NOT NULL,
	ALTER COLUMN sales_account_id DROP NOT NULL,
	ALTER COLUMN inventory_account_id DROP NOT NULL,
	ALTER COLUMN cogs_account_id DROP NOT NULL;
