import { BadRequestException, ForbiddenException } from "@nestjs/common"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { DocumentArchiveController } from "./document-archive.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("./document-archive.service", () => ({ DocumentArchiveService: class {} }))
const session = { user: { id: "actor-a" } } as never
const id = "c4c1bd33-5fd6-456b-bfe1-4f2d532fb8b0"
function fixture() {
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: "actor-a", companyId: "company-a" } as never)
	const service = {
		list: jest.fn().mockResolvedValue([]),
		getContent: jest
			.fn()
			.mockResolvedValue({ bytes: Buffer.from("%PDF-test"), filename: 'payment-"receipt.pdf' }),
		processDocument: jest.fn().mockResolvedValue(false),
	}
	return { service, controller: new DocumentArchiveController(service as never) }
}
afterEach(() => jest.clearAllMocks())
it("lists only the authenticated company's selected invoice or payment", async () => {
	const { service, controller } = fixture()
	await controller.list(session, "15", "8")
	expect(requireCompanyActor).toHaveBeenCalledWith("actor-a")
	expect(service.list).toHaveBeenCalledWith("company-a", { invoiceId: 15, paymentId: 8 })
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
	const { service, controller } = fixture()
	await expect(controller.list(session)).rejects.toBeInstanceOf(BadRequestException)
	expect(service.list).not.toHaveBeenCalled()
})
it("passes the actor company to content and never accepts a client company identifier", async () => {
	const { service, controller } = fixture()
	const response = await controller.content(session, id)
	expect(service.getContent).toHaveBeenCalledWith("company-a", id)
	expect(response.getHeaders()).toEqual(
		expect.objectContaining({
			type: "application/pdf",
			disposition: 'inline; filename="payment-_receipt.pdf"',
		})
	)
})
it("does not process or fetch files when the current actor is unavailable", async () => {
	const { service, controller } = fixture()
	jest.mocked(requireCompanyActor).mockRejectedValue(new ForbiddenException())
	await expect(controller.content(session, id)).rejects.toBeInstanceOf(ForbiddenException)
	await expect(controller.retry(session, id)).rejects.toBeInstanceOf(ForbiddenException)
	expect(service.getContent).not.toHaveBeenCalled()
	expect(service.processDocument).not.toHaveBeenCalled()
})
it("retries only the company-scoped document job and reports pending without another financial save", async () => {
	const { service, controller } = fixture()
	await expect(controller.retry(session, id)).resolves.toEqual({ status: "pending" })
	expect(service.processDocument).toHaveBeenCalledWith("company-a", id)
})
