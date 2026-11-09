import {
	ForbiddenException,
	NotFoundException,
	RequestMethod,
	ServiceUnavailableException,
} from "@nestjs/common"
import { HEADERS_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants"
import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import { resolve } from "node:path"

import { createDBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import { PurchasesBookInvoiceController } from "./purchases-book-invoice.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@/modules/s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("@/modules/upload/storage-access.service", () => ({ StorageAccessService: class {} }))
jest.mock("./looseleaf-books.service", () => ({ LooseleafBooksService: class {} }))

const session = { user: { id: "actor-a" } } as never
const key = "companies/company-a/supplier-invoices/11111111-1111-4111-8111-111111111111.pdf"
const bytes = Buffer.from("%PDF-1.4 saved supplier original")
const attachment = {
	attachmentKey: key,
	attachmentUrl: "https://untrusted.invalid/never-fetch-this",
	fileName: 'Supplier "invoice.pdf',
	contentType: "application/pdf",
	size: bytes.length,
}

function fixture() {
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: "actor-a", companyId: "company-a" } as never)
	const books = {
		getPurchasesBookInvoiceAttachment: jest.fn().mockResolvedValue({
			companyId: "company-a",
			attachment,
		}),
	}
	const storage = { getFile: jest.fn().mockResolvedValue(bytes), uploadBuffer: jest.fn() }
	const access = { authorize: jest.fn().mockResolvedValue({}) }
	const controller = new PurchasesBookInvoiceController(
		books as never,
		storage as never,
		access as never
	)
	return { books, storage, access, controller }
}

afterEach(() => {
	jest.clearAllMocks()
	jest.restoreAllMocks()
})

it("registers Purchases Book-only, read-only, uncached attachment endpoints", () => {
	expect(Reflect.getMetadata(PATH_METADATA, PurchasesBookInvoiceController)).toBe(
		"looseleaf-books/purchases/source-documents"
	)
	for (const [name, path] of [
		["metadata", ":id/supplier-invoice"],
		["content", ":id/supplier-invoice/content"],
	] as const) {
		const handler = PurchasesBookInvoiceController.prototype[name]
		expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path)
		expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET)
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
			routes: ["/accounting/purchases-book-journal"],
		})
		expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toContainEqual({
			name: "Cache-Control",
			value: "private, no-store",
		})
	}
	expect(
		Reflect.getMetadata(HEADERS_METADATA, PurchasesBookInvoiceController.prototype.content)
	).toContainEqual({ name: "X-Content-Type-Options", value: "nosniff" })
})

it.each([
	"/accounting/purchases-book-journal",
	"/accounting/accounts-payable",
	"/accounting/sales-book-journal",
	"/accounting/cash-receipts-journal",
])("enforces the actual Purchases Book page grant for %s readers", async grant => {
	jest.mocked(createDBClient).mockReturnValue({
		select: () => ({
			from: () => ({ where: jest.fn().mockResolvedValue([{ routePath: grant }]) }),
		}),
	} as never)
	for (const name of ["metadata", "content"] as const) {
		const access = assertActionPageAccess(
			{ id: "actor-a", companyId: "company-a", role: "viewer", isAdmin: false } as never,
			Reflect.getMetadata(REQUIRED_PAGE_ACCESS, PurchasesBookInvoiceController.prototype[name]),
			{}
		)
		if (grant === "/accounting/purchases-book-journal")
			await expect(access).resolves.toBeUndefined()
		else await expect(access).rejects.toThrow(ForbiddenException)
	}
})

it("returns verified attachment metadata without exposing storage keys or URLs", async () => {
	const { controller, books, storage, access } = fixture()
	await expect(controller.metadata(session, 7)).resolves.toEqual({
		attachment: {
			fileName: "Supplier__invoice.pdf",
			contentType: "application/pdf",
			size: bytes.length,
			isSample: false,
		},
	})
	expect(books.getPurchasesBookInvoiceAttachment).toHaveBeenCalledWith(7, "actor-a")
	expect(access.authorize).toHaveBeenCalledWith(key, "actor-a")
	expect(storage.getFile).toHaveBeenCalledWith(key, 5 * 1024 * 1024)
	expect(storage.uploadBuffer).not.toHaveBeenCalled()
})

it("streams the exact saved original with detected MIME and a sanitized filename", async () => {
	const { controller } = fixture()
	const file = await controller.content(session, 7)
	expect(file.getHeaders()).toMatchObject({
		type: "application/pdf",
		disposition: 'attachment; filename="Supplier__invoice.pdf"',
		length: bytes.length,
	})
	const chunks = []
	for await (const chunk of file.getStream()) chunks.push(chunk)
	expect(Buffer.concat(chunks)).toEqual(bytes)
})

