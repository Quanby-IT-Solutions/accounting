/** Fields the invoice detail adds to a saved invoice (Release 2 QA, F1). */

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
