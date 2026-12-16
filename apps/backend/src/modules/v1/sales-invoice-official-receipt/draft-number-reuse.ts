import { sql, type SQL } from "drizzle-orm"

import type { AuditWriter } from "@repo/db/audit-log"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { draftReceiptNo } from "@/utils/draft-invoice-number"

/**
 * Drafts saved before numbers were given at posting (owner, 2026-12-17) still
 * hold one in `invoice_no`. A draft must not keep a number, and a number must
 * not be skipped, so posting uses the lowest number an unposted draft holds
 * before it takes a new one from the counter:
 *
 * - the draft that held it becomes unnumbered, like any new draft;
 * - if the invoice being posted came with a higher number of its own, the two
 *   swap, so that number waits for the next posting.
 *
 * Posted, historical, paper and offline-issued records are never touched (P10).
 * Each move writes one audit row in the posting transaction.
 */
export const DRAFT_NUMBER_AUDIT_ENTITY = "Draft invoice number"

type Executor = AuditWriter & { execute: (query: SQL) => Promise<unknown> }
type HeldNumber = { id: number; invoiceNo: string; receiptNo: string; seriesNumber: number }

const rowsOf = <T>(result: unknown) =>
	(Array.isArray(result) ? result : ((result as { rows?: unknown[] })?.rows ?? [])) as T[]

export async function takeHeldDraftNumber(
	tx: Executor,
	input: {
		companyId: string
		branchId: number | null
		userId?: string | null
		seriesCode: string
		documentType: string
		invoice: { id: number; invoiceNo: string | null; receiptNo: string }
	}
): Promise<{ invoiceNo: string; receiptNo: string } | null> {
	// One posting at a time looks for a held number in a series. A draft another
	// request is editing or posting is skipped, so two postings never wait on each other.
	await tx.execute(
		sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${input.companyId}:held-draft-number:${input.documentType}:${input.seriesCode}`}, 0))`
	)
	const held = rowsOf<HeldNumber>(
		await tx.execute(sql`
			SELECT h.id, h."invoiceNo", h."receiptNo", h."seriesNumber" FROM (
				SELECT s.id, s.invoice_no AS "invoiceNo", s.receipt_no AS "receiptNo",
					coalesce(s.series_number,
						CASE WHEN s.invoice_no ~ '^[0-9]{1,18}$' THEN s.invoice_no::bigint END) AS "seriesNumber"
				FROM sales_invoice s
				WHERE s.company_id = ${input.companyId}
					AND s.status::text = 'draft'
					AND s.record_origin = 'system_issued'
					AND s.posted_at IS NULL AND s.locked_at IS NULL AND s.z_reading_id IS NULL
					AND nullif(btrim(s.invoice_no), '') IS NOT NULL
					AND coalesce(to_jsonb(s)->>'manual_serial', '') = ''
					AND to_jsonb(s)->>'offline_block_id' IS NULL
					AND coalesce(nullif(btrim(s.series_branch_code), ''), '000') = ${input.seriesCode}
					AND CASE WHEN s.document_type::text = 'invoice' THEN 'sales_invoice'
						ELSE s.document_type::text END = ${input.documentType}
				FOR UPDATE SKIP LOCKED
			) h WHERE h."seriesNumber" IS NOT NULL ORDER BY h."seriesNumber", h.id
		`)
	).map(row => ({ ...row, id: Number(row.id), seriesNumber: Number(row.seriesNumber) }))
	const [lowest] = held
	if (!lowest || lowest.id === input.invoice.id) return null
	const own = held.find(row => row.id === input.invoice.id)
	// A number this invoice holds in another form is kept as it is.
	if (!own && input.invoice.invoiceNo?.trim()) return null

	await tx.execute(sql`SELECT set_config('app.series_branch_code', ${input.seriesCode}, true)`)
	const save = (id: number, number: Omit<HeldNumber, "id"> | null) =>
		tx.execute(sql`
			UPDATE sales_invoice SET invoice_no = ${number?.invoiceNo ?? null},
				receipt_no = ${number?.receiptNo ?? draftReceiptNo()},
				series_branch_code = ${input.seriesCode},
				series_number = ${number?.seriesNumber ?? null}, updated_at = now()
			WHERE id = ${id} AND company_id = ${input.companyId} AND status::text = 'draft'
		`)
	await save(lowest.id, null)
	if (own) {
		await save(own.id, null)
		await save(lowest.id, own)
	}
	await save(input.invoice.id, lowest)
	await recordWorkspaceAudit(tx, {
		companyId: input.companyId,
		branchId: input.branchId,
		userId: input.userId ?? null,
		action: "update",
		module: "sales-invoice",
		entityName: DRAFT_NUMBER_AUDIT_ENTITY,
		entityId: String(lowest.id),
		reference: lowest.invoiceNo,
		activity: `Unused number ${lowest.invoiceNo} moved from draft #${lowest.id} to invoice #${input.invoice.id}, which was posted first`,
		oldValues: { invoiceNo: lowest.invoiceNo },
		newValues: { invoiceNo: null, postedInvoiceId: input.invoice.id, number: lowest.invoiceNo },
	})
	return { invoiceNo: lowest.invoiceNo, receiptNo: lowest.receiptNo }
}
