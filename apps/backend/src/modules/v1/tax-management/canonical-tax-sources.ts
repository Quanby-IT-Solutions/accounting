import { sql } from "drizzle-orm"

import type { DBClient } from "@repo/db/client"

export type TaxSourceScope = { companyId: string; branchId: number | null }
export type CanonicalTaxSource = {
	source: "AP" | "AR"
	invoiceId: number
	invoiceNo: string
	journalEntryId: number
	journalReference: string
	lineId: number
	lineNo: number
	description: string
	documentDate: string
	accountCode: string | null
	taxTypeId: number | null
	lineTotal: string
	outputVat: string
	inputVat: string
	validationMessage: string | null
	period: string
}

/** Filing reads the same issued documents as the invoice pages. No legacy ledger fallback. */
export async function canonicalTaxSources(
	db: DBClient,
	scope: TaxSourceScope,
	start: Date,
	end: Date,
	period: string,
	applicability: "AP" | "AR" | "All",
	lineId?: number
): Promise<CanonicalTaxSource[]> {
	const branches = (column: ReturnType<typeof sql>) =>
		scope.branchId === null ? sql`true` : sql`${column}=${scope.branchId}`
	const selectedLine = lineId === undefined ? sql`` : sql`AND l.id=${lineId}`
	const purchases =
		applicability === "AR"
			? []
			: rows<CanonicalTaxSource>(
					await db.execute(sql`
		SELECT 'AP' AS source,i.id AS "invoiceId",i.invoice_no AS "invoiceNo",
		 e.id AS "journalEntryId",e.reference_no AS "journalReference",
		 l.id AS "lineId",l.line_no AS "lineNo",l.description,
		 to_char((i.invoice_date AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Manila','YYYY-MM-DD') AS "documentDate",
		 l.filing_account_code AS "accountCode",l.filing_tax_type_id AS "taxTypeId",
		 (l.line_total-l.tax_amount)::text AS "lineTotal",'0.00' AS "outputVat",
		 CASE WHEN posted.input_vat=i.tax_amount THEN l.tax_amount ELSE 0 END::numeric(16,2)::text AS "inputVat",
		 CASE WHEN posted.input_vat NOT IN (0,i.tax_amount) OR (SELECT coalesce(sum(tax_amount),0) FROM purchase_invoice_line sibling WHERE sibling.supplier_invoice_id=i.id)<>i.tax_amount
		 THEN 'Recorded purchase VAT does not reconcile to its posted journal. Review the invoice before filing.' ELSE NULL END AS "validationMessage",${period} AS period
		 FROM purchase_invoice i JOIN purchase_invoice_line l ON l.supplier_invoice_id=i.id
		 JOIN gl_journal_entries e ON e.id=i.journal_entry_id AND e.company_id=i.company_id AND e.branch_id IS NOT DISTINCT FROM i.branch_id
		 AND e.status='Posted' AND e.source_module='accounts-payable' AND e.source_document_type='ap_supplier_invoice' AND e.source_document_id=i.id::text
		 CROSS JOIN LATERAL (SELECT coalesce(sum(g.debit_amount-g.credit_amount) FILTER (WHERE g.remarks='Input tax'),0) AS input_vat FROM gl_journal_entry_lines g WHERE g.entry_id=e.id) posted
		 WHERE i.company_id=${scope.companyId} AND ${branches(sql`i.branch_id`)} ${selectedLine}
		 AND i.invoice_date>=${start.toISOString()}::timestamp AND i.invoice_date<${end.toISOString()}::timestamp
		 AND i.posting_status='posted' AND i.journal_entry_id IS NOT NULL
		 AND i.approval_status='approved'
		 AND (i.historical_record=false OR (i.historical_facts_confirmed=true AND i.historical_payable_confirmed=true AND i.attachment_key IS NOT NULL))
		 ORDER BY i.invoice_date,i.id,l.line_no
	`)
				)
	const sales =
		applicability === "AP"
			? []
			: rows<CanonicalTaxSource>(
					await db.execute(sql`
		SELECT 'AR' AS source,i.id AS "invoiceId",i.invoice_no AS "invoiceNo",
		 e.id AS "journalEntryId",e.reference_no AS "journalReference",
		 l.id AS "lineId",l.line_no AS "lineNo",l.description,
		 to_char((i.transaction_date AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Manila','YYYY-MM-DD') AS "documentDate",
		 l.filing_account_code AS "accountCode",l.filing_tax_type_id AS "taxTypeId",
		 (l.net_amount-CASE WHEN l.vat_inclusive THEN l.output_vat_amount ELSE 0 END)::numeric(16,2)::text AS "lineTotal",
		 l.output_vat_amount::numeric(16,2)::text AS "outputVat",
		 '0.00' AS "inputVat",
		 CASE WHEN i.seller_vat_registration_type='non_vat' AND l.output_vat_amount<>0 THEN 'A Non-VAT invoice has recorded VAT. Review the original invoice before filing.'
		 WHEN EXISTS(SELECT 1 FROM sales_returns r WHERE r.sales_invoice_id=i.id AND r.reversal_journal_entry_id IS NOT NULL)
		 OR EXISTS(SELECT 1 FROM refund_transactions r WHERE r.sales_invoice_id=i.id AND r.reversal_journal_entry_id IS NOT NULL)
		 THEN 'This invoice has a posted return or refund. Reconcile the adjustment evidence before filing.' ELSE NULL END AS "validationMessage",${period} AS period
		 FROM sales_invoice i JOIN sales_invoice_line l ON l.sales_invoice_id=i.id
		 JOIN gl_journal_entries e ON e.id=i.canonical_journal_entry_id AND e.company_id=i.company_id AND e.branch_id IS NOT DISTINCT FROM i.branch_id
		 AND e.status IN ('Posted','Reversed') AND e.source_module='sales-invoice' AND e.source_document_type='sales_invoice' AND e.source_document_id=i.id::text
		 WHERE i.company_id=${scope.companyId} AND ${branches(sql`i.branch_id`)} ${selectedLine}
		 AND i.transaction_date>=${start.toISOString()}::timestamp AND i.transaction_date<${end.toISOString()}::timestamp
		 AND i.status IN ('posted','partially_paid','paid')
		 AND i.canonical_journal_entry_id IS NOT NULL AND i.posted_at IS NOT NULL
		 AND nullif(btrim(i.invoice_no),'') IS NOT NULL
		 AND (i.record_origin<>'historical' OR (i.historical_facts_confirmed=true AND i.historical_receivable_confirmed=true AND i.evidence_type='original_invoice'))
		 ORDER BY i.transaction_date,i.id,l.line_no
	`)
				)
	return [...purchases, ...sales]
}

export function rows<T>(result: unknown): T[] {
	return (Array.isArray(result) ? result : ((result as { rows?: T[] })?.rows ?? [])) as T[]
}
