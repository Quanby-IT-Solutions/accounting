/** Stable guard: the trigger's owning relation, not a physical table-name literal. */
export const SALES_DOCUMENT_NUMBER_GUARD_SQL = `CREATE OR REPLACE FUNCTION public.protect_sales_document_number() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original_number text; normalized text; duplicate_number boolean; branch_code text; series_name text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
   AND NEW.document_type IS NOT DISTINCT FROM OLD.document_type
   AND NEW.invoice_no IS NOT DISTINCT FROM OLD.invoice_no
   AND NEW.receipt_no IS NOT DISTINCT FROM OLD.receipt_no
   AND to_jsonb(NEW)->>'series_branch_code' IS NOT DISTINCT FROM to_jsonb(OLD)->>'series_branch_code' THEN
   RETURN NEW;
 END IF;
 original_number := nullif(btrim(NEW.invoice_no), '');
 IF NEW.record_origin = 'historical' AND original_number IS NULL THEN
   NEW.document_number_key := NULL;
   RETURN NEW;
 END IF;
 original_number := coalesce(original_number, NEW.receipt_no);
 normalized := accounting_document_number_key(original_number);
 branch_code := coalesce(
   nullif(btrim(current_setting('app.series_branch_code', true)), ''),
   nullif(btrim(to_jsonb(NEW)->>'series_branch_code'), ''),
   '000');
 series_name := CASE WHEN NEW.document_type::text='invoice' THEN 'sales_invoice' ELSE NEW.document_type::text END;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.company_id || ':invoice-number:' || series_name || ':' || branch_code || ':' || normalized, 0));
 EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s existing WHERE existing.company_id=$1
   AND existing.id IS DISTINCT FROM $2
   AND CASE WHEN existing.document_type::text=''invoice'' THEN ''sales_invoice'' ELSE existing.document_type::text END = $3
   AND coalesce(nullif(btrim(coalesce(to_jsonb(existing)->>''series_branch_code'', '''')), ''''), ''000'') = $4
   AND accounting_document_number_key(coalesce(nullif(btrim(existing.invoice_no), ''''), existing.receipt_no))=$5)', TG_RELID::regclass)
 INTO duplicate_number
 USING NEW.company_id, NEW.id, series_name, branch_code, normalized;
 IF duplicate_number THEN
   RAISE EXCEPTION 'An invoice with this original number already exists for this company.' USING ERRCODE='23505';
 END IF;
 IF branch_code = '000' THEN
   NEW.document_number_key := normalized;
 ELSE
   NEW.document_number_key := branch_code || ':' || series_name || ':' || normalized;
 END IF;
 RETURN NEW;
END;
$$;`

const physicalInvoiceNames: Record<string, string> = {
	sales_invoices: "sales_invoice",
	sales_invoice_lines: "sales_invoice_line",
	ap_supplier_invoices: "purchase_invoice",
	ap_supplier_invoice_lines: "purchase_invoice_line",
}

/**
 * Historical SQL is immutable. Adapt its four exact physical identifiers when
 * explicitly executing against the current schema; index/constraint names and
 * document-type values remain unchanged. Never invoked by application startup.
 */
export function adaptInvoiceTableSql(source: string): string {
	return source
		.replace(
			/\b(sales_invoices|sales_invoice_lines|ap_supplier_invoices|ap_supplier_invoice_lines)\b/g,
			name => physicalInvoiceNames[name]!
		)
		.replace(
			/CREATE OR REPLACE FUNCTION (?:public\.)?protect_sales_document_number\(\) RETURNS trigger LANGUAGE plpgsql AS \$\$[\s\S]*?\$\$;/g,
			() => SALES_DOCUMENT_NUMBER_GUARD_SQL
		)
}
