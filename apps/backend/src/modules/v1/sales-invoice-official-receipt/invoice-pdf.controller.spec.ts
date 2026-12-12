import { EventEmitter } from "node:events"

import {
	DEFAULT_RECEIPT_TEMPLATE,
	type SellerVatRegistrationType,
} from "@repo/contracts/receipt-template"

import { INVOICE_PDF_TIMEOUT_MESSAGE, INVOICE_PDF_TIMEOUT_MS } from "./invoice-pdf-job"
import { InvoicePdfController } from "./invoice-pdf.controller"
import { qlegalReceiptPreview, renderInvoicePdf } from "./qlegal-invoice-pdf"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/modules/document-archive/archive-access.service", () => ({
	ArchiveAccessService: class {},
}))
jest.mock("./qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
	qlegalReceiptPreview: jest.fn(),
}))

const access = { recordRenderedInvoicePdf: jest.fn().mockResolvedValue(undefined) }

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

const registeredDraftIdentity = (sellerVatRegistrationType: SellerVatRegistrationType = "vat") => ({
	branchId: "1",
	branchName: "Head Office",
	branchAddress: DEFAULT_RECEIPT_TEMPLATE.sellerAddress,
	sellerRegisteredName: DEFAULT_RECEIPT_TEMPLATE.sellerRegisteredName,
	sellerTradeName: DEFAULT_RECEIPT_TEMPLATE.brandName,
	sellerTin: DEFAULT_RECEIPT_TEMPLATE.sellerTin,
	sellerVatRegistrationType,
	sellerAddress: DEFAULT_RECEIPT_TEMPLATE.sellerAddress,
	sellerBranchCode: "00000",
})

it("renders a raw draft with the authorized branch's registered seller identity", async () => {
	const identity = {
		branchId: "2",
		branchName: "Registered branch",
		branchAddress: "22 Branch Street",
		sellerRegisteredName: "Company Legal Name",
		sellerTradeName: "Company",
		sellerTin: "123-456-789-09876",
		sellerVatRegistrationType: "vat",
		sellerAddress: "22 Branch Street",
		sellerBranchCode: "09876",
	}
	const service = {
		getTemplate: jest.fn().mockResolvedValue({
			...DEFAULT_RECEIPT_TEMPLATE,
			sellerAddress: "1 Head Office Road",
			sellerVatRegistrationType: "vat",
		}),
		draftSellerIdentity: jest.fn().mockResolvedValue(identity),
		assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
	}
	jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
	await new InvoicePdfController(service as never, access as never).pdf(
		{
			receipt: {
				...draftReceipt,
				branchId: "2",
				branchName: "Forged branch",
				branchAddress: "Forged branch address",
				sellerRegisteredName: "Forged seller",
				sellerTradeName: "Forged trade name",
				sellerTin: "000-000-000-00000",
				sellerVatRegistrationType: "non_vat",
				sellerAddress: "Forged seller address",
				sellerBranchCode: "00000",
			},
		},
		{ user: { id: "client-admin" } } as never
	)
	expect(service.draftSellerIdentity).toHaveBeenCalledWith("client-company", "2", "client-admin")
	expect(renderInvoicePdf).toHaveBeenLastCalledWith(
		expect.objectContaining(identity),
		expect.anything(),
		expect.any(AbortSignal)
	)
})

it.each(["vat", "non_vat", "unconfigured"] as const)(
	"overrides draft seller registration with the company's saved %s status before rendering the PDF",
	async sellerVatRegistrationType => {
		const template = { ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType }
		const service = {
			getTemplate: jest.fn().mockResolvedValue(template),
			draftSellerIdentity: jest
				.fn()
				.mockResolvedValue(registeredDraftIdentity(sellerVatRegistrationType)),
			assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
		}
		const controller = new InvoicePdfController(service as never, access as never)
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
			sellerVatRegistrationType === "non_vat" ? "non_vat_invoice" : "vat_invoice",
			"client-admin"
		)
		expect(service.assertInvoiceScope).toHaveBeenCalledWith("client-company", "sales_invoice")
		expect(renderInvoicePdf).toHaveBeenLastCalledWith(
			expect.objectContaining({ sellerVatRegistrationType, isDraft: true }),
			expect.objectContaining({
				sellerVatRegistrationType,
				templateType: sellerVatRegistrationType === "non_vat" ? "non_vat_invoice" : "vat_invoice",
			}),
			expect.any(AbortSignal)
		)
	}
)

