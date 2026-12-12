type RecordedPosting = {
	reversalJournalEntryId: number | null
	reason?: string | null
}
export type RecordedInvoiceReturn = RecordedPosting & {
	returnAmount: string
	linkedRefundId: number | null
	returnedAt: Date | null
}
export type RecordedInvoiceRefund = RecordedPosting & {
	id: number
	refundAmount: string
	refundedAt: Date | null
}

/** Persisted numeric(16,2) values are converted without floating-point rounding. */
export function recordedMoneyCents(value: string | null) {
	const amount = value ?? "0"
	if (!/^-?\d+(\.\d{1,2})?$/.test(amount))
		throw new RangeError("Recorded money must contain at most two decimal places.")
	const [whole = "0", fraction = ""] = amount.replace(/^-/, "").split(".")
	return (
		(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) * (amount.startsWith("-") ? -1n : 1n)
	)
}
export const positiveMoneyCents = (amount: bigint) => (amount > 0n ? amount : 0n)
export function formatMoneyCents(value: bigint) {
	const absolute = value < 0n ? -value : value
	return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`
}
function posted(row: RecordedPosting, date: Date | null) {
	return (
		date !== null &&
		date.getTime() > 0 &&
		row.reversalJournalEntryId !== null &&
		row.reversalJournalEntryId !== undefined &&
		!row.reason?.trim().toUpperCase().startsWith("[REJECTED]")
	)
}

/**
 * Callers supply records already scoped to this invoice and company. A posted
 * return reduces the sale once; its linked cash refund only settles that credit.
 * Collections remain the invoice header's amountPaid, not a sum of receipt rows.
 */
export function effectiveInvoiceAmount(
	netAmount: string | null,
	returns: readonly RecordedInvoiceReturn[],
	refunds: readonly RecordedInvoiceRefund[]
) {
	const postedReturns = returns.filter(row => posted(row, row.returnedAt))
	const pairedRefundIds = new Set(
		postedReturns.map(row => row.linkedRefundId).filter((id): id is number => id !== null)
	)
	const returnCents = postedReturns.reduce(
		(total, row) => total + positiveMoneyCents(recordedMoneyCents(row.returnAmount)),
		0n
	)
	const standaloneRefundCents = refunds.reduce(
		(total, row) =>
			total +
			(posted(row, row.refundedAt) && !pairedRefundIds.has(row.id)
				? positiveMoneyCents(recordedMoneyCents(row.refundAmount))
				: 0n),
		0n
	)
	const adjustmentCents = returnCents + standaloneRefundCents
	return {
		adjustmentCents,
		effectiveCents: positiveMoneyCents(recordedMoneyCents(netAmount) - adjustmentCents),
	}
}
