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
		])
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
