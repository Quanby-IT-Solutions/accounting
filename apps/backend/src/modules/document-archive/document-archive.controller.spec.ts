import { BadRequestException, ForbiddenException } from "@nestjs/common"

import { DocumentArchiveController } from "./document-archive.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./archive-access.service", () => ({ ArchiveAccessService: class {} }))
jest.mock("./document-archive.service", () => ({ DocumentArchiveService: class {} }))
const session = { user: { id: "actor-a" } } as never
const id = "c4c1bd33-5fd6-456b-bfe1-4f2d532fb8b0"
function fixture() {
	const scope = { actor: { id: "actor-a" }, companyId: "company-a", invoiceId: 15, documentId: id }
	const access = {
		authorizeList: jest.fn().mockResolvedValue(scope),
		authorizeDocument: jest.fn().mockResolvedValue(scope),
		recordDocumentDelivery: jest.fn().mockResolvedValue(undefined),
		recordArchiveLookup: jest.fn().mockResolvedValue(undefined),
	}
	const service = {
		list: jest.fn().mockResolvedValue([]),
		getContent: jest
			.fn()
			.mockResolvedValue({ bytes: Buffer.from("%PDF-test"), filename: 'payment-"receipt.pdf' }),
		processDocument: jest.fn().mockResolvedValue(false),
		refreshInvoiceQr: jest.fn().mockResolvedValue({ id, status: "ready" }),
	}
	return {
		service,
		access,
		scope,
		controller: new DocumentArchiveController(service as never, access as never),
	}
}
afterEach(() => jest.clearAllMocks())
it("lists only the authenticated company's selected invoice or payment", async () => {
	const { service, access, controller, scope } = fixture()
	await controller.list(session, "15", "8")
	expect(access.authorizeList).toHaveBeenCalledWith("actor-a", { invoiceId: 15, paymentId: 8 })
	expect(service.list).toHaveBeenCalledWith("company-a", { invoiceId: 15, paymentId: 8 })
	expect(access.recordArchiveLookup).toHaveBeenCalledWith(scope, 0)
})

it("does not return authorized archive metadata when the access audit fails", async () => {
	const { access, controller } = fixture()
	access.recordArchiveLookup.mockRejectedValueOnce(new Error("audit unavailable"))
	await expect(controller.list(session, "15")).rejects.toThrow("audit unavailable")
})

it("saves a QR copy only after authorizing document write access in the active company", async () => {
	const { service, access, controller } = fixture()
	await expect(controller.saveQrCopy(session, id)).resolves.toEqual({ id, status: "ready" })
	expect(access.authorizeDocument).toHaveBeenCalledWith("actor-a", id, { write: true })
	expect(service.refreshInvoiceQr).toHaveBeenCalledWith("company-a", 15, "actor-a")
	access.authorizeDocument.mockRejectedValue(new ForbiddenException())
	await expect(controller.saveQrCopy(session, id)).rejects.toBeInstanceOf(ForbiddenException)
	expect(service.refreshInvoiceQr).toHaveBeenCalledTimes(1)
})
it.each(["0", "-1", "1.5", "1;DROP", "9007199254740992", ""])(
	"rejects invalid source %s before reading archives",
	async value => {
		const { service, controller } = fixture()
		await expect(controller.list(session, value)).rejects.toBeInstanceOf(BadRequestException)
		expect(service.list).not.toHaveBeenCalled()
	}
)
it("requires a selected source rather than exposing a broad document listing", async () => {
	const { service, access, controller } = fixture()
	await expect(controller.list(session)).rejects.toBeInstanceOf(BadRequestException)
	expect(service.list).not.toHaveBeenCalled()
	expect(access.recordArchiveLookup).not.toHaveBeenCalled()
})
it("passes the actor company to content and never accepts a client company identifier", async () => {
	const { service, access, controller, scope } = fixture()
	const response = await controller.content(session, id)
	expect(access.authorizeDocument).toHaveBeenCalledWith("actor-a", id)
	expect(service.getContent).toHaveBeenCalledWith("company-a", id, "actor-a")
	expect(access.recordDocumentDelivery).toHaveBeenCalledWith(scope, "pdf", Buffer.from("%PDF-test"))
	expect(response.getHeaders()).toEqual(
		expect.objectContaining({
			type: "application/pdf",
			disposition: 'inline; filename="payment-_receipt.pdf"',
		})
	)
})
it("does not return an authenticated archived PDF unless its delivery can be audited", async () => {
	const { access, controller } = fixture()
	access.recordDocumentDelivery.mockRejectedValueOnce(new Error("audit unavailable"))
	await expect(controller.content(session, id)).rejects.toThrow("audit unavailable")
})
it("does not process or fetch files when the current actor is unavailable", async () => {
	const { service, access, controller } = fixture()
	access.authorizeDocument.mockRejectedValue(new ForbiddenException())
	access.authorizeList.mockRejectedValue(new ForbiddenException())
	await expect(controller.list(session, "15")).rejects.toBeInstanceOf(ForbiddenException)
	await expect(controller.content(session, id)).rejects.toBeInstanceOf(ForbiddenException)
	await expect(controller.retry(session, id)).rejects.toBeInstanceOf(ForbiddenException)
	expect(service.getContent).not.toHaveBeenCalled()
	expect(service.processDocument).not.toHaveBeenCalled()
	expect(service.list).not.toHaveBeenCalled()
})
it("retries only the company-scoped document job and reports pending without another financial save", async () => {
	const { service, access, controller } = fixture()
	await expect(controller.retry(session, id)).resolves.toEqual({ status: "pending" })
	expect(service.processDocument).toHaveBeenCalledWith("company-a", id)
	expect(access.authorizeDocument).toHaveBeenCalledWith("actor-a", id, { write: true })
})
