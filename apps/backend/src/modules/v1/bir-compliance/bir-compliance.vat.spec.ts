import {
	calculateVatReturn,
	mergeVatPurchaseReviews,
	normalizeVatReturn,
	vatPurchaseAmounts,
	vatReturnIssues,
	type VatPurchaseReview,
} from "@repo/contracts/bir-2550q"

import { compute2550QSummary } from "./bir-compliance.rules"
import { invoiceTaxComponents } from "./bir-compliance.sources"
import { assertVatReturnReady } from "./bir-compliance.vat"

const source: VatPurchaseReview = {
	sourceId: 1,
	fingerprint: "original",
	reference: "PUR-1",
	taxableBase: "50000.00",
	noInputBase: "1000.00",
	recordedVat: "6000.00",
	category: "pending",
	inputUse: "pending",
	evidence: "",
}
const ordinary = {
	vatableSales: "100000.00",
	vatableOutputTax: "12000.00",
	domesticPurchases: "50000.00",
	domesticPurchasesInputTax: "6000.00",
	adjustmentsReviewed: true,
}

describe("2550Q source review and shared return calculation", () => {
	it("does not claim VAT or assign a domestic category for unreviewed purchases", () => {
		expect(vatPurchaseAmounts([source]).domesticPurchasesInputTax).toBe("0.00")
		expect(() =>
			assertVatReturnReady({
				vatReviewVersion: 1,
				purchaseReviewRows: [source],
				adjustmentsReviewed: true,
			})
		).toThrow(/Classify/)
	})
	it.each([
		["domestic", "domesticPurchases", "domesticPurchasesInputTax", "domesticPurchasesNoInputTax"],
		["import", "importations", "importationsInputTax", "vatExemptImportations"],
	] as const)(
		"maps reviewed %s bases and recorded VAT to their own form lines",
		(category, base, vat, noInput) => {
			const result = vatPurchaseAmounts([
				{ ...source, category, inputUse: "taxable", evidence: "Invoice and tax proof checked" },
			])
			expect(result[base]).toBe("50000.00")
			expect(result[vat]).toBe("6000.00")
			expect(result[noInput]).toBe("1000.00")
		}
	)
	it("excludes noncreditable domestic VAT and allocates common VAT only once", () => {
		const noncredit = vatPurchaseAmounts([
			{ ...source, category: "domestic", inputUse: "noncreditable" },
		])
		expect(noncredit.domesticPurchasesInputTax).toBe("0.00")
		expect(noncredit.domesticPurchasesNoInputTax).toBe("57000.00")
		const amounts = vatPurchaseAmounts([{ ...source, category: "domestic", inputUse: "common" }])
		const result = calculateVatReturn({
			...ordinary,
			...amounts,
			exemptSalesForAllocation: "20000",
			totalSalesForAllocation: "100000",
		})
		expect(result.exemptInputTax).toBe(1200)
		expect(result.netVatPayable).toBe(7200)
	})
	it("preserves review only for identical sources and ignores client-supplied source amounts", () => {
		const edited = {
			...source,
			category: "import",
			inputUse: "taxable",
			evidence: "BOC proof",
			recordedVat: "999999.00",
		}
		expect(mergeVatPurchaseReviews([source], [edited])[0]).toMatchObject({
			category: "import",
			recordedVat: "6000.00",
		})
		expect(
			mergeVatPurchaseReviews([{ ...source, fingerprint: "changed" }], [edited])[0]?.category
		).toBe("pending")
		expect(mergeVatPurchaseReviews([], [edited])).toEqual([])
	})
	it("computes ordinary VAT, credits, penalties and capital schedule balances consistently", () => {
		expect(calculateVatReturn(ordinary).netVatPayable).toBe(6000)
		const input = {
			...ordinary,
			capitalGoodRows: [
				{
					date: "2021-01-01",
					description: "Legacy asset",
					sourceCode: "D",
					remainingLife: "12",
					monthsInUse: "3",
					previousInputTaxBalance: "1200.00",
					allowableInputTax: "999.00",
					nextPeriodBalance: "999.00",
				},
			],
			inputTaxDeferredPrevious: "9999.00",
			capitalGoodsDeferredCurrent: "9999.00",
			withholdingRows: [{ taxWithheld: "500.00" }],
			surcharge: "100.00",
		}
		const normalized = normalizeVatReturn(input)
		expect(normalized.inputTaxDeferredPrevious).toBe("1200.00")
		expect(normalized.capitalGoodsDeferredCurrent).toBe("900.00")
		expect(normalized.capitalGoodRows[0]?.nextPeriodBalance).toBe("900.00")
		expect(normalized.capitalGoodRows[0]?.allowableInputTax).toBe("300.00")
		expect(calculateVatReturn(input)).toMatchObject({
			netVatPayable: 5700,
			taxStillPayable: 5200,
			totalAmountPayable: 5300,
		})
	})
	it("preserves unsupported legacy balances and requires their schedule before review", () => {
		const input = {
			...ordinary,
			inputTaxDeferredPrevious: "1200",
			capitalGoodsDeferredCurrent: "900",
		}
		expect(normalizeVatReturn(input).inputTaxDeferredPrevious).toBe("1200.00")
		expect(vatReturnIssues(input, true).capitalGoodRows).toMatch(/Schedule 1/)
	})
	it("requires a real capital acquisition date and a whole number of remaining months", () => {
		const issues = vatReturnIssues(
			{
				...ordinary,
				capitalGoodRows: [
					{
						date: "2021-02-31",
						remainingLife: "1.5",
						monthsInUse: "1",
						previousInputTaxBalance: "100",
					},
				],
			},
			true
		)
		expect(issues["capitalGoodRows[0].date"]).toBeDefined()
		expect(issues["capitalGoodRows[0].remainingLife"]).toBeDefined()
	})
	it("allows an unresolved Item 58 draft but prevents review/export", () => {
		const input = { ...ordinary, settledUnpaidInputVat: "1000.00" }
		expect(vatReturnIssues(input)).toEqual({})
		expect(() => assertVatReturnReady(input)).toThrow(/Item 58/)
	})
	it("requires explicit zero/nil confirmation and prevents unsupported capital amortization", () => {
		expect(() => assertVatReturnReady({ nilReturn: true })).toThrow(/Confirm prior/)
		expect(() => assertVatReturnReady({ nilReturn: true, adjustmentsReviewed: true })).toThrow(
			/no unposted/
		)
		expect(() =>
			assertVatReturnReady({ nilReturn: true, adjustmentsReviewed: true, nilReturnConfirmed: true })
		).not.toThrow()
		expect(
			vatReturnIssues({
				capitalGoodRows: [{ date: "2026-01-01", previousInputTaxBalance: "100" }],
			})["capitalGoodRows[0].date"]
		).toBeDefined()
	})
	it("does not treat out-of-scope sales as exempt sales, and rejects ambiguous Non-VAT sales", () => {
		const components = invoiceTaxComponents(
			[{ netAmount: "100", outputVatAmount: "0", vatInclusive: false, taxType: "out_of_scope" }],
			"100"
		)
		const row = {
			journalKind: "sales_book" as const,
			taxTreatment: "tax_exempt" as const,
			grossAmount: "100",
			vatRate: "0",
			taxComponents: components,
		}
		expect(compute2550QSummary([row]).exemptSales).toBe("0.00")
		expect(() =>
			compute2550QSummary([
				{
					...row,
					taxComponents: {
						vatableNet: "0",
						exempt: "100",
						zeroRated: "0",
						vat: "0",
						percentageTaxable: "100",
					},
				},
			])
		).toThrow(/Classify Non-VAT/)
	})
	it("rejects invalid allocation, missing adjustment descriptions and unmarked amendments", () => {
		expect(
			vatReturnIssues({
				...ordinary,
				commonInputTax: "100",
				totalSalesForAllocation: "0",
				vatPaidPreviously: "10",
				otherCreditsAmount: "2",
			})
		).toMatchObject({
			commonInputTax: expect.any(String),
			vatPaidPreviously: expect.any(String),
			otherCreditsDescription: expect.any(String),
		})
	})
})
