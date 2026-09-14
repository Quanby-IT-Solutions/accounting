ALTER TABLE sales_invoices
  ADD COLUMN IF NOT EXISTS qlegal_request_hash text,
  ADD COLUMN IF NOT EXISTS pdf_storage_key text,
  ADD COLUMN IF NOT EXISTS pdf_sha256 text,
  ADD COLUMN IF NOT EXISTS pdf_generated_at timestamp;

-- Add only the QREDITS catalog entry to the existing Quanby company. Do not
-- rerun the full bootstrap seed against an existing accounting database.
INSERT INTO products_services
  (company_id, sku, barcode, name, description, type, unit, unit_price, cost,
   tax_config_id, vat_inclusive, sales_account_id, status, notes)
SELECT c.id, 'QREDITS', '', 'QREDITS', 'QREDITS', 'service', 'PCS', 0, 0,
  tax.id, false, account.id, 'active',
  'Quantity and VAT-exclusive unit price are supplied by QLegal per purchase.'
FROM companies c
JOIN tax_configurations tax ON tax.company_id = c.id AND tax.code = 'VAT12' AND tax.is_active
JOIN chart_of_accounts account ON account.company_id = c.id AND account.account_code = '4010' AND account.is_active
WHERE c.id = 'quanby-company-demo'
ON CONFLICT (company_id, sku) DO NOTHING;
