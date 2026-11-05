import {
	ForbiddenException,
	NotFoundException,
	RequestMethod,
	ServiceUnavailableException,
} from "@nestjs/common"
import { HEADERS_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import { CashDisbursementProofController } from "./cash-disbursement-proof.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@/modules/s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("./looseleaf-books.service", () => ({ LooseleafBooksService: class {} }))

const session = { user: { id: "actor-a" } } as never
const bytes = Buffer.from("%PDF-1.4 saved payment proof")
const attachment = {
	attachmentKey: "companies/company-a/payment-proofs/11111111-1111-4111-8111-111111111111.pdf",
	fileName: 'Transfer "proof.pdf',
	contentType: "application/pdf",
	size: bytes.length,
}
function fixture() {
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: "actor-a", companyId: "company-a" } as never)
	const books = {
		getCashDisbursementPaymentProof: jest
			.fn()
			.mockResolvedValue({ companyId: "company-a", attachment }),
	}
	const storage = { getFile: jest.fn().mockResolvedValue(bytes) }
	return {
		books,
		storage,
		controller: new CashDisbursementProofController(books as never, storage as never),
	}
}
afterEach(() => jest.clearAllMocks())

it("requires Cash Disbursements access on GET-only uncached proof routes", () => {
	expect(Reflect.getMetadata(PATH_METADATA, CashDisbursementProofController)).toBe(
		"looseleaf-books/cash-disbursements/source-documents"
	)
	for (const name of ["metadata", "content"] as const) {
		const handler = CashDisbursementProofController.prototype[name]
		expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET)
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
			routes: ["/accounting/cash-disbursements-journal"],
		})
		expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toContainEqual({
			name: "Cache-Control",
			value: "private, no-store",
		})
	}
})
it("resolves the selected record on the server and exposes safe metadata only", async () => {
	const { controller, books, storage } = fixture()
	await expect(controller.metadata(session, 31)).resolves.toEqual({
		attachment: {
			fileName: "Transfer__proof.pdf",
			contentType: "application/pdf",
			size: bytes.length,
		},
	})
	expect(books.getCashDisbursementPaymentProof).toHaveBeenCalledWith(31, "actor-a")
	expect(storage.getFile).toHaveBeenCalledWith(attachment.attachmentKey, 5 * 1024 * 1024)
})
it("downloads the exact retained proof bytes", async () => {
	const { controller } = fixture()
	const file = await controller.content(session, 31)
	expect(file.getHeaders()).toMatchObject({
		type: "application/pdf",
		disposition: 'attachment; filename="Transfer__proof.pdf"',
		length: bytes.length,
	})
	const chunks = []
	for await (const chunk of file.getStream()) chunks.push(chunk)
	expect(Buffer.concat(chunks)).toEqual(bytes)
})
it("returns a clear empty state for older payments without proof", async () => {
	const { controller, books, storage } = fixture()
	books.getCashDisbursementPaymentProof.mockResolvedValue({
		companyId: "company-a",
		attachment: null,
	} as never)
	await expect(controller.metadata(session, 31)).resolves.toEqual({ attachment: null })
	await expect(controller.content(session, 31)).rejects.toThrow(NotFoundException)
	expect(storage.getFile).not.toHaveBeenCalled()
})
it.each([
	{ companyId: "company-b", attachment },
	{
		companyId: "company-a",
		attachment: {
			...attachment,
			attachmentKey: attachment.attachmentKey.replace("company-a", "company-b"),
		},
	},
	{
		companyId: "company-a",
		attachment: {
			...attachment,
			attachmentKey: attachment.attachmentKey.replace("payment-proofs", "supplier-invoices"),
		},
	},
])("rejects foreign sources and wrong-purpose keys before storage: %j", async source => {
	const { controller, books, storage } = fixture()
	books.getCashDisbursementPaymentProof.mockResolvedValue(source)
	await expect(controller.content(session, 31)).rejects.toThrow(ForbiddenException)
	expect(storage.getFile).not.toHaveBeenCalled()
})
it("requires a current actor and eligible journal record before reading proof", async () => {
	const { controller, books, storage } = fixture()
	books.getCashDisbursementPaymentProof.mockRejectedValue(new NotFoundException())
	await expect(controller.metadata(session, 31)).rejects.toThrow(NotFoundException)
	jest.mocked(requireCompanyActor).mockRejectedValue(new ForbiddenException())
	await expect(controller.content(session, 31)).rejects.toThrow(ForbiddenException)
	expect(storage.getFile).not.toHaveBeenCalled()
})
it.each([{ contentType: "image/png" }, { size: bytes.length + 1 }])(
	"rejects inconsistent retained metadata: %j",
	async changes => {
		const { controller, books } = fixture()
		books.getCashDisbursementPaymentProof.mockResolvedValue({
			companyId: "company-a",
			attachment: { ...attachment, ...changes },
		})
		await expect(controller.content(session, 31)).rejects.toThrow(ServiceUnavailableException)
	}
)
it("reports missing storage separately from temporarily unavailable storage", async () => {
	const { controller, storage } = fixture()
	storage.getFile
		.mockRejectedValueOnce({ name: "NoSuchKey" })
		.mockRejectedValueOnce(new Error("unavailable"))
	await expect(controller.content(session, 31)).rejects.toThrow(NotFoundException)
	await expect(controller.content(session, 31)).rejects.toThrow(ServiceUnavailableException)
})
