ALTER TABLE receipt_templates
	ALTER COLUMN document_title SET DEFAULT 'Sales Invoice';

ALTER TABLE receipt_templates
	ALTER COLUMN footer_html SET DEFAULT '<p>This invoice is system-generated and recorded in the accounting ledger. Keep this copy for audit and BIR compliance.</p>';

UPDATE receipt_templates
SET document_title = 'Sales Invoice',
	footer_html = REPLACE(footer_html, 'This receipt is system-generated', 'This invoice is system-generated'),
	updated_at = NOW()
WHERE document_title = 'Official Receipt'
	OR footer_html ILIKE '%This receipt is system-generated%';
