import { sql } from "drizzle-orm"

export type IssuedInvoiceDownloadFormat = "pdf" | "json"
export type IssuedInvoiceArchive = {
	documentId: string
	invoiceId: number
	branchId: number | null
	terminalId: number | null
	documentNumber: string
	pdfReady: boolean
	byteSize: number | null
	pdfSha256: string | null
	snapshot: unknown
}

/** Correlated to the invoice alias i. Replacement and later renditions are never candidates. */
export const originalIssuedInvoiceArchive = sql`
	SELECT a.id,a.document_number,a.status,a.storage_key,a.byte_size,a.pdf_sha256,a.snapshot
	FROM public.transaction_documents a
	WHERE a.company_id=i.company_id AND a.invoice_id=i.id
		AND a.kind='invoice' AND a.event='invoice_posted' AND a.payment_id IS NULL
	ORDER BY a.created_at,a.id LIMIT 1
`

export const issuedInvoiceArchiveIdentity = sql`
	i.record_origin='system_issued' AND i.status<>'draft'
	AND COALESCE(BTRIM(to_jsonb(i)->>'manual_serial'),'')=''
	AND d.snapshot->>'version'='1'
	AND d.snapshot->'receipt'->>'companyId'=i.company_id
	AND d.snapshot->'receipt'->>'documentNo'=d.document_number
	AND d.document_number=COALESCE(NULLIF(BTRIM(i.invoice_no),''),i.receipt_no)
	AND (d.snapshot->'receipt'->>'isDraft' IS NULL OR d.snapshot->'receipt'->>'isDraft'='false')
	AND d.snapshot->'receipt'->>'documentStatus' IS DISTINCT FROM 'draft'
	AND (d.snapshot->'receipt'->>'isElectronicInvoice' IS NULL OR d.snapshot->'receipt'->>'isElectronicInvoice'='true')
	AND (
		d.snapshot->>'sourceIdentity' IS NULL OR (
			d.snapshot->'sourceIdentity'->>'companyId'=i.company_id
			AND d.snapshot->'sourceIdentity'->>'invoiceId'=i.id::text
			AND d.snapshot->'sourceIdentity'->>'branchId' IS NOT DISTINCT FROM i.branch_id::text
			AND d.snapshot->'sourceIdentity'->>'paymentId' IS NULL
		)
	)
`

export const issuedInvoicePdfReady = sql`
	COALESCE(d.status='ready' AND d.pdf_sha256 ~ '^[0-9a-f]{64}$'
		AND d.byte_size BETWEEN 1 AND 20971520
		AND d.storage_key=CONCAT('documents/',i.company_id,'/',i.id,'/invoice/',d.id,'.pdf'),false)
`

export function birMonitoringIssuedInvoiceQuery(
	companyId: string,
	invoiceId: number,
	includeSnapshot: boolean
) {
	return sql`
		SELECT d.id::text AS "documentId", i.id AS "invoiceId", i.branch_id AS "branchId",
			i.terminal_id AS "terminalId", d.document_number AS "documentNumber",
			${issuedInvoicePdfReady} AS "pdfReady", d.byte_size AS "byteSize", d.pdf_sha256 AS "pdfSha256",
			${includeSnapshot ? sql`d.snapshot` : sql`NULL::jsonb`} AS snapshot
		FROM public.sales_invoice i JOIN public.companies c ON c.id=i.company_id
		JOIN LATERAL (${originalIssuedInvoiceArchive}) d ON (${issuedInvoiceArchiveIdentity})
		WHERE i.company_id=${companyId} AND i.id=${invoiceId}
			AND c.workspace_status IN ('active','archived')
	`
}