it("reports no upload separately from an unavailable supplier invoice", async () => {
	const { controller, books, storage } = fixture()
	books.getPurchasesBookInvoiceAttachment.mockResolvedValue({
		companyId: "company-a",
		attachment: null,
	} as never)
	await expect(controller.metadata(session, 7)).resolves.toEqual({ attachment: null })
	await expect(controller.content(session, 7)).rejects.toThrow(NotFoundException)
	books.getPurchasesBookInvoiceAttachment.mockRejectedValue(
		new NotFoundException("No linked supplier invoice")
	)
	await expect(controller.metadata(session, 7)).rejects.toThrow(NotFoundException)
	expect(storage.getFile).not.toHaveBeenCalled()
})

it("rejects a foreign or ineligible journal source before touching files", async () => {
	const { controller, books, storage, access } = fixture()
	books.getPurchasesBookInvoiceAttachment.mockResolvedValue({ companyId: "company-b", attachment })
	await expect(controller.content(session, 7)).rejects.toThrow(ForbiddenException)
	books.getPurchasesBookInvoiceAttachment.mockRejectedValue(new NotFoundException())
	await expect(controller.content(session, 7)).rejects.toThrow(NotFoundException)
	expect(access.authorize).not.toHaveBeenCalled()
	expect(storage.getFile).not.toHaveBeenCalled()
})

it("requires a current actor before source or file lookup", async () => {
	const { controller, books, storage } = fixture()
	jest.mocked(requireCompanyActor).mockRejectedValue(new ForbiddenException())
	await expect(controller.content(session, 7)).rejects.toThrow(ForbiddenException)
	expect(books.getPurchasesBookInvoiceAttachment).not.toHaveBeenCalled()
	expect(storage.getFile).not.toHaveBeenCalled()
})

it.each([
	key.replace("company-a", "company-b"),
	key.replace("supplier-invoices", "profile"),
	"../../private.pdf",
	"https://remote.invalid/invoice.pdf",
])("rejects an injected foreign or non-supplier key %s", async attachmentKey => {
	const { controller, books, storage, access } = fixture()
	books.getPurchasesBookInvoiceAttachment.mockResolvedValue({
		companyId: "company-a",
		attachment: { ...attachment, attachmentKey },
	})
	await expect(controller.content(session, 7)).rejects.toThrow(ForbiddenException)
	expect(access.authorize).not.toHaveBeenCalled()
	expect(storage.getFile).not.toHaveBeenCalled()
})

it("retains legacy storage authorization and refuses ambiguous cross-company legacy references", async () => {
	const { controller, books, storage, access } = fixture()
	books.getPurchasesBookInvoiceAttachment.mockResolvedValue({
		companyId: "company-a",
		attachment: {
			...attachment,
			attachmentKey: "supplier-invoices/legacy.pdf",
			contentType: null,
			size: null,
		},
	} as never)
	await expect(controller.metadata(session, 7)).resolves.toMatchObject({
		attachment: { contentType: "application/pdf", size: bytes.length },
	})
	expect(access.authorize).toHaveBeenCalledWith("supplier-invoices/legacy.pdf", "actor-a")
	storage.getFile.mockClear()
	access.authorize.mockRejectedValue(new ForbiddenException())
	await expect(controller.content(session, 7)).rejects.toThrow(ForbiddenException)
	expect(storage.getFile).not.toHaveBeenCalled()
})

it.each([
	{ body: Buffer.from("<svg>untrusted upload</svg>"), type: "image/svg+xml" },
	{ body: Buffer.from("<html>not an invoice</html>"), type: "text/html" },
	{ body: Buffer.from("%PDF-1.4 /JavaScript active"), type: "application/pdf" },
])("refuses unsupported or active uploaded content: $type", async ({ body, type }) => {
	const { controller, books, storage } = fixture()
	storage.getFile.mockResolvedValue(body)
	books.getPurchasesBookInvoiceAttachment.mockResolvedValue({
		companyId: "company-a",
		attachment: { ...attachment, contentType: type, size: body.length },
	})
	await expect(controller.content(session, 7)).rejects.toThrow()
})

it.each([{ contentType: "image/png" }, { size: bytes.length + 1 }])(
	"refuses stored MIME and size mismatches: %j",
	async changes => {
		const { controller, books } = fixture()
		books.getPurchasesBookInvoiceAttachment.mockResolvedValue({
			companyId: "company-a",
			attachment: { ...attachment, ...changes },
		})
		await expect(controller.content(session, 7)).rejects.toThrow(ServiceUnavailableException)
	}
)

