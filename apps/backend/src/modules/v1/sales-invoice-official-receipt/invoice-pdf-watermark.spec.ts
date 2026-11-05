import { chromium } from "playwright"

import { DEFAULT_RECEIPT_TEMPLATE, type ReceiptPreviewData } from "@repo/contracts/receipt-template"

import { buildInvoicePdfHtml, qlegalReceiptPreview, renderInvoicePdf } from "./qlegal-invoice-pdf"

jest.mock("node:fs/promises", () => ({ readFile: jest.fn(async () => Buffer.from("test-asset")) }))
jest.mock("playwright", () => ({ chromium: { launch: jest.fn() } }))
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
	it.each([
		["non_vat", "NON-VAT"],
		["out_of_scope", "OUT-OF-SCOPE SALE"],
		["vat_exempt", "VAT-EXEMPT SALE"],
	])("keeps saved %s treatment visible in the PDF", async (taxTreatment, label) => {
		const saved = qlegalReceiptPreview(
			{
				companyId: "company-a",
				primaryDocumentNo: "000003",
				documentType: "sales_invoice",
				status: "posted",
				lineItems: [],
			} as never,
			{
				taxTreatment,
				sellerVatRegistrationType: "vat",
				tin: "123-456-789-00000",
				lineItems: [],
				discountDetails: [],
				payments: [],
				summary: {
					subtotal: "100.00",
					discountTotal: "0.00",
					vatableSales: "0.00",
					vatExemptSales: "100.00",
					zeroRatedSales: "0.00",
					outputVat: "0.00",
					grandTotal: "100.00",
					scPwdDiscount: "0.00",
					withholdingTax: "0.00",
					additionalVat: "0.00",
					totalAmountDue: "100.00",
					balanceDue: "100.00",
				},
			} as never
		)
		const html = await buildInvoicePdfHtml(saved, DEFAULT_RECEIPT_TEMPLATE)
		const header = html.match(/<header class="qb-receipt-header">([\s\S]*?)<\/header>/)?.[1]
		expect(header).toBeDefined()
		const [seller, title] = header!.split('<div class="qb-receipt-title-block">')
		if (taxTreatment === "non_vat") {
			expect(seller).toContain(
				'<div class="qb-receipt-muted">NON-VAT REGISTERED TIN 123-456-789-00000</div>'
			)
			expect(seller).not.toContain("Tax treatment:")
		} else {
			expect(seller).toContain(`Tax treatment: ${label}`)
			expect(seller).toContain("VAT REGISTERED TIN 123-456-789-00000")
		}
		expect(title).not.toContain(label)
		expect(html).not.toContain('class="qb-receipt-title-subtitle"')
		expect(html).toContain("TOTAL AMOUNT DUE</th><td>100.00</td>")
	})
})

describe("invoice PDF network policy", () => {
	const mode = process.env.DEPLOYMENT_MODE
	const origins = process.env.INVOICE_PDF_ASSET_ORIGINS
	afterEach(() => {
		if (mode === undefined) delete process.env.DEPLOYMENT_MODE
		else process.env.DEPLOYMENT_MODE = mode
		if (origins === undefined) delete process.env.INVOICE_PDF_ASSET_ORIGINS
		else process.env.INVOICE_PDF_ASSET_ORIGINS = origins
	})
	it.each(["onpremise", "cloud"])(
		"enforces %s image access while keeping embedded fonts and logos",
		async deploymentMode => {
			process.env.DEPLOYMENT_MODE = deploymentMode
			process.env.INVOICE_PDF_ASSET_ORIGINS = "https://trusted.example.invalid"
			let intercept: (route: any) => Promise<unknown>
			const route = {
				request: () => ({
					url: () => "https://trusted.example.invalid/logo.png",
					resourceType: () => "image",
				}),
				abort: jest.fn(),
				fetch: jest.fn().mockResolvedValue({ ok: () => true }),
				fulfill: jest.fn(),
			}
			const page = {
				route: jest.fn(async (_pattern, handler) => {
					intercept = handler
				}),
				setContent: jest.fn(async html => {
					expect(html).toContain("data:font/ttf;base64,")
					expect(html).toContain("data:image/png;base64,")
					await intercept(route)
				}),
				evaluate: jest.fn(),
				locator: () => ({ evaluateAll: async () => false }),
				pdf: jest.fn().mockResolvedValue(Buffer.from("%PDF-test")),
			}
			const close = jest.fn()
			jest.mocked(chromium.launch).mockResolvedValue({ newPage: async () => page, close } as never)
			await expect(renderInvoicePdf(receipt, DEFAULT_RECEIPT_TEMPLATE)).resolves.toEqual(
				Buffer.from("%PDF-test")
			)
			expect(close).toHaveBeenCalled()
			if (deploymentMode === "onpremise") {
				expect(route.abort).toHaveBeenCalled()
				expect(route.fetch).not.toHaveBeenCalled()
			} else {
				expect(route.fetch).toHaveBeenCalledWith({ maxRedirects: 0, timeout: 10000 })
				expect(route.fulfill).toHaveBeenCalled()
			}
		}
	)
})

