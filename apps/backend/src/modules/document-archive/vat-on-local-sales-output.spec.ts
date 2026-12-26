import {
	buildReceiptDocumentMarkup,
	DEFAULT_RECEIPT_TEMPLATE,
	type ReceiptPreviewData,
} from "@repo/contracts/receipt-template"

import { buildArchivedInvoiceEisSource, buildDocumentSnapshot } from "./archive-snapshot"
import type { DocumentSnapshot } from "./archive-types"
import {
	buildBirCasSalesDataPreview,
	buildBirCasTransmissionDocuments,
	formatBirCasJsonFiles,
	freezeLocalVatCasPreview,
} from "./bir-cas-sales-data"
import { buildInvoiceSalesData } from "./invoice-sales-data"

const buyerVat = {
	remittance: "buyer_withholding" as const,
	taxableSales: "100.00",
	vatAmount: "12.00",
	grossTransactionValue: "112.00",
	amountDueToSeller: "98.00",
}

const scope = {
	companyId: "local-seller",
	invoiceId: 81,
	documentNumber: "000081",
	documentId: "fa621c2b-4383-4d52-9898-5eb5d55a9e32",
}

const receipt: ReceiptPreviewData = {
	companyId: scope.companyId,
	documentNo: scope.documentNumber,
	isDraft: false,
	isElectronicInvoice: true,
	sellerVatRegistrationType: "vat",
	taxTreatment: "vatable",
	branchId: "1",
	terminalId: "",
	customerName: "Local Business Buyer",
	transactionDate: "2026-12-20",
	salesType: "credit",
	description: "Test item",
	quantity: 1,
	unitPrice: 112,
	grossAmount: 112,
	discountAmount: 0,
	vatableSales: 100,
	outputVat: 0,
	netAmount: 100,
	withholdingTax: 2,
	totalAmountDue: 98,
}

const archivedSource = {
	version: 1,
	receipt,
	eisSource: {
		version: 1,
		profile: "issued-invoice-sales-reporting-v1" as const,
		invoice: {
			id: scope.invoiceId,
			companyId: scope.companyId,
			documentNo: scope.documentNumber,
			documentType: "sales_invoice",
			transactionDate: "2026-12-20",
			sellerVatRegistrationType: "vat",
			netAmount: "100.00",
			outputVatAmount: "0.00",
			vatableAmount: "100.00",
			vatExemptAmount: "0.00",
			zeroRatedAmount: "0.00",
			withholdingTax: "2.00",
			vatOnLocalSales: buyerVat,
		},
		seller: {
			tin: "123-456-789-00000",
			branchCode: "00000",
			registeredName: "Local RBE",
			businessName: "Local RBE",
			email: "",
			address: "1 Sample Street",
			ptuNo: "DEMO-PTU",
			eInvoicePermitNo: "DEMO-PTI",
		},
		buyer: {
			name: "Local Business Buyer",
			businessName: "Local Business Buyer",
			tin: "111-222-333-00000",
			email: "",
			address: "",
		},
		lines: [
			{
				lineNo: 1,
				description: "Test item",
				unit: "unit",
				quantity: "1.0000",
				taxType: "vatable",
				revenueAmount: "100.00",
				outputVatAmount: "0.00",
				localSalesVatAmount: "12.00",
				eisNetBase: "100.00",
				eisNetDiscount: "0.00",
				eisTaxSales: "100.00",
			},
		],
	},
}

it("prints local VAT, the gross transaction and the amount payable to the seller", () => {
	const localReceipt: ReceiptPreviewData = {
		...receipt,
		vatOnLocalSales: buyerVat,
		lineItems: [
			{
				description: "Goods",
				quantity: 1,
				unitPrice: 112,
				amount: 100,
				taxType: "vatable",
				vatInclusive: true,
				localSalesVatAmount: "12.00",
			},
		],
	}
	const html = buildReceiptDocumentMarkup(localReceipt, {
		...DEFAULT_RECEIPT_TEMPLATE,
		showVatBreakdown: false,
	})
	expect(html).toContain("VAT on Local Sales")
	expect(html).toContain("BIR Form 1600-VT")
	expect(html).toContain("Gross Line Amount")
	expect(html).toMatch(/VAT-inclusive unit price[\s\S]+>112\.00<\/td>[\s\S]+>112\.00<\/td>/)
	expect(html).toMatch(/Gross Transaction Value<\/th><td>112\.00<\/td>/)
	expect(html).toMatch(/AMOUNT DUE TO SELLER<\/th><td>98\.00<\/td>/)
	expect(html).toMatch(/Withholding Tax \(CWT\)<\/th><td>2\.00<\/td>/)
	expect(buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE)).not.toContain(
		"VAT on Local Sales"
	)
})

