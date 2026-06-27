DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'receipt_template_type') THEN
		CREATE TYPE receipt_template_type AS ENUM ('vat_invoice', 'non_vat_invoice');
	END IF;
END $$;

ALTER TABLE receipt_templates
	ADD COLUMN IF NOT EXISTS template_type receipt_template_type NOT NULL DEFAULT 'vat_invoice';

DROP INDEX IF EXISTS receipt_templates_company_idx;

CREATE UNIQUE INDEX IF NOT EXISTS receipt_templates_company_type_idx
	ON receipt_templates (company_id, template_type);

INSERT INTO receipt_templates (
	company_id,
	template_type,
	brand_name,
	brand_subtitle,
	logo_url,
	logo_alt,
	seller_registered_name,
	seller_tin,
	seller_address,
	document_title,
	accent_color,
	footer_html,
	show_vat_breakdown,
	show_draft_badge,
	created_at,
	updated_at
)
SELECT
	c.id,
	'non_vat_invoice'::receipt_template_type,
	COALESCE(rt.brand_name, c.trade_name),
	COALESCE(rt.brand_subtitle, c.legal_name),
	COALESCE(rt.logo_url, c.logo_url),
	COALESCE(rt.logo_alt, c.logo_alt),
	COALESCE(rt.seller_registered_name, c.legal_name),
	COALESCE(rt.seller_tin, c.tin),
	COALESCE(rt.seller_address, c.business_address),
	'Invoice',
	COALESCE(rt.accent_color, c.profile_accent_color, '#05215a'),
	COALESCE(rt.footer_html, ''),
	false,
	COALESCE(rt.show_draft_badge, true),
	NOW(),
	NOW()
FROM companies AS c
LEFT JOIN receipt_templates AS rt
	ON rt.company_id = c.id AND rt.template_type = 'vat_invoice'
WHERE NOT EXISTS (
	SELECT 1
	FROM receipt_templates existing
	WHERE existing.company_id = c.id
		AND existing.template_type = 'non_vat_invoice'
);
