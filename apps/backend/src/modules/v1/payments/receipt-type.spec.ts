import {
	defaultInvoiceReceiptType,
	receiptTypeTitle,
	resolveStoredReceiptType,
} from "@repo/contracts/receipt-template"

describe("receipt type defaults", () => {
	it("uses a collection receipt for a charge sale and an official receipt for cash", () => {
		expect(defaultInvoiceReceiptType("credit", "Invoice")).toBe("collection_receipt")
		expect(defaultInvoiceReceiptType("cash", null)).toBe("official_receipt")
	})

	it("lets a saved Official or Collection template title replace the sale-type default", () => {
		expect(defaultInvoiceReceiptType("cash", "Collection Receipt")).toBe("collection_receipt")
		expect(defaultInvoiceReceiptType("credit", "Official Receipt")).toBe("official_receipt")
		expect(defaultInvoiceReceiptType("credit", "Acknowledgement Receipt")).toBe(
			"collection_receipt"
		)
	})

	it("keeps a saved type and resolves a legacy missing type to the template or Official Receipt", () => {
		expect(resolveStoredReceiptType("collection_receipt", "Official Receipt")).toBe(
			"collection_receipt"
		)
		expect(resolveStoredReceiptType(undefined, "Collection Receipt")).toBe("collection_receipt")
		expect(resolveStoredReceiptType(undefined, "Payment Receipt")).toBe("official_receipt")
		expect(receiptTypeTitle("acknowledgement_receipt")).toBe("Acknowledgement Receipt")
	})
})
