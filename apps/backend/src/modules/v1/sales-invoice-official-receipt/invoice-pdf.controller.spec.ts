import { DEFAULT_RECEIPT_TEMPLATE } from "@repo/contracts/receipt-template"

import { InvoicePdfController } from "./invoice-pdf.controller"
import { qlegalReceiptPreview, renderInvoicePdf } from "./qlegal-invoice-pdf"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
	qlegalReceiptPreview: jest.fn(),
}))

const draftReceipt = {
	companyId: "client-company",
	documentNo: "000001",
	branchId: "",
	terminalId: "",
	customerName: "Customer",
	transactionDate: "2026-10-27",
	salesType: "cash",
	documentLabel: "Sales Invoice",
	description: "Service",
	quantity: 1,
	unitPrice: 100,
	grossAmount: 100,
	discountAmount: 0,
	vatableSales: 100,
	outputVat: 0,
	netAmount: 100,
}

it.each(["vat", "non_vat", "unconfigured"] as const)(
	"overrides draft seller registration with the company's saved %s status before rendering the PDF",
	async sellerVatRegistrationType => {
		const template = { ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType }
		const service = {
			getTemplate: jest.fn().mockResolvedValue(template),
			assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
		}
		const controller = new InvoicePdfController(service as never)
		jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
		await controller.pdf(
			{
				receipt: {
					...draftReceipt,
					sellerVatRegistrationType: sellerVatRegistrationType === "vat" ? "non_vat" : "vat",
					isDraft: false,
				},
			},
			{ user: { id: "client-admin" } } as never
		)
		expect(service.getTemplate).toHaveBeenCalledWith(
			"client-company",
			"vat_invoice",
			"client-admin"
		)
		expect(service.assertInvoiceScope).toHaveBeenCalledWith("client-company", "sales_invoice")
		expect(renderInvoicePdf).toHaveBeenLastCalledWith(
			expect.objectContaining({ sellerVatRegistrationType, isDraft: true }),
			expect.objectContaining({ sellerVatRegistrationType })
		)
	}
)

it.each(["vatable", "non_vat", "vat_exempt", "zero_rated", "out_of_scope", "mixed"])(
	"keeps draft treatment %s through PDF validation and saved seller identity replacement",
	async taxTreatment => {
		const service = {
			getTemplate: jest
				.fn()
				.mockResolvedValue({ ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType: "vat" }),
			assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
		}
		jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
		await new InvoicePdfController(service as never).pdf(
			{ receipt: { ...draftReceipt, taxTreatment } },
			{ user: { id: "actor-a" } } as never
		)
		expect(renderInvoicePdf).toHaveBeenLastCalledWith(
			expect.objectContaining({ taxTreatment, sellerVatRegistrationType: "vat" }),
			expect.anything()
		)
	}
)

it.each(["not-a-tax-treatment", "constructor", 12, null])(
	"rejects invalid draft treatment %j before reading company settings or rendering",
	async taxTreatment => {
		const service = { getTemplate: jest.fn(), assertInvoiceScope: jest.fn() }
		const renderCount = jest.mocked(renderInvoicePdf).mock.calls.length
		await expect(
			new InvoicePdfController(service as never).pdf(
				{ receipt: { ...draftReceipt, taxTreatment } },
				{ user: { id: "actor-a" } } as never
			)
		).rejects.toThrow("Invalid invoice PDF request.")
		expect(service.getTemplate).not.toHaveBeenCalled()
		expect(renderInvoicePdf).toHaveBeenCalledTimes(renderCount)
	}
)

it.each(["draft", "posted", "paid"])(
	"uses the saved invoice's %s status for its PDF watermark",
	async status => {
		const invoice = { id: 3, companyId: "client-company", status }
		const template = { ...DEFAULT_RECEIPT_TEMPLATE, showDraftBadge: false }
		const service = {
			get: jest.fn().mockResolvedValue(invoice),
			preview: jest.fn().mockResolvedValue({}),
			getTemplate: jest.fn().mockResolvedValue(template),
		}
		jest.mocked(qlegalReceiptPreview).mockReturnValue({
			companyId: invoice.companyId,
			documentNo: "000003",
			isDraft: status === "draft",
		} as never)
		jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
		await new InvoicePdfController(service as never).pdf({ id: 3 }, {
			user: { id: "actor-a" },
		} as never)
		expect(service.get).toHaveBeenCalledWith(3, "actor-a")
		expect(service.preview).toHaveBeenCalledWith(3, "actor-a")
		expect(renderInvoicePdf).toHaveBeenLastCalledWith(
			expect.objectContaining({ isDraft: status === "draft" }),
			expect.anything()
		)
	}
)

it.each([
	{ taxTreatment: "vatable" },
	{ taxTreatment: "zero_rated" },
	{ outputVat: 12 },
	{ additionalVat: 3 },
])("rejects incompatible NON-VAT draft tax data %j before rendering", async invalidTax => {
	const service = {
		getTemplate: jest
			.fn()
			.mockResolvedValue({ ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType: "non_vat" }),
		assertInvoiceScope: jest.fn(),
	}
	jest.mocked(renderInvoicePdf).mockClear()
	await expect(
		new InvoicePdfController(service as never).pdf(
			{ receipt: { ...draftReceipt, ...invalidTax } },
			{ user: { id: "actor" } } as never
		)
	).rejects.toThrow("NON-VAT businesses cannot issue a VAT invoice.")
	expect(renderInvoicePdf).not.toHaveBeenCalled()
})

it("preserves the shared computed summary through PDF validation and refuses incomplete OCR drafts", async () => {
	const service = {
		getTemplate: jest.fn().mockResolvedValue(DEFAULT_RECEIPT_TEMPLATE),
		assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
	}
	const controller = new InvoicePdfController(service as never)
	const receipt = {
		...draftReceipt,
		calculationComplete: true,
		calculationErrors: [],
		totalSalesVatInclusive: 112,
		lessVat: 12,
		amountNetOfVat: 100,
		discountBase: 0,
		statutoryDiscountAmount: 0,
		netAmount: 112,
		outputVat: 12,
		lineItems: [
			{
				description: "Goods",
				quantity: 1,
				unitPrice: 112,
				amount: 112,
				discountAmount: 0,
				vatAmount: 12,
				vatInclusive: true,
				calculationComplete: true,
			},
		],
	}
	await controller.pdf({ receipt }, { user: { id: "actor" } } as never)
	expect(renderInvoicePdf).toHaveBeenLastCalledWith(
		expect.objectContaining({
			calculationComplete: true,
			calculationErrors: [],
			totalSalesVatInclusive: 112,
			lessVat: 12,
			amountNetOfVat: 100,
			lineItems: receipt.lineItems,
		}),
		expect.anything()
	)
	const count = jest.mocked(renderInvoicePdf).mock.calls.length
	await expect(
		controller.pdf(
			{
				receipt: { ...receipt, calculationComplete: false, calculationErrors: ["Review quantity"] },
			},
			{ user: { id: "actor" } } as never
		)
	).rejects.toThrow("Complete the invoice quantities")
	expect(renderInvoicePdf).toHaveBeenCalledTimes(count)
})
