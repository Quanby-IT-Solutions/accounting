import { DEFAULT_RECEIPT_TEMPLATE, type ReceiptPreviewData } from "@repo/contracts/receipt-template"

import { buildInvoicePdfHtml } from "./qlegal-invoice-pdf"

jest.mock("node:fs/promises", () => ({ readFile: jest.fn(async () => Buffer.from("test-asset")) }))
jest.mock("playwright", () => ({ chromium: {} }))
jest.mock("@/modules/s3/s3.service", () => ({ S3Service: class {} }))

const receipt: ReceiptPreviewData = {
	companyId: "company-a",
	documentNo: "000003",
	documentLabel: "Service Invoice",
	branchId: "",
	terminalId: "",
	customerName: "Customer",
	transactionDate: "2026-10-27",
	salesType: "credit",
	description: "Consultation",
	quantity: 1,
	unitPrice: 100,
	grossAmount: 100,
	discountAmount: 0,
	vatableSales: 100,
	outputVat: 0,
	netAmount: 100,
}

describe("draft invoice PDF watermark", () => {
	it.each(["Sales Invoice", "Service Invoice"])(
		"keeps the Non-VAT %s title and seller identity inside the PDF document without an outside heading",
		async documentLabel => {
			const html = await buildInvoicePdfHtml(
				{
					...receipt,
					documentLabel,
					sellerTin: "123-456-789-00000",
					sellerVatRegistrationType: "non_vat",
				},
				DEFAULT_RECEIPT_TEMPLATE
			)
			expect(html).not.toContain('class="qb-receipt-vat-title"')
			expect(html).not.toContain("NON-VAT INVOICE")
			expect(html).toContain("NON-VAT REGISTERED TIN 123-456-789-00000")
			expect(html).toContain(
				`<span class="qb-receipt-title-kind">${documentLabel === "Sales Invoice" ? "SALES" : "SERVICE"}</span><span class="qb-receipt-title-main">INVOICE</span>`
			)
		}
	)
	it.each(["vat", "non_vat"] as const)(
		"marks a %s draft review PDF as not issued even when editable template draft badges are disabled",
		async sellerVatRegistrationType => {
			const html = await buildInvoicePdfHtml(
				{ ...receipt, isDraft: true, sellerVatRegistrationType },
				{ ...DEFAULT_RECEIPT_TEMPLATE, showDraftBadge: false }
			)
			expect(html).toContain("DRAFT - NOT ISSUED")
			expect(html).toContain("position:fixed")
		}
	)
	it("does not put a draft watermark on an issued invoice", async () => {
		const html = await buildInvoicePdfHtml({ ...receipt, isDraft: false }, DEFAULT_RECEIPT_TEMPLATE)
		expect(html).not.toContain("DRAFT - NOT ISSUED")
	})
})
