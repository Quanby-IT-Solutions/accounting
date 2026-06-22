-- Move active primary BIR document series from terminal scope to company scope.

UPDATE document_series
SET
	branch_id = NULL,
	terminal_id = NULL,
	document_type = 'invoice',
	document_title = 'Invoice',
	prefix = 'INV',
	updated_at = NOW()
WHERE is_active = true
	AND is_primary = true
	AND document_type IN ('invoice', 'sales_invoice', 'service_invoice', 'billing_invoice');

WITH ranked AS (
	SELECT
		id,
		ROW_NUMBER() OVER (
			PARTITION BY company_id, document_type
			ORDER BY created_at ASC, id ASC
		) AS rn
	FROM document_series
	WHERE is_active = true
		AND is_primary = true
)
UPDATE document_series ds
SET
	is_active = false,
	status = 'archived',
	updated_at = NOW()
FROM ranked r
WHERE ds.id = r.id
	AND r.rn > 1;

DROP INDEX IF EXISTS doc_series_terminal_type_active_uidx;

CREATE UNIQUE INDEX IF NOT EXISTS doc_series_company_type_primary_active_uidx
	ON document_series (company_id, document_type)
	WHERE is_active = true AND is_primary = true;