it("uses the mixed non-VAT layout when a non-VAT seller has SSPT and exempt lines", async () => {
	const service = {
		getTemplate: jest.fn().mockImplementation(async (_companyId: string, templateType: string) => ({
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType,
			sellerVatRegistrationType: "non_vat",
		})),
		draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity("non_vat")),
		assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
	}
	jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
	await new InvoicePdfController(service as never, access as never).pdf(
		{
			receipt: {
				...draftReceipt,
				vatableSales: 0,
				outputVat: 0,
				netAmount: 1500,
				grossAmount: 1500,
				nonVatSales: 1000,
				exemptSales: 500,
				lineItems: [
					{
						description: "SSPT goods",
						quantity: 1,
						unitPrice: 1000,
						amount: 1000,
						taxType: "non_vat",
					},
					{
						description: "Exempt goods",
						quantity: 1,
						unitPrice: 500,
						amount: 500,
						taxType: "vat_exempt",
					},
				],
			},
		},
		{ user: { id: "client-admin" } } as never
	)
	expect(service.getTemplate).toHaveBeenCalledWith(
		"client-company",
		"non_vat_mixed_invoice",
		"client-admin"
	)
	expect(renderInvoicePdf).toHaveBeenLastCalledWith(
		expect.anything(),
		expect.objectContaining({
			templateType: "non_vat_mixed_invoice",
			sellerVatRegistrationType: "non_vat",
		}),
		expect.any(AbortSignal)
	)
})

it("keeps a VAT seller on the VAT invoice layout", async () => {
	const service = {
		getTemplate: jest.fn().mockResolvedValue({
			...DEFAULT_RECEIPT_TEMPLATE,
			sellerVatRegistrationType: "vat",
		}),
		draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity()),
		assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
	}
	jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
	await new InvoicePdfController(service as never, access as never).pdf(
		{
			receipt: {
				...draftReceipt,
				lineItems: [
					{
						description: "SSPT goods",
						quantity: 1,
						unitPrice: 1000,
						amount: 1000,
						taxType: "non_vat",
					},
					{
						description: "Exempt goods",
						quantity: 1,
						unitPrice: 500,
						amount: 500,
						taxType: "vat_exempt",
					},
				],
			},
		},
		{ user: { id: "client-admin" } } as never
	)
	expect(service.getTemplate).toHaveBeenCalledWith("client-company", "vat_invoice", "client-admin")
	expect(service.getTemplate).not.toHaveBeenCalledWith(
		"client-company",
		"non_vat_mixed_invoice",
		"client-admin"
	)
	expect(renderInvoicePdf).toHaveBeenLastCalledWith(
		expect.anything(),
		expect.objectContaining({ templateType: "vat_invoice", sellerVatRegistrationType: "vat" }),
		expect.any(AbortSignal)
	)
})

it.each(["vatable", "non_vat", "vat_exempt", "zero_rated", "out_of_scope", "mixed"])(
	"keeps draft treatment %s through PDF validation and saved seller identity replacement",
	async taxTreatment => {
		const service = {
			getTemplate: jest
				.fn()
				.mockResolvedValue({ ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType: "vat" }),
			draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity()),
			assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
		}
		jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
		await new InvoicePdfController(service as never, access as never).pdf(
			{ receipt: { ...draftReceipt, taxTreatment } },
			{ user: { id: "actor-a" } } as never
		)
		expect(renderInvoicePdf).toHaveBeenLastCalledWith(
			expect.objectContaining({ taxTreatment, sellerVatRegistrationType: "vat" }),
			expect.anything(),
			expect.any(AbortSignal)
		)
	}
)

it.each(["not-a-tax-treatment", "constructor", 12, null])(
	"rejects invalid draft treatment %j before reading company settings or rendering",
	async taxTreatment => {
		const service = {
			getTemplate: jest.fn(),
			draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity()),
			assertInvoiceScope: jest.fn(),
		}
		const renderCount = jest.mocked(renderInvoicePdf).mock.calls.length
		await expect(
			new InvoicePdfController(service as never, access as never).pdf(
				{ receipt: { ...draftReceipt, taxTreatment } },
				{ user: { id: "actor-a" } } as never
			)
		).rejects.toThrow("Invalid invoice PDF request.")
		expect(service.getTemplate).not.toHaveBeenCalled()
		expect(renderInvoicePdf).toHaveBeenCalledTimes(renderCount)
	}
)

