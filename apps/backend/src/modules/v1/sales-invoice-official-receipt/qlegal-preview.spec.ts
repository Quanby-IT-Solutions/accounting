import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { DEFAULT_RECEIPT_TEMPLATE } from "@repo/contracts/receipt-template"

import { buildQlegalInvoiceHtml, qlegalReceiptPreview } from "./qlegal-invoice-pdf"

const companyLogo = readFileSync(resolve(__dirname, "../../../assets/quanby.png"))
jest.mock("@/modules/s3/s3.service", () => ({
	S3Service: class {
		getFile = async () => companyLogo
	},
}))

const invoice = {
	companyId: "company",
	documentType: "service_invoice",
	primaryDocumentNo: "000123",
	lineItems: [{ vatInclusive: false, vatAmount: "120.00" }],
} as any
const preview = {
	receiptNo: "000123",
	taxpayerName: "Seller Inc.",
	tradeName: "Seller",
	tin: "000",
	registeredAddress: "Address",
	branchCode: "00000",
	customerName: "Client <script>test</script>",
	customerAddress: "Client address",
	customerTin: "123",
	payments: [],
	discountDetails: [],
	lineItems: [
		{
			description: "QREDITS",
			unit: "PCS",
			quantity: "10",
			unitPrice: "100.00",
			netAmount: "1000.00",
		},
	],
	summary: {
		subtotal: "1000.00",
		grandTotal: "1120.00",
		outputVat: "120.00",
		vatableSales: "1000.00",
		vatExemptSales: "0.00",
		zeroRatedSales: "0.00",
		discountTotal: "0.00",
		scPwdDiscount: "0.00",
		withholdingTax: "0.00",
		additionalVat: "0.00",
		totalAmountDue: "1120.00",
		balanceDue: "1120.00",
	},
} as any

describe("QLegal invoice preview template", () => {
	it.each(["vat", "non_vat", "unconfigured"] as const)(
		"passes the authoritative seller %s registration to the PDF renderer independently of VAT totals",
		sellerVatRegistrationType => {
			expect(
				qlegalReceiptPreview(invoice, { ...preview, sellerVatRegistrationType })
			).toMatchObject({
				sellerVatRegistrationType,
				outputVat: 120,
			})
		}
	)
	it("shows VAT-inclusive totals correctly for VAT-exclusive QREDITS", () => {
		expect(qlegalReceiptPreview(invoice, preview)).toMatchObject({
			documentLabel: "Service Invoice",
			grossAmount: 1120,
			additionalVat: 120,
			netAmount: 1120,
			totalAmountDue: 1120,
			salesType: "credit",
			lineItems: [
				{ description: "QREDITS", unit: "PCS", quantity: 10, unitPrice: 100, amount: 1000 },
			],
		})
	})
	it("uses configured branding and black document accents, with an intact embedded logo", async () => {
		const html = await buildQlegalInvoiceHtml(invoice, preview, {
			...DEFAULT_RECEIPT_TEMPLATE,
			brandName: "Custom Brand",
			accentColor: "#ca0083",
			logoUrl:
				"/upload/file?key=companies%2Fcompany%2Fprofile%2F11111111-1111-4111-8111-111111111111.png",
			footerHtml: "<p>Custom footer</p>",
		})
		expect(html).toContain("Custom Brand")
		expect(html).toContain("--qb-receipt-accent:#000000")
		expect(html).not.toContain("#ca0083")
		expect(html).toContain("qb-receipt-signature-grid")
		expect(html).toContain("qb-receipt-invoice-compliance")
		expect(html).toContain("Custom footer")
		expect(html).toContain("Client &lt;script&gt;test&lt;/script&gt;")
		const logo = html.match(/src="data:image\/png;base64,([^"]+)"/)
		expect(logo).not.toBeNull()
		expect(Buffer.from(logo![1]!, "base64").equals(companyLogo)).toBe(true)
		expect(companyLogo.length).toBeGreaterThan(1000000)
	})
})
