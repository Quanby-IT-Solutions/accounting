import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
	RequestMethod,
} from "@nestjs/common"
import { HEADERS_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants"

import { createDBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"
import { renderQlegalInvoicePdf } from "@/modules/v1/sales-invoice-official-receipt/qlegal-invoice-pdf"

import { SalesBookInvoiceController } from "./sales-book-invoice.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("./looseleaf-books.service", () => ({ LooseleafBooksService: class {} }))
jest.mock(
	"@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service",
	() => ({ SalesInvoiceOfficialReceiptService: class {} })
)
jest.mock("@/modules/v1/sales-invoice-official-receipt/qlegal-invoice-pdf", () => ({
	renderQlegalInvoicePdf: jest.fn(),
}))

const session = { user: { id: "actor-a" } } as never
const documentId = "c4c1bd33-5fd6-456b-bfe1-4f2d532fb8b0"
const source = { companyId: "company-a", invoiceId: 45 }
const document = {
	id: documentId,
	kind: "invoice",
	invoiceId: source.invoiceId,
	status: "ready",
}

function fixture() {
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: "actor-a", companyId: "company-a" } as never)
	jest.mocked(renderQlegalInvoicePdf).mockResolvedValue(Buffer.from("%PDF-current"))
	const books = {
		resolveSalesBookInvoice: jest.fn().mockResolvedValue(source),
		resolveCashReceiptsInvoice: jest.fn().mockResolvedValue(source),
	}
	const documents = {
		list: jest.fn().mockResolvedValue([document]),
		getContent: jest.fn().mockResolvedValue({
			bytes: Buffer.from("%PDF-stored"),
			filename: 'invoice-"unsafe.pdf',
		}),
		processDocument: jest.fn(),
		captureInvoice: jest.fn(),
	}
	const invoice = {
		id: 45,
		companyId: "company-a",
		status: "posted",
		primaryDocumentNo: 'SI/45"',
	}
	const preview = { receiptNo: "SI-45" }
	const template = { showDraftBadge: true }
	const invoices = {
		get: jest.fn().mockResolvedValue(invoice),
		preview: jest.fn().mockResolvedValue(preview),
		getTemplate: jest.fn().mockResolvedValue(template),
		recordPrint: jest.fn(),
	}
	return {
		books,
		documents,
		invoices,
		invoice,
		preview,
		template,
		controller: new SalesBookInvoiceController(
			books as never,
			documents as never,
			invoices as never
		),
	}
}

afterEach(() => jest.clearAllMocks())

it("requires Sales Book page access explicitly on every read-only endpoint", () => {
	expect(Reflect.getMetadata(PATH_METADATA, SalesBookInvoiceController)).toBe("looseleaf-books")
	for (const [method, path] of [
		["list", "source-documents/:id/invoice-documents"],
		["content", "source-documents/:id/invoice-documents/:documentId/content"],
		["currentPreview", "source-documents/:id/invoice-pdf"],
	] as const) {
		const handler = SalesBookInvoiceController.prototype[method]
		expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path)
		expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET)
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
			routes: ["/accounting/sales-book-journal"],
		})
		expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toContainEqual({
			name: "Cache-Control",
			value: "private, no-store",
		})
	}
	expect(SalesBookInvoiceController.prototype).not.toHaveProperty("retry")
})

it("resolves the selected journal source on the server and lists only its invoice documents", async () => {
	const { controller, books, documents } = fixture()
	documents.list.mockResolvedValue([
		document,
		{ ...document, kind: "payment-receipt" },
		{ ...document, invoiceId: 99 },
	])
	await expect(controller.list(session, 7)).resolves.toEqual({ documents: [document] })
	expect(requireCompanyActor).toHaveBeenCalledWith("actor-a")
	expect(books.resolveSalesBookInvoice).toHaveBeenCalledWith(7, "actor-a")
	expect(documents.list).toHaveBeenCalledWith("company-a", { invoiceId: 45, kind: "invoice" })
})

