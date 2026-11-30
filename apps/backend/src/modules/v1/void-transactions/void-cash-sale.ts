export type VoidPaymentFact = {
	id: number
	amount: string | number
	paymentMethod: string
	referenceNo: string | null
	status: string
	reversalJournalEntryId: number | null
	notes: string | null
}

export type VoidPaymentDecision = {
	cashReceiptIds: number[]
	message: string | null
}

function amount(value: string | number) {
	const parsed = Number(value)
	return Number.isFinite(parsed) ? parsed : 0
}

/** The receipt created automatically when a cash sale is posted. */
export function isOwnCashSaleReceipt(
	invoice: { id: number; salesType: string },
	payment: VoidPaymentFact
) {
	if (invoice.salesType !== "cash") return false
	if (payment.status !== "posted" || payment.reversalJournalEntryId !== null) return false
	if (amount(payment.amount) <= 0.009) return false
	if (payment.paymentMethod !== "cash") return false
	const reference = payment.referenceNo?.trim() ?? ""
	const notes = payment.notes ?? ""
	return (
		reference === `AUTO-CASH-${invoice.id}` ||
		notes.includes("Automatically recorded for Cash Sales.")
	)
}

/**
 * A posted cash sale whose only collection is its own cash receipt can be voided
 * by reversing that receipt. Any other open customer payment stays blocked.
 */
export function decideVoidPayments(
	invoice: { id: number; salesType: string; amountPaid: string | number },
	payments: readonly VoidPaymentFact[]
): VoidPaymentDecision {
	const open = payments.filter(
		payment =>
			payment.status === "posted" &&
			payment.reversalJournalEntryId === null &&
			amount(payment.amount) > 0.009
	)
	const cashReceipts = open.filter(payment => isOwnCashSaleReceipt(invoice, payment))
	const others = open.filter(payment => !isOwnCashSaleReceipt(invoice, payment))
	if (others.length > 0) {
		const refs = others
			.map(payment => payment.referenceNo?.trim() || `payment #${payment.id}`)
			.join(", ")
		return {
			cashReceiptIds: [],
			message: `This invoice has customer payments that are not its cash-sale receipt (${refs}). Reverse those payments in Payments, then void the invoice.`,
		}
	}
	if (cashReceipts.length === 0 && amount(invoice.amountPaid) > 0.009) {
		return {
			cashReceiptIds: [],
			message:
				"This invoice shows an amount collected, but it has no cash-sale receipt that can be reversed with the void. Reverse the customer payments in Payments, then void the invoice.",
		}
	}
	return { cashReceiptIds: cashReceipts.map(payment => payment.id), message: null }
}