describe("draft invoice tax classifications and statutory proof", () => {
	const proof = {
		lineNo: 2,
		description: "Eligible personal purchase",
		discountRate: null,
		discountSource: "regular_promotion",
		statutoryDiscountRate: "0.20",
		discountBase: "1000.00",
		discountAmount: "500.00",
		vatExemptionRate: "0.12",
		vatExemptionAmount: "120.00",
		policyCode: "sc_pwd_20",
		beneficiaryType: "pwd",
		originalTaxType: "vatable",
		originalTaxRate: "0.12",
		originalVatInclusive: true,
		originalDiscountAmount: "500.00",
	}
	const receipt = {
		...draftReceipt,
		taxTreatment: "mixed",
		vatableSales: 1000,
		outputVat: 120,
		netAmount: 1820,
		lineItems: [
			{
				description: "VATable purchase",
				quantity: 1,
				unitPrice: 1120,
				amount: 1120,
				taxType: "vatable",
			},
			{
				description: proof.description,
				quantity: 1,
				unitPrice: 1120,
				amount: 500,
				taxType: "vat_exempt",
			},
			{
				description: "Zero-rated purchase",
				quantity: 1,
				unitPrice: 200,
				amount: 200,
				taxType: "zero_rated",
			},
			{ description: "Legacy classification", quantity: 1, unitPrice: 0, amount: 0, taxType: null },
		],
		statutoryDiscountBreakdown: [proof],
	}
	const authorizedService = () => ({
		getTemplate: jest.fn().mockResolvedValue({
			...DEFAULT_RECEIPT_TEMPLATE,
			sellerVatRegistrationType: "vat",
		}),
		draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity()),
		assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
	})

	it("keeps mixed line classifications and nullable promotional-rate proof in the forced draft PDF", async () => {
		const service = authorizedService()
		jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
		await new InvoicePdfController(service as never, access as never).pdf(
			{ receipt: { ...receipt, isDraft: false, paymentRecorded: true, sellerTin: "caller-value" } },
			{ user: { id: "actor" } } as never
		)
		expect(service.getTemplate).toHaveBeenCalledWith("client-company", "vat_invoice", "actor")
		expect(service.assertInvoiceScope).toHaveBeenCalledWith("client-company", "sales_invoice")
		expect(renderInvoicePdf).toHaveBeenLastCalledWith(
			expect.objectContaining({
				lineItems: receipt.lineItems,
				statutoryDiscountBreakdown: [proof],
				isDraft: true,
				paymentRecorded: false,
				sellerTin: DEFAULT_RECEIPT_TEMPLATE.sellerTin,
			}),
			expect.anything(),
			expect.any(AbortSignal)
		)
	})

	it.each(["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope", null, undefined])(
		"preserves the explicit or unknown draft line classification %j",
		async taxType => {
			jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
			await new InvoicePdfController(authorizedService() as never, access as never).pdf(
				{ receipt: { ...draftReceipt, lineItems: [{ ...receipt.lineItems[0], taxType }] } },
				{ user: { id: "actor" } } as never
			)
			expect(renderInvoicePdf).toHaveBeenLastCalledWith(
				expect.objectContaining({ lineItems: [expect.objectContaining({ taxType })] }),
				expect.anything(),
				expect.any(AbortSignal)
			)
		}
	)

	it.each([null, undefined])(
		"accepts absent statutory proof %j",
		async statutoryDiscountBreakdown => {
			jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
			await new InvoicePdfController(authorizedService() as never, access as never).pdf(
				{ receipt: { ...receipt, statutoryDiscountBreakdown } },
				{ user: { id: "actor" } } as never
			)
			expect(renderInvoicePdf).toHaveBeenLastCalledWith(
				expect.objectContaining({ statutoryDiscountBreakdown }),
				expect.anything(),
				expect.any(AbortSignal)
			)
		}
	)

	it.each([
		{ lineItems: [{ ...receipt.lineItems[0], taxType: "mixed" }] },
		{ lineItems: [{ ...receipt.lineItems[0], taxType: "not-recorded" }] },
		{ statutoryDiscountBreakdown: [{ ...proof, discountRate: 0.2 }] },
		{ statutoryDiscountBreakdown: [{ ...proof, policyCode: "caller-policy" }] },
		{ statutoryDiscountBreakdown: [{ ...proof, vatExemptionAmount: null }] },
		{ statutoryDiscountBreakdown: Array.from({ length: 101 }, () => proof) },
	])(
		"rejects malformed or oversized draft tax/proof data before authorization: %j",
		async invalid => {
			const service = authorizedService()
			const renderCount = jest.mocked(renderInvoicePdf).mock.calls.length
			await expect(
				new InvoicePdfController(service as never, access as never).pdf(
					{ receipt: { ...receipt, ...invalid } },
					{
						user: { id: "actor" },
					} as never
				)
			).rejects.toThrow("Invalid invoice PDF request.")
			expect(service.getTemplate).not.toHaveBeenCalled()
			expect(service.assertInvoiceScope).not.toHaveBeenCalled()
			expect(renderInvoicePdf).toHaveBeenCalledTimes(renderCount)
		}
	)

	it("requires authentication and company authorization before rendering new draft details", async () => {
		const service = authorizedService()
		const controller = new InvoicePdfController(service as never, access as never)
		const renderCount = jest.mocked(renderInvoicePdf).mock.calls.length
		await expect(controller.pdf({ receipt }, {} as never)).rejects.toThrow(
			"Authentication required."
		)
		expect(service.getTemplate).not.toHaveBeenCalled()
		service.getTemplate.mockRejectedValueOnce(new Error("Company access denied"))
		await expect(
			controller.pdf({ receipt }, { user: { id: "other-tenant" } } as never)
		).rejects.toThrow("Company access denied")
		expect(service.draftSellerIdentity).not.toHaveBeenCalled()
		expect(service.assertInvoiceScope).not.toHaveBeenCalled()
		expect(renderInvoicePdf).toHaveBeenCalledTimes(renderCount)
	})
})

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
		await new InvoicePdfController(service as never, access as never).pdf({ id: 3 }, {
			user: { id: "actor-a" },
		} as never)
		expect(service.get).toHaveBeenCalledWith(3, "actor-a")
		expect(service.preview).toHaveBeenCalledWith(3, "actor-a")
		expect(access.recordRenderedInvoicePdf).toHaveBeenLastCalledWith(
			"actor-a",
			invoice,
			Buffer.from("test-pdf")
		)
		expect(renderInvoicePdf).toHaveBeenLastCalledWith(
			expect.objectContaining({ isDraft: status === "draft" }),
			expect.anything(),
			expect.any(AbortSignal)
		)
	}
)