it.each(["voided", "refunded", "cancelled"])(
	"clearly marks archived %s invoice snapshots",
	async documentStatus => {
		const html = await buildInvoicePdfHtml(
			{ ...receipt, documentStatus, isDraft: false },
			DEFAULT_RECEIPT_TEMPLATE
		)
		expect(html).toContain(`${documentStatus.toUpperCase()} - NOT VALID FOR COLLECTION`)
	}
)
it("keeps a refund receipt distinct from a closed invoice watermark", async () => {
	const html = await buildInvoicePdfHtml(
		{
			...receipt,
			documentStatus: "refunded",
			documentLabel: "Refund Receipt",
			paymentDetails: {
				kind: "refund",
				invoiceReference: "000003",
				method: "cash",
				reference: "RF-7",
				amountApplied: -100,
				amountTendered: -100,
				change: 0,
				balanceBefore: 0,
				balanceAfter: 100,
			},
		},
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" }
	)
	expect(html).toContain("REFUND RECEIPT")
	expect(html).toContain("AMOUNT REFUNDED")
	expect(html).toContain("REFUNDED TO:")
	expect(html).toContain("Refund Date:")
	expect(html).toContain("Amount returned:</th><td>100.00</td>")
	expect(html).not.toContain("Amount tendered:")
	expect(html).not.toContain("Change:</th>")
	expect(html).not.toContain("NOT VALID FOR COLLECTION")
})
it("closes Chromium when the document job is cancelled", async () => {
	const controller = new AbortController()
	let rejectPdf!: (error: Error) => void
	const close = jest.fn(async () => {
		rejectPdf?.(new Error("Browser closed"))
	})
	const page = {
		route: async () => {},
		setContent: async () => {},
		evaluate: async () => {},
		locator: () => ({ evaluateAll: async () => false }),
		pdf: jest.fn(
			async () =>
				new Promise<Buffer>((_resolve, reject) => {
					rejectPdf = reject
					controller.abort()
				})
		),
	}
	jest.mocked(chromium.launch).mockResolvedValue({ newPage: async () => page, close } as never)
	await expect(
		renderInvoicePdf(receipt, DEFAULT_RECEIPT_TEMPLATE, controller.signal)
	).rejects.toThrow("Browser closed")
	expect(close).toHaveBeenCalled()
})

it("prints explicit NON-VAT sales breakdown without a buyer VAT charge", async () => {
	const html = await buildInvoicePdfHtml(
		{
			...receipt,
			sellerVatRegistrationType: "non_vat",
			taxTreatment: "mixed",
			grossAmount: 1120,
			netAmount: 1120,
			vatableSales: 0,
			outputVat: 0,
			nonVatSales: 1000,
			exemptSales: 120,
			withholdingTax: 20,
			totalAmountDue: 1100,
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	expect(html).toContain("Sales Subject to<br />Percentage Tax</th><td>1,000.00")
	expect(html).toContain("Exempt Sales</th><td>120.00")
	expect(html).not.toContain("<th>Add: VAT</th>")
	expect(html).toContain("THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.")
	expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,100.00")
})

it("prints EXEMPT when a NON-VAT sale is explicitly exempt from business tax", async () => {
	const html = await buildInvoicePdfHtml(
		{
			...receipt,
			sellerVatRegistrationType: "non_vat",
			taxTreatment: "vat_exempt",
			vatableSales: 0,
			nonVatSales: 0,
			exemptSales: 100,
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	expect(html).toContain("Tax treatment: EXEMPT")
	expect(html).not.toContain("Tax treatment: VAT-EXEMPT SALE")
})

it("keeps legacy NON-VAT sales separate from withholding without inventing percentage-tax classification", async () => {
	const html = await buildInvoicePdfHtml(
		{
			...receipt,
			sellerVatRegistrationType: "non_vat",
			taxTreatment: "non_vat",
			grossAmount: 1120,
			netAmount: 1100,
			vatExemptSales: 1120,
			vatableSales: 0,
			withholdingTax: 20,
			totalAmountDue: 1100,
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	expect(html).toContain("Non-VAT Sales</th><td>1,120.00")
	expect(html).not.toContain("Sales Subject to<br />Percentage Tax")
	expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,100.00")
})
