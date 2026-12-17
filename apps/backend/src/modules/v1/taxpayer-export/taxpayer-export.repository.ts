import { ConflictException, ServiceUnavailableException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import type { DBClient } from "@repo/db/client"

import {
	exportTooLarge,
	TAXPAYER_EXPORT_SECTION_ROW_LIMIT,
	type TaxpayerExportPackage,
} from "./taxpayer-export-format"

type Reader = Pick<DBClient, "execute">

export type PdfSource = {
	id: string
	invoiceId: number
	kind: string
	key: string
	sha256: string | null
	byteSize: number | null
	status: string
	replica: "archiveOriginal" | "archiveRepair" | "legacyInvoice"
}

const PDF_COUNT_LIMIT = 800

/**
 * Tables later database updates add. A database without one never held such a
 * record, so its section is empty and the manifest says so. Any other missing
 * table still stops the export.
 */
const LATER_TABLES = new Set<string>([
	"downtime_paper_invoices",
	"offline_sync_adjustment_notices",
	"eis_dispatch_events",
])

async function hasTable(db: Reader, table: string) {
	const { rows } = await db.execute<{ present: boolean }>(
		sql`SELECT to_regclass(${`public.${table}`}) IS NOT NULL AS present`
	)
	return rows[0]?.present === true
}

function sectionDefinitions(companyId: string) {
	const sameCompany = sql`r.company_id=${companyId}`
	const invoiceChild = sql`EXISTS (
		SELECT 1 FROM sales_invoice i WHERE i.company_id=${companyId} AND i.id=r.sales_invoice_id
	)`
	return [
		["company", "companies", sql`r.id=${companyId}`, sql`to_jsonb(r)-'managing_firm_company_id'`],
		["branches", "branches", sameCompany],
		[
			"terminals",
			"pos_terminals",
			sql`EXISTS (
			SELECT 1 FROM branches b WHERE b.company_id=${companyId} AND b.id=r.branch_id
		)`,
		],
		["customers", "customers", sameCompany],
		["productsAndServices", "products_services", sameCompany],
		["taxConfigurations", "tax_configurations", sameCompany],
		["documentSeries", "document_series", sameCompany],
		["branchDocumentSeries", "branch_document_series", sameCompany],
		[
			"invoices",
			"sales_invoice",
			sameCompany,
			sql`to_jsonb(r)-'pdf_storage_key'-'offline_idempotency_key'`,
		],
		["invoiceLines", "sales_invoice_line", invoiceChild],
		["payments", "sales_payments", invoiceChild],
		["discounts", "sales_discounts", invoiceChild],
		["returnsAndCreditRequests", "sales_returns", invoiceChild],
		["refunds", "refund_transactions", invoiceChild],
		["voids", "void_transactions", invoiceChild],
		["issuedAdjustments", "adjustment_documents", sameCompany],
		[
			"salesSourceRecords",
			"looseleaf_source_documents",
			sql`${sameCompany} AND r.journal_kind='sales_book'`,
		],
		["paperInvoiceRecords", "downtime_paper_invoices", sameCompany],
		[
			"offlineAdjustmentNotices",
			"offline_sync_adjustment_notices",
			sameCompany,
			sql`to_jsonb(r)-'idempotency_key'`,
		],
		["deliveryEvents", "invoice_delivery_events", sameCompany],
		["auditEvents", "audit_logs", sameCompany, sql`to_jsonb(r)-'ip_address'-'user_agent'`],
		[
			"legacyEisSubmissions",
			"eis_submissions",
			sameCompany,
			sql`to_jsonb(r)-'lease_token'-'lease_until'`,
		],
		[
			"legacyEisAttempts",
			"eis_submission_attempts",
			sql`${sameCompany} AND EXISTS (
				SELECT 1 FROM eis_submissions s WHERE s.id=r.submission_id AND s.company_id=r.company_id
			)`,
		],
		[
			"eisDispatchEvents",
			"eis_dispatch_events",
			sql`EXISTS (
				SELECT 1 FROM eis_submission_attempts a
				JOIN eis_submissions s ON s.id=a.submission_id AND s.company_id=a.company_id
				WHERE a.id=r.attempt_id AND a.company_id=${companyId}
			)`,
			sql`to_jsonb(r)`,
			sql`r.attempt_id`,
		],
		[
			"archiveDocuments",
			"transaction_documents",
			sameCompany,
			sql`jsonb_build_object(
			'id',r.id,'company_id',r.company_id,'invoice_id',r.invoice_id,'payment_id',r.payment_id,
			'kind',r.kind,'event',r.event,'document_number',r.document_number,'snapshot',r.snapshot,
			'actor_id',r.actor_id,'status',r.status,'pdf_sha256',r.pdf_sha256,'byte_size',r.byte_size,
			'created_at',r.created_at,'ready_at',r.ready_at
		)`,
		],
	] as const
}

export async function captureDataset(
	db: Reader,
	companyId: string,
	output: TaxpayerExportPackage,
	signal: AbortSignal
) {
	for (const [
		name,
		table,
		filter,
		json = sql`to_jsonb(r)`,
		rowId = sql`r.id`,
	] of sectionDefinitions(companyId)) {
		signal.throwIfAborted()
		if (LATER_TABLES.has(table) && !(await hasTable(db, table))) {
			output.addUnavailable(name)
			continue
		}
		const {
			rows: [section],
		} = await db.execute<{ count: number; payload: string | null }>(sql`
			WITH records AS MATERIALIZED (
				SELECT ${rowId} AS id, (${json})::text AS data
				FROM ${sql.identifier(table)} r
				WHERE ${filter}
				ORDER BY ${rowId}
				LIMIT ${TAXPAYER_EXPORT_SECTION_ROW_LIMIT + 1}
			), section_size AS (
				SELECT COUNT(*)::integer AS count,
					COALESCE(SUM(OCTET_LENGTH(data) + 1), 0) + 2 AS bytes
				FROM records
			)
			SELECT count, CASE WHEN count <= ${TAXPAYER_EXPORT_SECTION_ROW_LIMIT}
				AND bytes <= ${output.availableBytes}
				THEN (SELECT '[' || COALESCE(STRING_AGG(data, ',' ORDER BY id), '') || ']' FROM records)
				END AS payload
			FROM section_size
		`)
		if (!section || (name === "company" && section.count !== 1))
			throw new ServiceUnavailableException("The selected company export is unavailable.")
		if (section.payload === null) throw exportTooLarge()
		output.add(name, section.count, section.payload)
	}
}

export async function captureArchiveSources(db: Reader, companyId: string) {
	const missing = await db.execute<{ id: number }>(sql`
		SELECT i.id FROM sales_invoice i
		WHERE i.company_id=${companyId} AND i.record_origin='system_issued'
			AND (i.posted_at IS NOT NULL OR i.status IN ('posted','paid','partially_paid','refunded'))
			AND i.pdf_storage_key IS NULL
			AND NOT EXISTS (
				SELECT 1 FROM transaction_documents d
				WHERE d.company_id=i.company_id AND d.invoice_id=i.id
					AND d.kind='invoice' AND d.event='invoice_posted' AND d.payment_id IS NULL
			)
		ORDER BY i.id LIMIT 1
	`)
	if (missing.rows.length)
		throw new ConflictException({
			code: "TAXPAYER_EXPORT_ARCHIVE_INCOMPLETE",
			message:
				"An issued invoice has no archived PDF reference. Recover the original before exporting.",
		})

	const repairs = (await hasTable(db, "transaction_document_repairs"))
		? sql`
			UNION ALL
			SELECT d.id::text, d.invoice_id AS "invoiceId", d.kind, r.storage_key AS key,
				r.pdf_sha256 AS sha256, r.byte_size AS "byteSize", d.status, 'archiveRepair' AS replica
			FROM transaction_document_repairs r
			JOIN transaction_documents d ON d.id=r.document_id
			WHERE d.company_id=${companyId}`
		: sql``
	const { rows } = await db.execute<PdfSource>(sql`
		SELECT * FROM (
			SELECT d.id::text, d.invoice_id AS "invoiceId", d.kind, d.storage_key AS key,
				d.pdf_sha256 AS sha256, d.byte_size AS "byteSize", d.status, 'archiveOriginal' AS replica
			FROM transaction_documents d
			WHERE d.company_id=${companyId}
			${repairs}
			UNION ALL
			SELECT i.id::text, i.id AS "invoiceId", 'invoice' AS kind, i.pdf_storage_key AS key,
				i.pdf_sha256 AS sha256, NULL::integer AS "byteSize", 'ready' AS status, 'legacyInvoice' AS replica
			FROM sales_invoice i
			WHERE i.company_id=${companyId} AND i.pdf_storage_key IS NOT NULL
		) sources ORDER BY id, replica LIMIT ${PDF_COUNT_LIMIT + 1}
	`)
	if (rows.length > PDF_COUNT_LIMIT) throw exportTooLarge()
	return rows
}

export async function readCheckpoint(db: Reader, companyId: string, source: PdfSource) {
	const {
		rows: [row],
	} = await db.execute<{ bytes: Buffer }>(sql`
		SELECT pdf_bytes AS bytes FROM transaction_documents
		WHERE id=${source.id}::uuid AND company_id=${companyId} AND status='ready'
		  AND storage_key=${source.key} AND pdf_sha256=${source.sha256} AND byte_size=${source.byteSize}
		  AND OCTET_LENGTH(pdf_bytes)=byte_size
	`)
	return row?.bytes
}