it("preserves exact TIFF originals without converting the file", async () => {
	const { controller, books, storage } = fixture()
	const tiff = Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0])
	storage.getFile.mockResolvedValue(tiff)
	books.getPurchasesBookInvoiceAttachment.mockResolvedValue({
		companyId: "company-a",
		attachment: {
			...attachment,
			fileName: "scan.tif",
			contentType: "image/tiff",
			size: tiff.length,
		},
	})
	expect((await controller.content(session, 7)).getHeaders()).toMatchObject({
		type: "image/tiff",
		disposition: 'attachment; filename="scan.tif"',
		length: tiff.length,
	})
})

it("distinguishes a missing saved object from transient storage failure", async () => {
	const { controller, storage } = fixture()
	storage.getFile.mockRejectedValueOnce(Object.assign(new Error(), { code: "ENOENT" }))
	await expect(controller.content(session, 7)).rejects.toThrow(NotFoundException)
	storage.getFile.mockRejectedValueOnce(new Error("offline"))
	await expect(controller.content(session, 7)).rejects.toThrow(ServiceUnavailableException)
})

it("serves only the exact packaged sample for a known persisted seed reference", async () => {
	const { controller, books, storage, access } = fixture()
	books.getPurchasesBookInvoiceAttachment.mockResolvedValue({
		companyId: "company-a",
		attachment: {
			...attachment,
			attachmentKey: "seed/supplier-invoices/APX-2026-1001.svg",
			attachmentUrl: "/sample-supplier-invoice.svg",
			contentType: "image/svg+xml",
			size: 4821,
		},
	})
	const metadata = await controller.metadata(session, 7)
	expect(metadata).toEqual({
		attachment: {
			fileName: "sample-supplier-invoice.svg",
			contentType: "image/svg+xml",
			size: expect.any(Number),
			isSample: true,
		},
	})
	expect((await controller.content(session, 7)).getHeaders().type).toBe("image/svg+xml")
	expect(storage.getFile).not.toHaveBeenCalled()
	expect(access.authorize).not.toHaveBeenCalled()
})

it.each([
	{ attachmentKey: "seed/supplier-invoices/arbitrary.svg" },
	{ attachmentUrl: "https://remote.invalid/sample.svg" },
	{ contentType: "image/png" },
])("does not fetch arbitrary seed paths, URLs, or MIME types: %j", async changes => {
	const { controller, books, storage } = fixture()
	books.getPurchasesBookInvoiceAttachment.mockResolvedValue({
		companyId: "company-a",
		attachment: {
			...attachment,
			attachmentKey: "seed/supplier-invoices/APX-2026-1001.svg",
			attachmentUrl: "/sample-supplier-invoice.svg",
			contentType: "image/svg+xml",
			...changes,
		},
	})
	await expect(controller.content(session, 7)).rejects.toThrow(ForbiddenException)
	expect(storage.getFile).not.toHaveBeenCalled()
})

it("rejects tampered packaged sample bytes", async () => {
	const { controller, books } = fixture()
	books.getPurchasesBookInvoiceAttachment.mockResolvedValue({
		companyId: "company-a",
		attachment: {
			...attachment,
			attachmentKey: "seed/supplier-invoices/APX-2026-1001.svg",
			attachmentUrl: "/sample-supplier-invoice.svg",
			contentType: "image/svg+xml",
		},
	})
	jest.spyOn(fs, "readFile").mockResolvedValueOnce(Buffer.from("<svg>changed</svg>"))
	await expect(controller.content(session, 7)).rejects.toThrow(ServiceUnavailableException)
})

it("packages the pinned static sample at the same relative assets path used after compilation", async () => {
	const sample = await fs.readFile(
		resolve(__dirname, "../../../assets/sample-supplier-invoice.svg")
	)
	expect(createHash("sha256").update(sample).digest("hex")).toBe(
		"d20454ff4c76e1f991f2a09f2d14dc7fcf3988b3f13d45e5156826c6bdffee72"
	)
	const nest = JSON.parse(
		await fs.readFile(resolve(__dirname, "../../../../nest-cli.json"), "utf8")
	)
	expect(nest.compilerOptions.assets).toContain("assets/**/*")
	expect(
		resolve(
			"/service/dist/modules/v1/looseleaf-books",
			"../../../assets/sample-supplier-invoice.svg"
		)
	).toBe(resolve("/service/dist/assets/sample-supplier-invoice.svg"))
})
