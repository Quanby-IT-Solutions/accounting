import { SERIES_DOC_TYPES, seriesLookupOrder } from "./series-doc-types"

describe("commercial invoice series lookup", () => {
	it("keeps existing document types and adds commercial invoice", () => {
		expect(SERIES_DOC_TYPES).toEqual([
			"invoice",
			"sales_invoice",
			"service_invoice",
			"billing_invoice",
			"payment_receipt",
			"commercial_invoice",
			"void_adjustment",
			"cancelled_sale",
			"credit_memo",
			"refund_adjustment",
			"correction",
			"debit_memo",
			"offline_sync_adjustment",
		])
	})

	it("does not let an adjustment series fall back to the invoice series", () => {
		expect(seriesLookupOrder("credit_memo")).toEqual(["credit_memo"])
		expect(seriesLookupOrder("void_adjustment")).toEqual(["void_adjustment"])
		expect(seriesLookupOrder("debit_memo")).toEqual(["debit_memo"])
	})

	it("leaves sales and service series lookup unchanged", () => {
		expect(seriesLookupOrder("sales_invoice")).toEqual(["sales_invoice", "invoice"])
		expect(seriesLookupOrder("service_invoice")).toEqual(["service_invoice", "invoice"])
	})

	it("uses a commercial series before the existing sales series", () => {
		expect(seriesLookupOrder("commercial_invoice")).toEqual([
			"commercial_invoice",
			"sales_invoice",
			"invoice",
		])
	})
})
