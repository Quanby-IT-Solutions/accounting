import {
	returnBookTaxTreatment,
	returnJournalClass,
	taxSplitForReturnedLine,
} from "./adjustment-tax-split"

describe("returned-line tax split", () => {
	it("puts an exempt line's full return in Exempt", () => {
		expect(
			taxSplitForReturnedLine({
				taxType: "vat_exempt",
				returnAmount: "200.00",
				outputVat: "0.00",
			})
		).toEqual({
			vatable: "0.00",
			vat: "0.00",
			exempt: "200.00",
			zeroRated: "0.00",
			total: "200.00",
		})
		expect(returnBookTaxTreatment("vat_exempt")).toBe("tax_exempt")
		expect(returnJournalClass("vat_exempt")).toBe("VAT-exempt")
	})

	it("keeps VAT with a VATable line and zero-rated sales in their own column", () => {
		expect(
			taxSplitForReturnedLine({
				taxType: "vatable",
				returnAmount: "112.00",
				outputVat: "12.00",
			})
		).toEqual({
			vatable: "100.00",
			vat: "12.00",
			exempt: "0.00",
			zeroRated: "0.00",
			total: "112.00",
		})
		expect(
			taxSplitForReturnedLine({
				taxType: "zero_rated",
				returnAmount: "50.00",
				outputVat: "0.00",
			}).zeroRated
		).toBe("50.00")
	})
})
