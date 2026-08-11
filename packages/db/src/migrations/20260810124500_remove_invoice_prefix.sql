-- Invoice and service invoice serials are numeric-only. Clear legacy prefixes
-- so existing company series follow the same printed format as new seeds.
UPDATE document_series
SET prefix = '', updated_at = NOW()
WHERE company_id = 'quanby-company-demo'
  AND document_type IN ('invoice', 'sales_invoice', 'service_invoice');
