import { applyCompanyHeader } from "@repo/contracts/bir-company-header"
import {
	formBoxLengthError,
	formBoxTooLong,
	headerFieldLengthErrors,
} from "@repo/contracts/bir-form-limits"

import {
	automatedBirReturnEligibility,
	canTransitionBirStatus,
	compute2550QSummary,
	compute2551QSummary,
	describe2550QFieldSources,
	hasBir0605PaymentMapping,
	isEligibleStatutorySalesStatus,
} from "./bir-compliance.rules"

function included(sales = 0, receipts = 0, purchases = 0, disbursements = 0) {
	return {
		sales_book: sales,
		cash_receipts: receipts,
		purchases_book: purchases,
		cash_disbursements: disbursements,
	}
}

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
			includedJournalCounts: included(3, 0, 1, 0),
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

	it("does not count a collection or disbursement of a booked invoice a second time", () => {
		const result = compute2550QSummary([
			{
				journalKind: "sales_book",
				taxTreatment: "vatable",
				grossAmount: "112.00",
				vatRate: "0.12",
				invoiceNo: "SI-1",
			},
			{
				journalKind: "cash_receipts",
				taxTreatment: "vatable",
				grossAmount: "112.00",
				vatRate: "0.12",
				sourceModule: "payments",
				invoiceNo: "SI-1",
			},
			{
				journalKind: "purchases_book",
				taxTreatment: "vatable",
				grossAmount: "56.00",
				vatRate: "0.12",
				invoiceNo: "PI-1",
			},
			{
				journalKind: "cash_disbursements",
				taxTreatment: "vatable",
				grossAmount: "56.00",
				vatRate: "0.12",
				sourceModule: "accounts-payable",
				invoiceNo: "PI-1",
			},
		])

		expect(result.outputVat).toBe("12.00")
		expect(result.inputVat).toBe("6.00")
		expect(result.vatPayable).toBe("6.00")
		expect(result.includedJournalCounts).toEqual(included(1, 0, 1, 0))
	})

	it("adds cash-journal rows that are not settlements and keeps centavo rounding", () => {
		const result = compute2550QSummary([
			{
				journalKind: "cash_receipts",
				taxTreatment: "vatable",
				grossAmount: "100.01",
				vatRate: "0.12",
				sourceModule: "looseleaf-books",
				invoiceNo: "CR-9",
			},
			{
				journalKind: "cash_disbursements",
				taxTreatment: "vatable",
				grossAmount: "56.00",
				vatRate: "0.12",
				invoiceNo: "CD-9",
			},
			{
				journalKind: "sales_book",
				taxTreatment: "vatable",
				grossAmount: "112.00",
				vatRate: "0.12",
				invoiceNo: "SI-2",
			},
		])

		expect(result.vatableSales).toBe("189.29")
		expect(result.outputVat).toBe("22.72")
		expect(result.vatablePurchases).toBe("50.00")
		expect(result.inputVat).toBe("6.00")
		expect(result.vatPayable).toBe("16.72")
		expect(result.includedJournalCounts).toEqual(included(1, 1, 0, 1))
	})

	it("uses a zero-rated book label instead of the hard-coded purchase split", () => {
		const result = compute2550QSummary([
			{
				journalKind: "purchases_book",
				taxTreatment: "zero_rated",
				grossAmount: "80.00",
				vatRate: "0",
				taxComponents: {
					vatableNet: "0.00",
					exempt: "80.00",
					zeroRated: "0.00",
					vat: "0.00",
					percentageTaxable: "0.00",
				},
			},
		])

		expect(result.zeroRatedPurchases).toBe("80.00")
		expect(result.exemptPurchases).toBe("0.00")
		expect(result.inputVat).toBe("0.00")
	})

	it("labels journal sources and leaves unsourced 2550Q fields manual", () => {
		const sources = describe2550QFieldSources("2026-01-01", "2026-03-31", {
			includedJournalCounts: included(2, 1, 1, 0),
			zeroRatedPurchases: "0.00",
		})
		expect(sources.vatableSales).toMatchObject({ autoFilled: true })
		expect(sources.vatableSales?.source).toContain("Sales Book and Cash Receipts")
		expect(sources.vatableSales?.source).toContain("2026-01-01 to 2026-03-31")
		expect(sources.domesticPurchases?.source).toContain("Purchases Book")
		expect(sources.domesticPurchases?.source).not.toContain("Cash Disbursements")
		expect(sources.importations).toMatchObject({ autoFilled: false })
		expect(sources.importations?.source).toMatch(/Not auto-filled/)
		expect(sources.vatExemptImportations?.source).toMatch(/Not auto-filled/)
		expect(sources.capitalGoodsDeferredCurrent?.source).toMatch(/Not auto-filled/)
		expect(sources.domesticPurchasesNoInputTax?.source).toMatch(/not auto-filled on their own/)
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

	it("prefills the company header and keeps a value the preparer already changed", () => {
		const company = {
			taxpayerTin: "12345678900000",
			taxpayerName: "QUANBY TECHNOLOGIES INC.",
			registeredAddress: "123 TEST STREET",
			zipCode: "1200",
			contactNumber: "09171234567",
			emailAddress: "accounting@quanby.com",
			rdoCode: "045",
		}
		const blank = {
			taxpayerTin: "",
			taxpayerName: "",
			registeredAddress: "",
			zipCode: "",
			contactNumber: "",
			emailAddress: "",
			rdoCode: "",
			taxpayer: { tin: "", name: "", registeredAddress: "", emailAddress: "", rdoCode: "" },
			spouse: { tin: "", name: "" },
		}
		const filled = applyCompanyHeader(blank, blank, company)
		expect(filled.taxpayerTin).toBe(company.taxpayerTin)
		expect(filled.taxpayerName).toBe(company.taxpayerName)
		expect(filled.registeredAddress).toBe(company.registeredAddress)
		expect(filled.zipCode).toBe(company.zipCode)
		expect(filled.contactNumber).toBe(company.contactNumber)
		expect(filled.emailAddress).toBe(company.emailAddress)
		expect(filled.rdoCode).toBe(company.rdoCode)
		expect(filled.taxpayer).toMatchObject({
			tin: company.taxpayerTin,
			name: company.taxpayerName,
			registeredAddress: company.registeredAddress,
			emailAddress: company.emailAddress,
			rdoCode: company.rdoCode,
		})
		expect(filled.spouse).toEqual(blank.spouse)

		const edited = applyCompanyHeader(blank, { ...blank, taxpayerName: "EDITED NAME" }, company)
		expect(edited.taxpayerName).toBe("EDITED NAME")
		expect(edited.taxpayerTin).toBe(company.taxpayerTin)
	})

	it("reports a visible form-box limit instead of accepting a truncated value", () => {
		expect(formBoxLengthError("Registered address", "A".repeat(71), 71)).toBeUndefined()
		expect(formBoxLengthError("Registered address", "A".repeat(72), 71)).toBe(
			formBoxTooLong("Registered address", 71)
		)
		expect(headerFieldLengthErrors("2550Q", { taxpayerName: "A".repeat(41) }).taxpayerName).toBe(
			"Taxpayer name is too long for this form box (40 characters maximum)."
		)
		expect(
			headerFieldLengthErrors("1601-C", {
				registeredAddress: "A".repeat(72),
				emailAddress: "person@example.com",
			}).registeredAddress
		).toContain("(71 characters maximum)")
		expect(
			headerFieldLengthErrors("2000-DST", {
				paymentRows: [{ draweeBank: "TOOLONG", number: "1", particulars: "" }],
			})["paymentRows.0.draweeBank"]
		).toContain("(5 characters maximum)")
	})

	it("includes only posted sales lifecycle records in statutory sales reports", () => {
		expect(isEligibleStatutorySalesStatus("posted")).toBe(true)
		expect(isEligibleStatutorySalesStatus("paid")).toBe(true)
		expect(isEligibleStatutorySalesStatus("refunded")).toBe(true)
		expect(isEligibleStatutorySalesStatus("draft")).toBe(false)
		expect(isEligibleStatutorySalesStatus("cancelled")).toBe(false)
	})
})
