-- Mark catalog items that are food or restaurant meals. Additive only.
-- Existing products stay non-food. No invoice or product row is rewritten.

ALTER TABLE products_services
	ADD COLUMN IF NOT EXISTS is_food boolean NOT NULL DEFAULT false;
