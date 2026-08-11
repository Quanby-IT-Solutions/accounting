-- Use the BIR-style numeric serial ranges for the primary sales and service invoice series.
-- Prefixes remain available for other document types, but are not printed on these invoices.
UPDATE document_series
SET
  document_type = 'sales_invoice',
  document_title = 'Sales Invoice',
  prefix = '',
  start_no = 1,
  next_no = GREATEST(next_no, 5),
  end_no = 5000,
  is_primary = true,
  is_active = true,
  status = 'active',
  updated_at = NOW()
WHERE company_id = 'quanby-company-demo'
  AND document_type IN ('invoice', 'sales_invoice')
  AND is_primary = true;

UPDATE document_series
SET
  document_title = 'Service Invoice',
  prefix = '',
  start_no = 5000001,
  next_no = GREATEST(next_no, 5000003),
  end_no = 5005000,
  is_primary = true,
  is_active = true,
  status = 'active',
  updated_at = NOW()
WHERE company_id = 'quanby-company-demo'
  AND document_type = 'service_invoice';
