import { recoverLegacyBirCasSource } from "./bir-cas-legacy-source"

const scope = { companyId: "company-1", invoiceId: 42, documentNumber: "000042" }

function snapshot() {
	return {
		version: 1,
		receipt: {
			companyId: scope.companyId,
			documentNo: scope.documentNumber,
			documentLabel: "Sales Invoice",
			documentStatus: "posted",
			transactionDate: "2026-10-01",
			sellerRegisteredName: "Sample Company",
			sellerTin: "123-456-789-00000",
			sellerBranchCode: "00000",
			sellerVatRegistrationType: "vat",
			sellerAddress: "Sample address",
			ptuNo: "PTU-TEST",
			eInvoicePermitNo: "PTI-TEST",
			customerName: "Sample Buyer",
			customerTin: "987-654-321",
			customerAddress: "Sample buyer address",
			netAmount: 214,
			outputVat: 21,
			vatableSales: 175,
			vatZeroRatedSales: 18,
			vatExemptSales: 0,
			withholdingTax: 0,
			lineItems: [
				{
					description: "VAT inclusive",
					unit: "pc",
					quantity: 2,
					unitPrice: 56,
					amount: 112,
					discountAmount: 0,
					vatAmount: 12,
					vatInclusive: true,
					taxType: "vatable",
				},
				{
					description: "VAT exclusive with discount",
					quantity: 1.25,
					unitPrice: 80,
					amount: 75,
					discountAmount: 25,
					vatAmount: 9,
					vatInclusive: false,
					taxType: "vatable",
				},
				{
					description: "Zero-rated with discount",
					quantity: 2,
					unitPrice: 10,
					amount: 18,
					discountAmount: 2,
					vatAmount: 0,
					vatInclusive: true,
					taxType: "zero_rated",
				},
			],
		},
	}
}

describe("legacy issued archive CAS source", () => {
	it("preserves original identity and reconciles VAT inclusive and exclusive lines", () => {
		expect(recoverLegacyBirCasSource(snapshot(), scope)).toMatchObject({
			invoice: {
				id: scope.invoiceId,
				companyId: scope.companyId,
				documentNo: scope.documentNumber,
				documentType: "sales_invoice",
				netAmount: "214.00",
				outputVatAmount: "21.00",
				vatableAmount: "175.00",
				zeroRatedAmount: "18.00",
				vatExemptAmount: "0.00",
			},
			seller: { branchCode: "00000", ptuNo: "PTU-TEST", eInvoicePermitNo: "PTI-TEST", email: "" },
			buyer: { name: "Sample Buyer", tin: "987-654-321", email: "" },
			lines: [
				{ revenueAmount: "100.00", eisNetBase: "100.00", eisNetDiscount: "0.00" },
				{ revenueAmount: "75.00", eisNetBase: "100.00", eisNetDiscount: "25.00" },
				{ revenueAmount: "18.00", eisNetBase: "20.00", eisNetDiscount: "2.00" },
			],
		})
	})

	it("uses an original registered suffix but keeps a missing PTU distinct from a PTI", () => {
		const original = snapshot()
		const receipt = { ...original.receipt, sellerBranchCode: null, ptuNo: null }
		expect(recoverLegacyBirCasSource({ ...original, receipt }, scope)?.seller).toMatchObject({
			branchCode: "00000",
			ptuNo: "",
			eInvoicePermitNo: "PTI-TEST",
		})
	})

	it("recovers explicitly recorded non-VAT and exempt lines under the combined archived bucket", () => {
		const original = snapshot()
		const receipt = {
			...original.receipt,
			sellerVatRegistrationType: "non_vat",
			netAmount: 36,
			outputVat: 0,
			vatableSales: 0,
			vatZeroRatedSales: 0,
			vatExemptSales: 36,
			nonVatSales: 18,
			exemptSales: 18,
			lineItems: [
				{ ...original.receipt.lineItems[2]!, taxType: "non_vat" },
				{ ...original.receipt.lineItems[2]!, taxType: "vat_exempt" },
			],
		}
		expect(recoverLegacyBirCasSource({ ...original, receipt }, scope)).toMatchObject({
			invoice: { vatExemptAmount: "36.00" },
			lines: [{ taxType: "non_vat" }, { taxType: "vat_exempt" }],
		})
		receipt.nonVatSales = 17
		expect(recoverLegacyBirCasSource({ ...original, receipt }, scope)).toBeNull()
	})

	it.each([
		["paper-issued invoice", { isElectronicInvoice: false }],
		["draft", { isDraft: true }],
		["statutory discount", { scPwdDiscount: 30 }],
		["incorrect VAT class", { vatableSales: 176 }],
		["incorrect net total", { netAmount: 213 }],
		["conflicting branch", { sellerBranchCode: "00001" }],
		["missing original branch", { sellerBranchCode: null, sellerTin: "123-456-789" }],
		["different original number", { documentNo: "000043" }],
	])("declines %s", (_label, changes) => {
		const original = snapshot()
		expect(
			recoverLegacyBirCasSource(
				{ ...original, receipt: { ...original.receipt, ...changes } },
				scope
			)
		).toBeNull()
	})

	it.each([
		["unreconciled face amount", { amount: 111 }],
		["taxable VAT inclusive discount", { unitPrice: 57, discountAmount: 2 }],
		["incorrect tax code", { taxType: "" }],
		["non-CAS quantity precision", { quantity: 2.0001 }],
	])("declines a line with %s", (_label, changes) => {
		const original = snapshot()
		Object.assign(original.receipt.lineItems[0]!, changes)
		expect(recoverLegacyBirCasSource(original, scope)).toBeNull()
	})
})
