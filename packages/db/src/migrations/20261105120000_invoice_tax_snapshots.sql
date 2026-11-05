-- Preserve the registration and sales treatment used by new invoices.
-- Legacy classifications are intentionally not inferred from today's settings.
ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "seller_vat_registration_type" business_tax_regime;

ALTER TABLE "sales_invoice_lines"
  ADD COLUMN IF NOT EXISTS "tax_type" tax_type;