it("does not serve a rendered saved invoice PDF if its audit is unavailable", async () => {
	const service = {
		get: jest.fn().mockResolvedValue({ id: 3, companyId: "client-company", status: "posted" }),
		preview: jest.fn().mockResolvedValue({}),
		getTemplate: jest.fn().mockResolvedValue(DEFAULT_RECEIPT_TEMPLATE),
	}
	jest
		.mocked(qlegalReceiptPreview)
		.mockReturnValue({ companyId: "client-company", documentNo: "000003" } as never)
	jest.mocked(renderInvoicePdf).mockResolvedValue(Buffer.from("test-pdf"))
	access.recordRenderedInvoicePdf.mockRejectedValueOnce(new Error("audit unavailable"))
	await expect(
		new InvoicePdfController(service as never, access as never).pdf({ id: 3 }, {
			user: { id: "actor-a" },
		} as never)
	).rejects.toThrow("audit unavailable")
})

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
		draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity("non_vat")),
		assertInvoiceScope: jest.fn(),
	}
	jest.mocked(renderInvoicePdf).mockClear()
	await expect(
		new InvoicePdfController(service as never, access as never).pdf(
			{ receipt: { ...draftReceipt, ...invalidTax } },
			{ user: { id: "actor" } } as never
		)
	).rejects.toThrow("NON-VAT businesses cannot issue a VAT invoice.")
	expect(renderInvoicePdf).not.toHaveBeenCalled()
})

