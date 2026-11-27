import {
	automatedBirReturnEligibility,
	canTransitionBirStatus,
	compute2550QSummary,
	compute2551QSummary,
	hasBir0605PaymentMapping,
	isEligibleStatutorySalesStatus,
	taxConfigurationCoversPeriod,
} from "./bir-compliance.rules"

describe("tax configuration calendar coverage", () => {
	it.each([
		["2026-07-01", "2026-09-30", true],
		["2026-07-01", null, true],
		["2026-06-30", "2026-10-01", true],
		["2026-07-02", "2026-09-30", false],
		["2026-07-01", "2026-09-29", false],
		["2026-10-01", null, false],
	])("covers Q3 for inclusive dates %s to %s: %s", (start, end, expected) => {
		expect(
			taxConfigurationCoversPeriod(
				{
					effectiveFrom: new Date(`${start}T00:00:00.000Z`),
					effectiveTo: end ? new Date(`${end}T00:00:00.000Z`) : null,
				},
				"2026-07-01",
				"2026-09-30"
			)
		).toBe(expected)
	})
})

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

	it("allows submission from a draft or generated return", () => {
		expect(canTransitionBirStatus("draft", "submitted")).toBe(true)
		expect(canTransitionBirStatus("generated", "submitted")).toBe(true)
		expect(canTransitionBirStatus("generated", "reviewed")).toBe(true)
		expect(canTransitionBirStatus("reviewed", "finalized")).toBe(true)
		expect(canTransitionBirStatus("finalized", "submitted")).toBe(true)
		expect(canTransitionBirStatus("voided", "reviewed")).toBe(false)
	})

	it("restricts automatic tax returns to the company business-tax regime", () => {
		expect(automatedBirReturnEligibility("vat", "2550Q").eligible).toBe(true)
		expect(automatedBirReturnEligibility("vat", "2551Q")).toEqual({
			eligible: false,
			reason: "Form 2551Q is available only to companies configured as Non-VAT.",
		})
		expect(automatedBirReturnEligibility("non_vat", "2551Q").eligible).toBe(true)
		expect(automatedBirReturnEligibility("unconfigured", "2550Q").eligible).toBe(false)
	})

	it("requires both verified BIR payment mapping values before a linked 0605 can be prepared", () => {
		expect(hasBir0605PaymentMapping({ taxTypeCode: "VAT", atc: "VT010" })).toBe(true)
		expect(hasBir0605PaymentMapping({ taxTypeCode: "VAT", atc: null })).toBe(false)
		expect(hasBir0605PaymentMapping({ taxTypeCode: "", atc: "VT010" })).toBe(false)
	})

	it("includes only posted sales lifecycle records in statutory sales reports", () => {
		expect(isEligibleStatutorySalesStatus("posted")).toBe(true)
		expect(isEligibleStatutorySalesStatus("paid")).toBe(true)
		expect(isEligibleStatutorySalesStatus("refunded")).toBe(true)
		expect(isEligibleStatutorySalesStatus("draft")).toBe(false)
		expect(isEligibleStatutorySalesStatus("cancelled")).toBe(false)
	})
})
