ALTER TABLE receipt_templates
	ADD COLUMN IF NOT EXISTS logo_url text,
	ADD COLUMN IF NOT EXISTS logo_alt text,
	ADD COLUMN IF NOT EXISTS seller_registered_name text,
	ADD COLUMN IF NOT EXISTS seller_tin text,
	ADD COLUMN IF NOT EXISTS seller_address text;

UPDATE receipt_templates AS rt
SET
	logo_url = COALESCE(rt.logo_url, c.logo_url),
	logo_alt = COALESCE(rt.logo_alt, c.logo_alt),
	seller_registered_name = COALESCE(rt.seller_registered_name, c.legal_name),
	seller_tin = COALESCE(rt.seller_tin, c.tin),
	seller_address = COALESCE(rt.seller_address, c.business_address)
FROM companies AS c
WHERE rt.company_id = c.id;