it("preserves the shared computed summary through PDF validation and refuses incomplete OCR drafts", async () => {
	const service = {
		getTemplate: jest.fn().mockResolvedValue(DEFAULT_RECEIPT_TEMPLATE),
		draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity()),
		assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
	}
	const controller = new InvoicePdfController(service as never, access as never)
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
		expect.anything(),
		expect.any(AbortSignal)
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

describe("invoice PDF request lifetime", () => {
	afterEach(() => jest.useRealTimers())

	it("returns a retryable timeout and aborts a stalled renderer within the overall budget", async () => {
		jest.useFakeTimers()
		const service = {
			getTemplate: jest.fn().mockResolvedValue(DEFAULT_RECEIPT_TEMPLATE),
			draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity()),
			assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
		}
		let signal: AbortSignal | undefined
		jest.mocked(renderInvoicePdf).mockImplementation((_receipt, _template, jobSignal) => {
			signal = jobSignal
			return new Promise((_resolve, reject) =>
				jobSignal!.addEventListener("abort", () => reject(jobSignal!.reason), { once: true })
			)
		})
		const pending = new InvoicePdfController(service as never, access as never).pdf(
			{ receipt: draftReceipt },
			{
				user: { id: "actor" },
			} as never
		)
		const rejected = expect(pending).rejects.toMatchObject({
			status: 504,
			message: INVOICE_PDF_TIMEOUT_MESSAGE,
		})
		await jest.advanceTimersByTimeAsync(INVOICE_PDF_TIMEOUT_MS)
		await rejected
		expect(signal?.aborted).toBe(true)
	})

	it("bounds company-template reads and discards late authorization results", async () => {
		jest.useFakeTimers()
		let finish!: (template: typeof DEFAULT_RECEIPT_TEMPLATE) => void
		const service = {
			getTemplate: jest.fn(
				() =>
					new Promise(resolve => {
						finish = resolve
					})
			),
			draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity()),
			assertInvoiceScope: jest.fn(),
		}
		jest.mocked(renderInvoicePdf).mockClear()
		const pending = new InvoicePdfController(service as never, access as never).pdf(
			{ receipt: draftReceipt },
			{
				user: { id: "actor" },
			} as never
		)
		const rejected = expect(pending).rejects.toMatchObject({ status: 504 })
		await jest.advanceTimersByTimeAsync(INVOICE_PDF_TIMEOUT_MS)
		await rejected
		finish(DEFAULT_RECEIPT_TEMPLATE)
		await Promise.resolve()
		await Promise.resolve()
		expect(service.assertInvoiceScope).not.toHaveBeenCalled()
		expect(renderInvoicePdf).not.toHaveBeenCalled()
	})

	it("keeps a normally completed request body alive and removes disconnect listeners on success", async () => {
		const request = new EventEmitter()
		const response = Object.assign(new EventEmitter(), { writableEnded: false })
		const service = {
			getTemplate: jest.fn().mockResolvedValue(DEFAULT_RECEIPT_TEMPLATE),
			draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity()),
			assertInvoiceScope: jest.fn(),
		}
		let signal: AbortSignal | undefined
		let finish!: (buffer: Buffer) => void
		jest.mocked(renderInvoicePdf).mockImplementation((_receipt, _template, jobSignal) => {
			signal = jobSignal
			return new Promise(resolve => {
				finish = resolve
			})
		})
		const pending = new InvoicePdfController(service as never, access as never).pdf(
			{ receipt: draftReceipt },
			{ user: { id: "actor" } } as never,
			request as never,
			response as never
		)
		for (let index = 0; index < 10; index++) await Promise.resolve()
		request.emit("close")
		expect(signal?.aborted).toBe(false)
		finish(Buffer.from("%PDF-test"))
		await pending
		expect(request.listenerCount("aborted")).toBe(0)
		expect(response.listenerCount("close")).toBe(0)
	})

	it("aborts a running renderer when the client disconnects before the response completes", async () => {
		const request = new EventEmitter()
		const response = Object.assign(new EventEmitter(), { writableEnded: false })
		const service = {
			getTemplate: jest.fn().mockResolvedValue(DEFAULT_RECEIPT_TEMPLATE),
			draftSellerIdentity: jest.fn().mockResolvedValue(registeredDraftIdentity()),
			assertInvoiceScope: jest.fn(),
		}
		let signal: AbortSignal | undefined
		jest.mocked(renderInvoicePdf).mockImplementation((_receipt, _template, jobSignal) => {
			signal = jobSignal
			return new Promise((_resolve, reject) =>
				jobSignal!.addEventListener("abort", () => reject(jobSignal!.reason), { once: true })
			)
		})
		const pending = new InvoicePdfController(service as never, access as never).pdf(
			{ receipt: draftReceipt },
			{ user: { id: "actor" } } as never,
			request as never,
			response as never
		)
		for (let index = 0; index < 10; index++) await Promise.resolve()
		response.emit("close")
		await expect(pending).rejects.toMatchObject({ status: 408 })
		expect(signal?.aborted).toBe(true)
		expect(request.listenerCount("aborted")).toBe(0)
		expect(response.listenerCount("close")).toBe(0)
	})
})