it("prints the recorded non-VAT seller status and the local VAT charged by an eligible RBE", () => {
	const localReceipt: ReceiptPreviewData = {
		...receipt,
		sellerVatRegistrationType: "non_vat",
		vatOnLocalSales: { ...buyerVat, remittance: "seller_b2c", amountDueToSeller: "110.00" },
	}
	const html = buildReceiptDocumentMarkup(localReceipt, {
		...DEFAULT_RECEIPT_TEMPLATE,
		templateType: "non_vat_invoice",
	})
	expect(html).toContain("NON-VAT REG TIN")
	expect(html).toContain("VAT on Local Sales")
	expect(html).not.toContain("THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX")
	expect(html).not.toContain("Less: VAT to be remitted by buyer")
	expect(html).toMatch(/AMOUNT DUE TO SELLER<\/th><td>110\.00<\/td>/)
})

it("maps recorded local VAT separately from CWT in CAS and keeps the cash due to the seller", () => {
	const [document] = buildBirCasTransmissionDocuments(archivedSource, scope, "12345678")
	expect(document).toMatchObject({
		CompInvoiceId: scope.documentNumber,
		TransClass: "01",
		TotNetSalesAftDisct: 100,
		VATAmt: 12,
		WithholdIncome: 2,
		WithholdBusVAT: 12,
		NetAmtPay: 98,
	})
})

it("requires review for Form 0605 or a discrepancy in archived local VAT", () => {
	for (const change of [{ remittance: "buyer_goods_ecozone" }, { vatAmount: "11.99" }]) {
		const fixture = structuredClone(archivedSource)
		Object.assign(fixture.eisSource.invoice.vatOnLocalSales, change)
		expect(() => buildBirCasTransmissionDocuments(fixture, scope, "12345678")).toThrow(
			/VAT on Local Sales/
		)
	}
})

it("retains raw CAS candidate bytes in the immutable archive and rejects a mismatched source", () => {
	const snapshot: DocumentSnapshot = {
		...archivedSource,
		version: 1,
		template: DEFAULT_RECEIPT_TEMPLATE,
		eisSource: { ...archivedSource.eisSource, version: 1 },
	}
	const frozen = freezeLocalVatCasPreview(snapshot, scope)
	expect(frozen?.rawDocuments).toHaveLength(1)
	const issued = { ...snapshot, frozenCasPreview: frozen }
	const preview = buildBirCasSalesDataPreview(issued, scope)
	expect(preview.birSubmission).toBe(false)
	expect(formatBirCasJsonFiles(preview, scope.documentNumber).bytes.toString("utf8")).toBe(
		frozen?.rawDocuments[0]
	)
	expect(() => buildBirCasSalesDataPreview(issued, { ...scope, invoiceId: 82 })).toThrow(
		/reporting facts do not match/
	)
	const directPayment = structuredClone(snapshot)
	directPayment.eisSource!.invoice.vatOnLocalSales!.remittance = "buyer_goods_ecozone"
	expect(freezeLocalVatCasPreview(directPayment, scope)).toBeUndefined()
})

it("freezes invoice/line local VAT amounts and exports the saved seller and buyer tax split", () => {
	const posting = archivedSource.eisSource
	const source = {
		invoice: {
			id: scope.invoiceId,
			company_id: scope.companyId,
			invoice_no: scope.documentNumber,
			record_origin: "system_issued",
			status: "posted",
			document_type: "sales_invoice",
			transaction_date: "2026-12-20",
			seller_vat_registration_type: "vat",
			gross_amount: "112.00",
			vatable_amount: "100.00",
			output_vat_amount: "0.00",
			net_amount: "100.00",
			withholding_tax: "2.00",
		},
		company: {
			id: scope.companyId,
			legal_name: "Local RBE",
			tin: "123-456-789",
			business_address: "1 Sample Street",
			branch_code: "00000",
			ptu_accreditation_no: "DEMO-PTU",
		},
		customer: { name: "Local Business Buyer", tin: "111-222-333-00000" },
		lines: [
			{
				line_no: 1,
				description: "Test item",
				unit: "unit",
				quantity: "1.0000",
				unit_price: "112.00",
				tax_type: "vatable",
				vat_inclusive: true,
				output_vat_amount: "0.00",
				net_amount: "100.00",
			},
		],
		eisPostingFacts: { ...posting.invoice, lines: posting.lines },
	}
	const snapshot = buildDocumentSnapshot(source, "invoice")
	snapshot.sourceIdentity = {
		companyId: scope.companyId,
		invoiceId: scope.invoiceId,
		branchId: null,
		paymentId: null,
	}
	snapshot.eisSource = buildArchivedInvoiceEisSource(source, snapshot, source.eisPostingFacts)
	expect(snapshot.receipt).toMatchObject({
		vatOnLocalSales: buyerVat,
		lineItems: [{ localSalesVatAmount: "12.00", vatAmount: 0 }],
	})
	expect(snapshot.eisSource).toMatchObject({
		invoice: { vatOnLocalSales: buyerVat },
		lines: [{ localSalesVatAmount: "12.00", outputVatAmount: "0.00" }],
	})
	const data: unknown = JSON.parse(buildInvoiceSalesData(snapshot, scope).toString("utf8"))
	expect(data).toMatchObject({
		invoice: { vatOnLocalSales: buyerVat },
		lines: [{ localSalesVatAmount: "12.00", amount: "100.00" }],
		totals: { withholdingTax: "2.00", outputVat: "0.00", totalAmountDue: "98.00" },
	})
})
