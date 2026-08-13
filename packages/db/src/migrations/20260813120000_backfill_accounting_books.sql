-- Backfill the invoice/payment projections used by the statutory books.
-- The source identities make this safe to apply to an existing database.

INSERT INTO looseleaf_source_documents (
  company_id, branch_id, document_type, journal_kind, document_date,
  party_tin, party_name, party_address, invoice_no, reference_no,
  source_module, source_record_id, posting_status, description,
  tax_treatment, gross_amount, vat_rate, created_by_id, created_at, updated_at
)
SELECT
  si.company_id,
  si.branch_id,
  'sale',
  'cash_receipts',
  sp.received_at,
  c.tin,
  COALESCE(c.name, 'Walk-in Customer'),
  c.address,
  COALESCE(si.invoice_no, si.receipt_no, si.transaction_no),
  COALESCE(si.invoice_no, si.receipt_no, si.transaction_no) || ' / ' || sp.reference_no,
  'payments',
  sp.id::text,
  'posted',
  'Cash received for sales invoice ' || COALESCE(si.invoice_no, si.transaction_no),
  CASE WHEN si.vatable_amount::numeric > 0 THEN 'vatable'
       WHEN si.zero_rated_amount::numeric > 0 THEN 'zero_rated'
       ELSE 'tax_exempt' END,
  sp.amount,
  '0.120000',
  sp.received_by_id,
  sp.created_at,
  sp.created_at
FROM sales_payments sp
JOIN sales_invoices si ON si.id = sp.sales_invoice_id
LEFT JOIN customers c ON c.id = si.customer_id
WHERE sp.status = 'posted'
ON CONFLICT (company_id, journal_kind, reference_no)
DO UPDATE SET
  document_date = EXCLUDED.document_date,
  party_name = EXCLUDED.party_name,
  party_tin = EXCLUDED.party_tin,
  party_address = EXCLUDED.party_address,
  invoice_no = EXCLUDED.invoice_no,
  source_module = EXCLUDED.source_module,
  source_record_id = EXCLUDED.source_record_id,
  posting_status = EXCLUDED.posting_status,
  description = EXCLUDED.description,
  gross_amount = EXCLUDED.gross_amount,
  updated_at = EXCLUDED.updated_at;

INSERT INTO looseleaf_source_documents (
  company_id, branch_id, document_type, journal_kind, document_date,
  party_tin, party_name, party_address, invoice_no, reference_no,
  source_module, source_record_id, posting_status, description,
  tax_treatment, gross_amount, vat_rate, created_by_id, created_at, updated_at
)
SELECT
  api.company_id,
  api.branch_id,
  'purchase',
  'purchases_book',
  api.invoice_date,
  s.tin,
  COALESCE(s.name, 'Supplier'),
  s.address,
  api.invoice_no,
  'AP-' || api.id::text,
  'accounts-payable',
  api.id::text,
  CASE WHEN api.posting_status = 'posted' THEN 'posted' ELSE api.posting_status::text END,
  COALESCE(lines.description, 'Purchase invoice ' || api.invoice_no),
  CASE WHEN api.tax_amount::numeric > 0 THEN 'vatable' ELSE 'tax_exempt' END,
  api.total_amount,
  CASE WHEN api.gross_amount::numeric > 0
       THEN (api.tax_amount::numeric / api.gross_amount::numeric)::numeric
       ELSE 0 END,
  api.created_by_id,
  api.created_at,
  api.updated_at
FROM ap_supplier_invoices api
LEFT JOIN suppliers s ON s.id = api.supplier_id
LEFT JOIN LATERAL (
  SELECT string_agg(asil.description, '; ' ORDER BY asil.line_no) AS description
  FROM ap_supplier_invoice_lines asil
  WHERE asil.supplier_invoice_id = api.id
) lines ON true
WHERE api.company_id IS NOT NULL
ON CONFLICT (company_id, journal_kind, source_module, source_record_id)
DO UPDATE SET
  document_date = EXCLUDED.document_date,
  party_name = EXCLUDED.party_name,
  party_tin = EXCLUDED.party_tin,
  party_address = EXCLUDED.party_address,
  invoice_no = EXCLUDED.invoice_no,
  posting_status = EXCLUDED.posting_status,
  description = EXCLUDED.description,
  tax_treatment = EXCLUDED.tax_treatment,
  gross_amount = EXCLUDED.gross_amount,
  vat_rate = EXCLUDED.vat_rate,
  updated_at = EXCLUDED.updated_at;
