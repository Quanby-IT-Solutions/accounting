import { invoiceBuyerName } from "../sales-invoice-official-receipt/invoice-detail-fields"

// Release 2 QA (F1): the invoice detail shows the saved buyer.
describe("invoiceBuyerName", () => {
	const names = new Map([[3, "North Trading Demo Sample Buyer"]])

	it("names a picked customer", () => {
		expect(invoiceBuyerName({ recordOrigin: "system_issued", customerId: 3 }, names)).toBe(
			"North Trading Demo Sample Buyer"
		)
	})

	it("labels a sale with no customer as walk-in", () => {
		expect(invoiceBuyerName({ customerId: null }, names)).toBe("Walk-in Customer")
	})

	it("uses the source name of a historical record", () => {
		expect(
			invoiceBuyerName(
				{ recordOrigin: "historical", sourceCustomerName: "Old Buyer Co.", customerId: 3 },
				names
			)
		).toBe("Old Buyer Co.")
		expect(invoiceBuyerName({ recordOrigin: "historical", customerId: null }, names)).toBeNull()
	})

	it("is null when the customer record cannot be read", () => {
		expect(invoiceBuyerName({ customerId: 99 }, names)).toBeNull()
	})
})