it("rejects a journal record from another company before reading any archive", async () => {
	const { controller, books, documents, invoices } = fixture()
	books.resolveSalesBookInvoice.mockResolvedValue({ ...source, companyId: "company-b" })
	await expect(controller.list(session, 7)).rejects.toThrow(ForbiddenException)
	await expect(controller.content(session, 7, documentId)).rejects.toThrow(ForbiddenException)
	await expect(controller.currentPreview(session, 7)).rejects.toThrow(ForbiddenException)
	expect(documents.list).not.toHaveBeenCalled()
	expect(documents.getContent).not.toHaveBeenCalled()
	expect(invoices.get).not.toHaveBeenCalled()
})

it("does not read archives when the selected journal record is missing or ineligible", async () => {
	const { controller, books, documents } = fixture()
	books.resolveSalesBookInvoice.mockRejectedValue(new NotFoundException())
	await expect(controller.list(session, 7)).rejects.toThrow(NotFoundException)
	await expect(controller.content(session, 7, documentId)).rejects.toThrow(NotFoundException)
	expect(documents.list).not.toHaveBeenCalled()
	expect(documents.getContent).not.toHaveBeenCalled()
})

it("requires a current company actor before source lookup", async () => {
	const { controller, books, documents } = fixture()
	jest.mocked(requireCompanyActor).mockRejectedValue(new ForbiddenException())
	await expect(controller.content(session, 7, documentId)).rejects.toThrow(ForbiddenException)
	expect(books.resolveSalesBookInvoice).not.toHaveBeenCalled()
	expect(documents.getContent).not.toHaveBeenCalled()
})

it("revalidates the saved document against the linked invoice before streaming sanitized PDF content", async () => {
	const { controller, documents, invoices } = fixture()
	const response = await controller.content(session, 7, documentId)
	expect(documents.list).toHaveBeenCalledWith("company-a", { invoiceId: 45, kind: "invoice" })
	expect(documents.getContent).toHaveBeenCalledWith("company-a", documentId)
	expect(response.getHeaders()).toMatchObject({
		type: "application/pdf",
		disposition: 'inline; filename="invoice-_unsafe.pdf"',
	})
	expect(invoices.get).not.toHaveBeenCalled()
	expect(documents.captureInvoice).not.toHaveBeenCalled()
	expect(documents.processDocument).not.toHaveBeenCalled()
})

it.each([
	{ metadata: [] },
	{ metadata: [{ ...document, invoiceId: 99 }] },
	{ metadata: [{ ...document, kind: "payment-receipt" }] },
	{ metadata: [{ ...document, kind: "refund-receipt" }] },
	{ metadata: [{ ...document, id: "f4c1bd33-5fd6-456b-bfe1-4f2d532fb8b0" }] },
])(
	"rejects unrelated, foreign, receipt, and missing archive injection: %j",
	async ({ metadata }) => {
		const { controller, documents } = fixture()
		documents.list.mockResolvedValue(metadata)
		await expect(controller.content(session, 7, documentId)).rejects.toThrow(NotFoundException)
		expect(documents.getContent).not.toHaveBeenCalled()
	}
)

it("rejects malformed archive identities before accessing metadata or content", async () => {
	const { controller, documents } = fixture()
	await expect(controller.content(session, 7, "not-a-document-id")).rejects.toThrow(
		NotFoundException
	)
	expect(documents.list).not.toHaveBeenCalled()
	expect(documents.getContent).not.toHaveBeenCalled()
})

it.each(["pending", "ready"])(
	"refuses a current preview when an authoritative saved invoice is %s",
	async status => {
		const { controller, documents, invoices } = fixture()
		documents.list.mockResolvedValue([{ ...document, status }])
		await expect(controller.currentPreview(session, 7)).rejects.toThrow(ConflictException)
		expect(invoices.get).not.toHaveBeenCalled()
		expect(renderQlegalInvoicePdf).not.toHaveBeenCalled()
	}
)

