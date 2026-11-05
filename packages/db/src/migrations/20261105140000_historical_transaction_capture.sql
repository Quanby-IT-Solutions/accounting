-- Add provenance only. Existing invoice/accounting rows are not rewritten.
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS record_origin text NOT NULL DEFAULT 'system_issued';
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS source_reference text;
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS source_customer_name text;
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS source_customer_tin text;
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS source_customer_address text;
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS evidence_type text;
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS historical_facts_confirmed boolean NOT NULL DEFAULT false;
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS historical_receivable_confirmed boolean NOT NULL DEFAULT false;
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS document_number_key text;
CREATE UNIQUE INDEX IF NOT EXISTS sales_document_number_key_idx ON sales_invoices(company_id, document_type, document_number_key);

ALTER TABLE ap_supplier_invoices ADD COLUMN IF NOT EXISTS historical_record boolean NOT NULL DEFAULT false;
ALTER TABLE ap_supplier_invoices ADD COLUMN IF NOT EXISTS historical_buyer_vat_registration_type business_tax_regime;
ALTER TABLE ap_supplier_invoices ADD COLUMN IF NOT EXISTS historical_facts_confirmed boolean NOT NULL DEFAULT false;
ALTER TABLE ap_supplier_invoices ADD COLUMN IF NOT EXISTS historical_payable_confirmed boolean NOT NULL DEFAULT false;

-- Preserve the original spelling while treating numeric padding/case as one
-- official document identity. The nullable key avoids altering legacy duplicates.
CREATE OR REPLACE FUNCTION accounting_document_number_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT CASE WHEN btrim(value) ~ '^[0-9]+$'
   THEN coalesce(nullif(ltrim(btrim(value), '0'), ''), '0')
   ELSE lower(btrim(value)) END
$$;
CREATE INDEX IF NOT EXISTS sales_legacy_document_lookup_idx ON sales_invoices
 (company_id, accounting_document_number_key(coalesce(nullif(btrim(invoice_no), ''), receipt_no)));

CREATE OR REPLACE FUNCTION protect_sales_document_number() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original_number text; normalized text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
   AND NEW.document_type IS NOT DISTINCT FROM OLD.document_type
   AND NEW.invoice_no IS NOT DISTINCT FROM OLD.invoice_no
   AND NEW.receipt_no IS NOT DISTINCT FROM OLD.receipt_no THEN
   RETURN NEW;
 END IF;
 original_number := nullif(btrim(NEW.invoice_no), '');
 IF NEW.record_origin = 'historical' AND original_number IS NULL THEN
   NEW.document_number_key := NULL;
   RETURN NEW;
 END IF;
 original_number := coalesce(original_number, NEW.receipt_no);
 normalized := accounting_document_number_key(original_number);
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.company_id || ':invoice-number:' || CASE WHEN NEW.document_type::text='invoice' THEN 'sales_invoice' ELSE NEW.document_type::text END || ':' || normalized, 0));
 IF EXISTS (SELECT 1 FROM sales_invoices existing WHERE existing.company_id=NEW.company_id
   AND existing.id IS DISTINCT FROM NEW.id
   AND CASE WHEN existing.document_type::text='invoice' THEN 'sales_invoice' ELSE existing.document_type::text END
     = CASE WHEN NEW.document_type::text='invoice' THEN 'sales_invoice' ELSE NEW.document_type::text END
   AND accounting_document_number_key(coalesce(nullif(btrim(existing.invoice_no), ''), existing.receipt_no))=normalized) THEN
   RAISE EXCEPTION 'An invoice with this original number already exists for this company.' USING ERRCODE='23505';
 END IF;
 NEW.document_number_key := normalized;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS sales_document_number_guard ON sales_invoices;
CREATE TRIGGER sales_document_number_guard BEFORE INSERT OR UPDATE OF company_id, document_type, invoice_no, receipt_no
 ON sales_invoices FOR EACH ROW EXECUTE FUNCTION protect_sales_document_number();
