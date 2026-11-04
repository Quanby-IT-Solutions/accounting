import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
	RequestMethod,
} from "@nestjs/common"
import { HEADERS_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"
import { renderQlegalInvoicePdf } from "@/modules/v1/sales-invoice-official-receipt/qlegal-invoice-pdf"

import { SalesBookInvoiceController } from "./sales-book-invoice.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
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
	const books = { resolveSalesBookInvoice: jest.fn().mockResolvedValue(source) }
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
	expect(Reflect.getMetadata(PATH_METADATA, SalesBookInvoiceController)).toBe(
		"looseleaf-books/source-documents"
	)
	for (const method of ["list", "content", "currentPreview"] as const) {
		const handler = SalesBookInvoiceController.prototype[method]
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
