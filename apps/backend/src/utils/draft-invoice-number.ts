import { randomUUID } from "node:crypto"

/**
 * A draft has no invoice number: posting gives the next one (owner, 2026-12-17).
 * `receipt_no` is required and unique, so an unnumbered draft keeps this
 * placeholder there until it is posted. It is never shown as a number.
 */
const DRAFT_RECEIPT_PREFIX = "DRAFT-"

export const UNNUMBERED_DRAFT_LABEL = "Draft"

export function draftReceiptNo() {
	return `${DRAFT_RECEIPT_PREFIX}${randomUUID()}`
}

/** The invoice's own number, or "" for a draft that has none yet. */
export function recordedInvoiceNo(
	invoiceNo: string | null | undefined,
	receiptNo: string | null | undefined
) {
	const receipt = receiptNo?.trim() ?? ""
	return invoiceNo?.trim() || (receipt.startsWith(DRAFT_RECEIPT_PREFIX) ? "" : receipt)
}

/**
 * A draft saved before numbers were given at posting may still hold one. The
 * next posting uses it (`draft-number-reuse.ts`), so it is not this draft's
 * number: never show it and never find the draft by it.
 */
export function draftHoldsNoNumber(invoice: {
	status: string
	recordOrigin?: string | null
	manualSerial?: string | null
	transactionNo?: string | null
}) {
	return (
		invoice.status === "draft" &&
		invoice.recordOrigin !== "historical" &&
		!invoice.manualSerial?.trim() &&
		// An invoice a phone already issued keeps the number printed on it.
		!invoice.transactionNo?.startsWith("OFFLINE-ISSUE-")
	)
}
