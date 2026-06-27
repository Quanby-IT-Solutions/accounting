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
	companies.id,
	'payment_receipt'::receipt_template_type,
	COALESCE(source_template.brand_name, companies.trade_name, 'Quanby'),
	COALESCE(source_template.brand_subtitle, companies.legal_name, 'POS + Accounting'),
	COALESCE(source_template.logo_url, companies.logo_url),
	COALESCE(source_template.logo_alt, 'Receipt logo'),
	COALESCE(source_template.seller_registered_name, companies.legal_name, companies.trade_name, 'Quanby'),
	COALESCE(source_template.seller_tin, companies.tin, ''),
	COALESCE(source_template.seller_address, companies.registered_address, ''),
	'Payment Receipt',
	COALESCE(source_template.accent_color, '#05215a'),
	COALESCE(source_template.footer_html, ''),
	false,
	true,
	now(),
	now()
FROM companies
LEFT JOIN receipt_templates source_template
	ON source_template.company_id = companies.id
	AND source_template.template_type = 'vat_invoice'
WHERE NOT EXISTS (
	SELECT 1
	FROM receipt_templates existing
	WHERE existing.company_id = companies.id
		AND existing.template_type = 'payment_receipt'
);
