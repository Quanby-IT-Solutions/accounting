import type { AuditWriter } from "@repo/db/audit-log"

import { recordWorkspaceAudit } from "./record-workspace-audit"

/**
 * RON-356: one audit row for every invoice number change made when an offline
 * draft syncs (RON-355). The audit-trail reader (RON-357) finds these rows by
 * exactly this module and entity name and reads the `new_values` keys of
 * `InvoiceNumberChangeValues`. Keep them stable.
 */
export const INVOICE_NUMBER_CHANGE_AUDIT_MODULE = "sales-invoice"
export const INVOICE_NUMBER_CHANGE_AUDIT_ENTITY = "Invoice number change"

/**
 * - `created_later`: the renumbered invoice was created after the offline draft,
 *   so it moved to the next free number and the offline draft kept its number.
 * - `posted_kept`: the invoice created later was already posted, so it kept the
 *   number and the offline draft took the next free number.
 * - `clock_skew_ignored`: the phone's creation time was too far from the
 *   server's receive time, so it was ignored and the offline draft took the
 *   next free number.
 */
export const INVOICE_NUMBER_CHANGE_REASONS = [
	"created_later",
	"posted_kept",
	"clock_skew_ignored",
] as const
export type InvoiceNumberChangeReason = (typeof INVOICE_NUMBER_CHANGE_REASONS)[number]

/** The `new_values` of an invoice number change row. Numbers keep their leading zeros. */
export type InvoiceNumberChangeValues = {
	oldNumber: string
	newNumber: string
	reason: InvoiceNumberChangeReason
	winnerInvoiceId: number
	loserInvoiceId: number
	/** ISO instants: the creation times that decided the order. */
	winnerCreatedAt: string
	loserCreatedAt: string
	deviceId: string | null
	/** `clock_skew_ignored` only: the creation time the phone claimed. */
	claimedCreatedAt?: string
}

export type InvoiceNumberChange = InvoiceNumberChangeValues & {
	companyId: string
	branchId?: number | null
	userId?: string | null
	/** The invoice whose number changed (the loser): the row's entity ID. */
	renumberedInvoiceId: number
}

const REASON_TEXT: Record<InvoiceNumberChangeReason, string> = {
	created_later: "another invoice was created earlier",
	posted_kept: "the invoice created later was already posted",
	clock_skew_ignored: "the device clock was ignored",
}

export function invoiceNumberChangeActivity(
	oldNumber: string,
	newNumber: string,
	reason: InvoiceNumberChangeReason
) {
	return `Invoice number changed from ${oldNumber} to ${newNumber} (${REASON_TEXT[reason]})`
}

/**
 * Append the row inside the transaction that changed the number, so the change
 * and its evidence commit or roll back together. No buyer, TIN or amount.
 */
export async function recordInvoiceNumberChangeAudit(tx: AuditWriter, change: InvoiceNumberChange) {
	const values: InvoiceNumberChangeValues = {
		oldNumber: change.oldNumber,
		newNumber: change.newNumber,
		reason: change.reason,
		winnerInvoiceId: change.winnerInvoiceId,
		loserInvoiceId: change.loserInvoiceId,
		winnerCreatedAt: change.winnerCreatedAt,
		loserCreatedAt: change.loserCreatedAt,
		deviceId: change.deviceId,
		...(change.claimedCreatedAt ? { claimedCreatedAt: change.claimedCreatedAt } : {}),
	}
	return recordWorkspaceAudit(tx, {
		companyId: change.companyId,
		branchId: change.branchId ?? null,
		userId: change.userId ?? null,
		action: "update",
		module: INVOICE_NUMBER_CHANGE_AUDIT_MODULE,
		entityName: INVOICE_NUMBER_CHANGE_AUDIT_ENTITY,
		entityId: String(change.renumberedInvoiceId),
		reference: change.newNumber,
		activity: invoiceNumberChangeActivity(change.oldNumber, change.newNumber, change.reason),
		oldValues: { invoiceNo: change.oldNumber },
		newValues: values,
	})
}