it("builds a read-only current preview only for legacy invoices with no saved invoice document", async () => {
	const { controller, documents, invoices, invoice, preview } = fixture()
	documents.list.mockResolvedValue([])
	const response = await controller.currentPreview(session, 7)
	expect(invoices.get).toHaveBeenCalledWith(45, "actor-a")
	expect(invoices.preview).toHaveBeenCalledWith(45, "actor-a")
	expect(invoices.getTemplate).toHaveBeenCalledWith("company-a", "vat_invoice", "actor-a")
	expect(renderQlegalInvoicePdf).toHaveBeenCalledWith(invoice, preview, { showDraftBadge: false })
	expect(response.getHeaders().disposition).toBe('inline; filename="current-invoice-SI_45_.pdf"')
	expect(documents.captureInvoice).not.toHaveBeenCalled()
	expect(documents.processDocument).not.toHaveBeenCalled()
	expect(invoices.recordPrint).not.toHaveBeenCalled()
})

it.each([
	{ companyId: "company-b", status: "posted" },
	{ companyId: "company-a", status: "draft" },
])("revalidates invoice scope before rendering a legacy current preview: %j", async overrides => {
	const { controller, documents, invoices, invoice } = fixture()
	documents.list.mockResolvedValue([])
	invoices.get.mockResolvedValue({ ...invoice, ...overrides })
	await expect(controller.currentPreview(session, 7)).rejects.toThrow(NotFoundException)
	expect(invoices.preview).not.toHaveBeenCalled()
	expect(renderQlegalInvoicePdf).not.toHaveBeenCalled()
})

