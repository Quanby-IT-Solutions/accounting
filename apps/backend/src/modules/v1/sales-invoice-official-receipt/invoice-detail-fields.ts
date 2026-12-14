/** Fields the invoice detail adds to a saved invoice (Release 2 QA, F1 and F2). */

/** The buyer name the register and the invoice detail show. */
export function invoiceBuyerName(
	invoice: {
		recordOrigin?: string | null
		sourceCustomerName?: string | null
		customerId: number | null
	},
	customerNames: ReadonlyMap<number, string>
) {
	if (invoice.recordOrigin === "historical") return invoice.sourceCustomerName ?? null
	if (invoice.customerId === null) return "Walk-in Customer"
	return customerNames.get(invoice.customerId) ?? null
}

/**
 * Cash collected: posted receipts less refund entries (negative amounts), never
 * below zero. It leaves out withholding settled against the invoice, which
 * `amountPaid` includes.
 */
export function invoiceCashPaid(payments: ReadonlyArray<{ amount: string }>) {
	const cents = payments.reduce((sum, payment) => sum + Math.round(Number(payment.amount) * 100), 0)
	return (Math.max(cents, 0) / 100).toFixed(2)
}
