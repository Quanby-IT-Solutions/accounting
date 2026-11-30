import {
	calculateInvoiceAmounts,
	type InvoiceCalculationInput,
} from "@repo/contracts/invoice-calculation"
import {
	buildReceiptDocumentMarkup,
	DEFAULT_RECEIPT_TEMPLATE,
	type ReceiptPreviewData,
} from "@repo/contracts/receipt-template"

import { qlegalReceiptPreview } from "./qlegal-invoice-pdf"

function receipt(input: InvoiceCalculationInput): ReceiptPreviewData {
	const value = calculateInvoiceAmounts(input)
	return {
		companyId: "company-a",
		documentNo: "DRAFT",
		documentLabel: "Sales Invoice",
		branchId: "",
		terminalId: "",
		customerName: "Customer",
		transactionDate: "2026-11-09",
		salesType: "credit",
		description: "Goods",
		quantity: 1,
		unitPrice: 112,
		sellerVatRegistrationType: input.sellerIsNonVat ? "non_vat" : "vat",
		taxTreatment: input.sellerIsNonVat ? "non_vat" : "vatable",
		calculationComplete: value.isComplete,
		calculationErrors: value.errors,
		grossAmount: Number(value.grossAmount),
		discountAmount: Number(value.lineDiscount),
		vatableSales: Number(value.vatableSales),
		outputVat: Number(value.vatAmount),
		netAmount: Number(value.netAmount),
		totalSalesVatInclusive: Number(value.totalSalesVatInclusive),
		lessVat: Number(value.lessVat),
		amountNetOfVat: Number(value.amountNetOfVat),
		discountBase: Number(value.discountBase),
		statutoryDiscountAmount: Number(value.scPwdDiscount),
		withholdingTax: Number(value.withholdingTax),
		totalAmountDue: Number(value.totalAmountDue),
		lineItems: value.lines.map(line => ({
			description: "Goods",
			quantity: Number(line.quantity),
			unitPrice: Number(line.unitPrice),
			amount: Number(line.netAmount),
			calculationComplete: line.isComplete,
		})),
	}
}
const vatLine = {
	quantity: "2",
	unitPrice: "112",
	discountAmount: "22.40",
	taxType: "vatable" as const,
	taxRate: "0.12",
	vatInclusive: true,
}
const row = (label: string, amount: string) => new RegExp(`<th>${label}</th><td>${amount}</td>`)

describe("invoice printed arithmetic", () => {
	it("reconciles VAT-inclusive trade discount and withholding without labeling it statutory", () => {
		const html = buildReceiptDocumentMarkup(
			receipt({ lines: [vatLine], withholdingTax: "2" }),
			DEFAULT_RECEIPT_TEMPLATE
		)
		expect(html).toMatch(row("Total Sales<br /><small>\\(VAT Inclusive\\)</small>", "224.00"))
		expect(html).toMatch(row("Less: VAT", "24.00"))
		expect(html).toMatch(row("Amount : Net of VAT", "200.00"))
		expect(html).toContain(
			"Less: Discount<br /><small>[SC/PWD/NAAC/MOV/SP]</small></th><td>20.00</td>"
		)
		expect(html).toMatch(row("Add: VAT", "21.60"))
		expect(html).toMatch(row("Less: Creditable Withholding Tax [(]CWT[)]", "2.00"))
		expect(html).toMatch(row("TOTAL AMOUNT DUE", "199.60"))
	})
	it("prints NON-VAT trade discount once", () => {
		const html = buildReceiptDocumentMarkup(
			receipt({
				sellerIsNonVat: true,
				lines: [
					{ ...vatLine, unitPrice: "100", discountAmount: "20", taxType: "non_vat", taxRate: "0" },
				],
			}),
			DEFAULT_RECEIPT_TEMPLATE
		)
		expect(html).toMatch(row("Total Sales", "200.00"))
		expect(html).toContain(
			"Less: Discount<br /><small>[SC/PWD/NAAC/MOV/SP]</small></th><td>20.00</td>"
		)
		expect(html).toMatch(row("TOTAL AMOUNT DUE", "180.00"))
		expect(html).not.toContain("<th>Add: VAT</th>")
	})
	it("keeps unreadable amounts pending instead of showing a zero invoice", () => {
		const html = buildReceiptDocumentMarkup(
			receipt({ lines: [{ ...vatLine, quantity: "" }] }),
			DEFAULT_RECEIPT_TEMPLATE
		)
		expect(html).toMatch(row("TOTAL AMOUNT DUE", "Pending"))
		expect(html).toContain('class="qb-receipt-right">Pending</td>')
	})
	it("uses stored invoice snapshots for PDF totals without adding header VAT again", () => {
		const invoice = {
			companyId: "company-a",
			primaryDocumentNo: "000001",
			documentType: "sales_invoice",
			lineItems: [{ ...vatLine, vatAmount: "21.60", netAmount: "201.60", taxType: "vatable" }],
		} as any
		const preview = {
			lineItems: [{ ...vatLine, netAmount: "201.60", description: "Goods", unit: "piece" }],
			payments: [],
			discountDetails: [],
			summary: {
				subtotal: "224.00",
				grandTotal: "201.60",
				discountTotal: "22.40",
				vatableSales: "180.00",
				vatExemptSales: "0",
				zeroRatedSales: "0",
				outputVat: "21.60",
				scPwdDiscount: "0",
				withholdingTax: "2",
				additionalVat: "21.60",
				totalAmountDue: "221.20",
				balanceDue: "199.60",
			},
		} as any
		const result = qlegalReceiptPreview(invoice, preview)
		expect(result).toMatchObject({
			calculationComplete: true,
			totalSalesVatInclusive: 224,
			lessVat: 24,
			amountNetOfVat: 200,
			discountBase: 20,
			additionalVat: 21.6,
			totalAmountDue: 199.6,
		})
		expect(preview.summary.totalAmountDue).toBe("221.20")
	})
})
