-- Normalize mixed goods/services BIR setup to the generic Invoice label.
-- Goods-only taxpayers still use Sales Invoice; services-only taxpayers use Service Invoice.

UPDATE companies
SET
	default_goods_invoice_title = CASE
		WHEN issuing_scope::text = 'goods_only' THEN 'Sales Invoice'
		WHEN issuing_scope::text = 'goods_and_services' THEN 'Invoice'
		ELSE default_goods_invoice_title
	END,
	default_services_invoice_title = CASE
		WHEN issuing_scope::text = 'services_only' THEN 'Service Invoice'
		WHEN issuing_scope::text = 'goods_and_services' THEN 'Invoice'
		ELSE default_services_invoice_title
	END,
	updated_at = NOW()
WHERE issuing_scope::text IN ('goods_only', 'services_only', 'goods_and_services');

UPDATE receipt_sequences
SET
	document_type = 'invoice',
	prefix = regexp_replace(prefix, '^SI-', 'INV-'),
	updated_at = NOW()
WHERE document_type = 'sales_invoice';

UPDATE document_series
SET
	document_type = 'invoice'::series_doc_type,
	document_title = 'Invoice',
	prefix = regexp_replace(prefix, '^SI-', 'INV-'),
	updated_at = NOW()
WHERE document_type = 'sales_invoice'::series_doc_type
	AND is_primary = true;

ALTER TABLE receipt_templates
	ALTER COLUMN document_title SET DEFAULT 'Invoice';

UPDATE receipt_templates
SET document_title = 'Invoice',
	updated_at = NOW()
WHERE document_title = 'Sales Invoice';
