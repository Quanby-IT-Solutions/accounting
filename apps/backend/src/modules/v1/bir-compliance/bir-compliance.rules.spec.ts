import {
	canTransitionBirStatus,
	compute2550QSummary,
	compute2551QSummary,
} from "./bir-compliance.rules"

describe("BIR compliance computations", () => {
	it("computes 2550Q sales, purchases, VAT, and payable from posted book snapshots", () => {
		const result = compute2550QSummary([
			{
				journalKind: "sales_book",
				taxTreatment: "vatable",
				grossAmount: "1120.00",
				vatRate: "0.12",
			},
			{
				journalKind: "sales_book",
				taxTreatment: "tax_exempt",
				grossAmount: "300.00",
				vatRate: "0",
			},
			{
				journalKind: "sales_book",
				taxTreatment: "zero_rated",
				grossAmount: "200.00",
				vatRate: "0",
			},
			{
				journalKind: "purchases_book",
				taxTreatment: "vatable",
				grossAmount: "560.00",
				vatRate: "0.12",
			},
		])

		expect(result).toEqual({
			vatableSales: "1000.00",
			exemptSales: "300.00",
			zeroRatedSales: "200.00",
			outputVat: "120.00",
			vatablePurchases: "500.00",
			exemptPurchases: "0.00",
			zeroRatedPurchases: "0.00",
			inputVat: "60.00",
			vatAdjustments: "0.00",
			vatPayable: "60.00",
		})
	})

	it("subtracts linked book reversal counter-records instead of clamping them to zero", () => {
		const result = compute2550QSummary([
			{
				journalKind: "sales_book",
				taxTreatment: "vatable",
				grossAmount: "1120.00",
				vatRate: "0.12",
			},
			{
				journalKind: "sales_book",
				taxTreatment: "vatable",
				grossAmount: "-112.00",
				vatRate: "0.12",
			},
		])

		expect(result.vatableSales).toBe("900.00")
		expect(result.outputVat).toBe("108.00")
	})

	it("does not count cash receipts or cash disbursements a second time in a VAT return", () => {
		const result = compute2550QSummary([
			{
				journalKind: "sales_book",
				taxTreatment: "vatable",
				grossAmount: "112.00",
				vatRate: "0.12",
			},
			{
				journalKind: "cash_receipts",
				taxTreatment: "vatable",
				grossAmount: "112.00",
				vatRate: "0.12",
			},
			{
				journalKind: "purchases_book",
				taxTreatment: "vatable",
				grossAmount: "56.00",
				vatRate: "0.12",
			},
			{
				journalKind: "cash_disbursements",
				taxTreatment: "vatable",
				grossAmount: "56.00",
				vatRate: "0.12",
			},
		])

		expect(result.outputVat).toBe("12.00")
		expect(result.inputVat).toBe("6.00")
		expect(result.vatPayable).toBe("6.00")
	})

	it("computes percentage tax from the configured non-VAT rate", () => {
		const result = compute2551QSummary(
			[
				{
					journalKind: "sales_book",
					taxTreatment: "vatable",
					grossAmount: "10000.00",
					vatRate: "0",
				},
				{
					journalKind: "sales_book",
					taxTreatment: "vatable",
					grossAmount: "-1000.00",
					vatRate: "0",
				},
			],
			"0.03"
		)

		expect(result).toEqual({
			grossTaxableSales: "9000.00",
			percentageTaxRate: "3.0000",
			percentageTaxDue: "270.00",
		})
	})

	it("enforces review and finalization before submission", () => {
		expect(canTransitionBirStatus("generated", "reviewed")).toBe(true)
		expect(canTransitionBirStatus("reviewed", "finalized")).toBe(true)
		expect(canTransitionBirStatus("finalized", "submitted")).toBe(true)
		expect(canTransitionBirStatus("generated", "submitted")).toBe(false)
		expect(canTransitionBirStatus("voided", "reviewed")).toBe(false)
	})
})