describe("Cash Receipts source invoice access", () => {
	it("registers distinct cash routes with Cash Receipts-only page grants", () => {
		for (const [method, path] of [
			["cashReceiptsList", "cash-receipts/source-documents/:id/invoice-documents"],
			[
				"cashReceiptsContent",
				"cash-receipts/source-documents/:id/invoice-documents/:documentId/content",
			],
			["cashReceiptsCurrentPreview", "cash-receipts/source-documents/:id/invoice-pdf"],
		] as const) {
			const handler = SalesBookInvoiceController.prototype[method]
			expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path)
			expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET)
			expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
				routes: ["/accounting/cash-receipts-journal"],
			})
			expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toContainEqual({
				name: "Cache-Control",
				value: "private, no-store",
			})
		}
	})

	it.each(["/accounting/cash-receipts-journal", "/accounting/sales-book-journal"])(
		"page access helper grants %s readers only their own journal endpoints",
		async grant => {
			jest.mocked(createDBClient).mockReturnValue({
				select: () => ({
					from: () => ({ where: jest.fn().mockResolvedValue([{ routePath: grant }]) }),
				}),
			} as never)
			for (const [method, page] of [
				["list", "/accounting/sales-book-journal"],
				["content", "/accounting/sales-book-journal"],
				["currentPreview", "/accounting/sales-book-journal"],
				["cashReceiptsList", "/accounting/cash-receipts-journal"],
				["cashReceiptsContent", "/accounting/cash-receipts-journal"],
				["cashReceiptsCurrentPreview", "/accounting/cash-receipts-journal"],
			] as const) {
				const requirement = Reflect.getMetadata(
					REQUIRED_PAGE_ACCESS,
					SalesBookInvoiceController.prototype[method]
				)
				const access = assertActionPageAccess(
					{ id: "actor-a", companyId: "company-a", role: "viewer", isAdmin: false } as never,
					requirement,
					{}
				)
				if (page === grant) await expect(access).resolves.toBeUndefined()
				else await expect(access).rejects.toThrow(ForbiddenException)
			}
		}
	)

	it("uses the cash-specific record resolver and resolved invoice ID for all document reads", async () => {
		const { controller, books, documents } = fixture()
		await expect(controller.cashReceiptsList(session, 8)).resolves.toEqual({
			documents: [document],
		})
		await controller.cashReceiptsContent(session, 8, documentId)
		expect(books.resolveCashReceiptsInvoice).toHaveBeenCalledWith(8, "actor-a")
		expect(books.resolveSalesBookInvoice).not.toHaveBeenCalled()
		expect(documents.list).toHaveBeenCalledWith("company-a", { invoiceId: 45, kind: "invoice" })
		expect(documents.getContent).toHaveBeenCalledWith("company-a", documentId)
		expect(documents.captureInvoice).not.toHaveBeenCalled()
		expect(documents.processDocument).not.toHaveBeenCalled()
	})

	it("rejects a Sales Book or missing source record without reading its invoice archives", async () => {
		const { controller, books, documents } = fixture()
		books.resolveCashReceiptsInvoice.mockRejectedValue(new NotFoundException())
		await expect(controller.cashReceiptsList(session, 7)).rejects.toThrow(NotFoundException)
		await expect(controller.cashReceiptsContent(session, 7, documentId)).rejects.toThrow(
			NotFoundException
		)
		await expect(controller.cashReceiptsCurrentPreview(session, 7)).rejects.toThrow(
			NotFoundException
		)
		expect(books.resolveSalesBookInvoice).not.toHaveBeenCalled()
		expect(documents.list).not.toHaveBeenCalled()
		expect(documents.getContent).not.toHaveBeenCalled()
	})

	it("rejects foreign cash receipt sources and unavailable actors before archive access", async () => {
		const { controller, books, documents } = fixture()
		books.resolveCashReceiptsInvoice.mockResolvedValue({ ...source, companyId: "company-b" })
		await expect(controller.cashReceiptsList(session, 8)).rejects.toThrow(ForbiddenException)
		await expect(controller.cashReceiptsContent(session, 8, documentId)).rejects.toThrow(
			ForbiddenException
		)
		await expect(controller.cashReceiptsCurrentPreview(session, 8)).rejects.toThrow(
			ForbiddenException
		)
		jest.mocked(requireCompanyActor).mockRejectedValue(new ForbiddenException())
		await expect(controller.cashReceiptsList(session, 8)).rejects.toThrow(ForbiddenException)
		expect(documents.list).not.toHaveBeenCalled()
		expect(documents.getContent).not.toHaveBeenCalled()
	})

	it.each([
		{ metadata: [] },
		{ metadata: [{ ...document, invoiceId: 99 }] },
		{ metadata: [{ ...document, kind: "payment-receipt" }] },
		{ metadata: [{ ...document, kind: "refund-receipt" }] },
	])("rejects a saved document unrelated to the cash receipt invoice: %j", async ({ metadata }) => {
		const { controller, documents } = fixture()
		documents.list.mockResolvedValue(metadata)
		await expect(controller.cashReceiptsContent(session, 8, documentId)).rejects.toThrow(
			NotFoundException
		)
		expect(documents.getContent).not.toHaveBeenCalled()
	})

	it.each(["ready", "pending"])(
		"keeps %s invoice archives authoritative in Cash Receipts",
		async status => {
			const { controller, documents, invoices } = fixture()
			documents.list.mockResolvedValue([{ ...document, status }])
			await expect(controller.cashReceiptsCurrentPreview(session, 8)).rejects.toThrow(
				ConflictException
			)
			expect(invoices.get).not.toHaveBeenCalled()
			expect(renderQlegalInvoicePdf).not.toHaveBeenCalled()
		}
	)

	it("renders only the resolved cash source invoice as a read-only legacy preview", async () => {
		const { controller, books, documents, invoices } = fixture()
		documents.list.mockResolvedValue([])
		await controller.cashReceiptsCurrentPreview(session, 8)
		expect(books.resolveCashReceiptsInvoice).toHaveBeenCalledWith(8, "actor-a")
		expect(invoices.get).toHaveBeenCalledWith(45, "actor-a")
		expect(invoices.preview).toHaveBeenCalledWith(45, "actor-a")
		expect(invoices.getTemplate).toHaveBeenCalledWith("company-a", "vat_invoice", "actor-a")
		expect(documents.captureInvoice).not.toHaveBeenCalled()
		expect(invoices.recordPrint).not.toHaveBeenCalled()
	})

	it.each([
		{ companyId: "company-b", status: "paid" },
		{ companyId: "company-a", status: "draft" },
	])("revalidates draft and company scope for legacy Cash Receipts previews: %j", async changes => {
		const { controller, documents, invoices, invoice } = fixture()
		documents.list.mockResolvedValue([])
		invoices.get.mockResolvedValue({ ...invoice, ...changes })
		await expect(controller.cashReceiptsCurrentPreview(session, 8)).rejects.toThrow(
			NotFoundException
		)
		expect(renderQlegalInvoicePdf).not.toHaveBeenCalled()
	})
})
