import {
	isPlatformAdministrator,
	requireCompanyActor,
	requireHomeActor,
} from "@/common/security/actor-policy"

import { StorageAccessService } from "./storage-access.service"
import { UploadController } from "./upload.controller"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	isPlatformAdministrator: jest.fn(),
	requireHomeActor: jest.fn(),
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => {} }))
jest.mock("../s3/s3.service", () => ({ S3Service: class {} }))
const session = { user: { id: "user-a" } } as any
const foreign = "companies/company-b/profile/22222222-2222-4222-8222-222222222222.png"

function setup() {
	jest.mocked(requireHomeActor).mockResolvedValue({ id: "user-a", companyId: "company-a" } as never)
	jest.mocked(isPlatformAdministrator).mockReturnValue(false)
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: "user-a", companyId: "company-a" } as never)
	const storage = {
		uploadFile: jest.fn().mockResolvedValue({
			key: "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png",
			url: "https://storage.example/key",
		}),
		getPresignedDownloadUrl: jest.fn(),
		getFile: jest.fn(),
		getPresignedUploadUrl: jest.fn(),
		listFiles: jest.fn(),
		deleteFile: jest.fn(),
	}
	const controller = new UploadController(storage as never, new StorageAccessService())
	return { controller, storage }
}

describe("upload HTTP operations", () => {
	it("keeps personal signature uploads and reads in the staff home company while a client is selected", async () => {
		const { controller, storage } = setup()
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ id: "user-a", companyId: "client-a" } as never)
		jest.mocked(requireHomeActor).mockResolvedValue({ id: "user-a", companyId: "firm" } as never)
		const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
		const file = { mimetype: "image/png", buffer: bytes, size: bytes.length } as Express.Multer.File
		const key = "companies/firm/users/user-a/signatures/11111111-1111-4111-8111-111111111111.png"
		storage.uploadFile.mockResolvedValue({ key })
		await controller.uploadSingle(session, file, "signatures")
		expect(storage.uploadFile).toHaveBeenCalledWith(file, "companies/firm/users/user-a/signatures")
		await expect(new StorageAccessService().authorize(key, "user-a")).resolves.toMatchObject({
			companyId: "firm",
		})
		await expect(
			new StorageAccessService().authorize(
				key.replace("companies/firm/", "companies/client-a/"),
				"user-a"
			)
		).rejects.toThrow()
	})
	it("blocks known foreign keys from download and deletion before asking storage", async () => {
		const { controller, storage } = setup()
		await expect(controller.getPresignedDownloadUrl(session, foreign)).rejects.toThrow()
		await expect(controller.downloadContent(session, foreign)).rejects.toThrow()
		await expect(controller.deleteFile(session, foreign)).rejects.toThrow()
		expect(storage.getPresignedDownloadUrl).not.toHaveBeenCalled()
		expect(storage.getFile).not.toHaveBeenCalled()
		expect(storage.deleteFile).not.toHaveBeenCalled()
	})
	it("streams authorized bytes with their actual type and reports missing objects as 404", async () => {
		const { controller, storage } = setup()
		const key = "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png"
		const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
		storage.getFile.mockResolvedValue(bytes)
		const result = await controller.downloadContent(session, key)
		expect(result.getHeaders()).toMatchObject({ type: "image/png", length: bytes.length })
		storage.getFile.mockRejectedValue(Object.assign(new Error("missing"), { code: "ENOENT" }))
		await expect(controller.downloadContent(session, key)).rejects.toMatchObject({ status: 404 })
		storage.getFile.mockResolvedValue(Buffer.from("<script>active</script>"))
		await expect(controller.downloadContent(session, key)).rejects.toMatchObject({ status: 400 })
	})
	it("keeps original TIFF bytes as a supplier attachment and serves a downloadable file", async () => {
		const { controller, storage } = setup()
		const key = "companies/company-a/supplier-invoices/11111111-1111-4111-8111-111111111111.tif"
		const bytes = Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0])
		const original = {
			mimetype: "image/tiff",
			buffer: bytes,
			size: bytes.length,
		} as Express.Multer.File
		storage.uploadFile.mockResolvedValue({ key, url: "https://storage.example/key" })
		const uploaded = await controller.uploadSingle(session, original, "supplier-invoices")
		expect(storage.uploadFile).toHaveBeenCalledWith(
			original,
			"companies/company-a/supplier-invoices"
		)
		expect(uploaded.url).toBe(`/upload/file?key=${encodeURIComponent(key)}`)
		storage.getFile.mockResolvedValue(bytes)
		const downloaded = await controller.downloadContent(session, key)
		expect(downloaded.getHeaders()).toMatchObject({
			type: "image/tiff",
			length: bytes.length,
			disposition: 'attachment; filename="document.tif"',
		})
		await expect(controller.deleteFile(session, key)).rejects.toThrow(/retained/)
		expect(storage.deleteFile).not.toHaveBeenCalled()
	})
	it.each(["", "profile/", "companies/company-b/profile/", "companies/company-a/"])(
		"rejects unscoped listing: %s",
		async prefix => {
			const { controller, storage } = setup()
			await expect(controller.listFiles(session, prefix)).rejects.toThrow()
			expect(storage.listFiles).not.toHaveBeenCalled()
		}
	)
	it("does not issue direct PUT URLs that evade server validation", async () => {
		const { controller, storage } = setup()
		await expect(controller.getPresignedUploadUrl()).rejects.toThrow("validated multipart")
		expect(storage.getPresignedUploadUrl).not.toHaveBeenCalled()
	})
	it("validates all file bytes before any object write", async () => {
		const { controller, storage } = setup()
		const invalid = {
			mimetype: "image/png",
			buffer: Buffer.from("<script>x</script>"),
			size: 18,
		} as Express.Multer.File
		await expect(controller.uploadSingle(session, invalid, "profile")).rejects.toThrow()
		expect(storage.uploadFile).not.toHaveBeenCalled()
	})
	it("derives the destination and stable protected URL from the authenticated company", async () => {
		const { controller, storage } = setup()
		const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
		const valid = {
			mimetype: "image/png",
			buffer: bytes,
			size: bytes.length,
		} as Express.Multer.File
		const result = await controller.uploadSingle(session, valid, "profile")
		expect(storage.uploadFile).toHaveBeenCalledWith(valid, "companies/company-a/profile")
		expect(result.url).toBe(`/upload/file?key=${encodeURIComponent(result.key)}`)
		expect(isPlatformAdministrator).not.toHaveBeenCalled()
	})
	it("allows a home platform administrator to upload historical payment evidence", async () => {
		const { controller, storage } = setup()
		const key = "companies/company-a/payment-proofs/11111111-1111-4111-8111-111111111111.pdf"
		const bytes = Buffer.from("%PDF-1.4 transfer confirmation")
		const original = {
			buffer: bytes,
			size: bytes.length,
			mimetype: "application/pdf",
		} as Express.Multer.File
		storage.uploadFile.mockResolvedValue({ key, url: "https://storage.example/key" })
		jest.mocked(isPlatformAdministrator).mockReturnValue(true)
		const result = await controller.uploadSingle(session, original, "payment-proofs")
		expect(isPlatformAdministrator).toHaveBeenCalledWith("user-a")
		expect(storage.uploadFile).toHaveBeenCalledWith(original, "companies/company-a/payment-proofs")
		expect(result.url).toBe(`/upload/file?key=${encodeURIComponent(key)}`)
	})
	it("denies single and batch payment proof uploads to ordinary company users", async () => {
		for (const operation of ["single", "multiple"]) {
			const { controller, storage } = setup()
			const bytes = Buffer.from("%PDF-1.4 transfer confirmation")
			const original = {
				buffer: bytes,
				size: bytes.length,
				mimetype: "application/pdf",
			} as Express.Multer.File
			const request =
				operation === "single"
					? controller.uploadSingle(session, original, "payment-proofs")
					: controller.uploadMultiple(session, [original], "payment-proofs")
			await expect(request).rejects.toMatchObject({ status: 403 })
			expect(storage.uploadFile).not.toHaveBeenCalled()
		}
	})
	it("denies a home platform administrator's payment proof upload in a client workspace", async () => {
		const { controller, storage } = setup()
		jest.mocked(isPlatformAdministrator).mockReturnValue(true)
		jest.mocked(requireCompanyActor).mockResolvedValue({
			id: "user-a",
			companyId: "client-a",
			isClientWorkspace: true,
		} as never)
		const bytes = Buffer.from("%PDF-1.4 transfer confirmation")
		const file = {
			buffer: bytes,
			size: bytes.length,
			mimetype: "application/pdf",
		} as Express.Multer.File
		await expect(controller.uploadSingle(session, file, "payment-proofs")).rejects.toMatchObject({
			status: 403,
		})
		expect(storage.uploadFile).not.toHaveBeenCalled()
	})
	it("validates every proof in a batch before writing the first object", async () => {
		const { controller, storage } = setup()
		jest.mocked(isPlatformAdministrator).mockReturnValue(true)
		const pdf = Buffer.from("%PDF-1.4 transfer confirmation")
		const unsupported = Buffer.from("<script>fake proof</script>")
		await expect(
			controller.uploadMultiple(
				session,
				[
					{ buffer: pdf, size: pdf.length, mimetype: "application/pdf" } as Express.Multer.File,
					{
						buffer: unsupported,
						size: unsupported.length,
						mimetype: "application/pdf",
					} as Express.Multer.File,
				],
				"payment-proofs"
			)
		).rejects.toThrow()
		expect(isPlatformAdministrator).toHaveBeenCalledWith("user-a")
		expect(storage.uploadFile).not.toHaveBeenCalled()
	})
	it("blocks generic payment-proof reads, presigned URLs, listing and deletion before storage access", async () => {
		const { controller, storage } = setup()
		const key = "companies/company-a/payment-proofs/11111111-1111-4111-8111-111111111111.pdf"
		await expect(controller.getPresignedDownloadUrl(session, key)).rejects.toMatchObject({
			status: 403,
		})
		await expect(controller.getPresignedDownloadUrlByQuery(session, key)).rejects.toMatchObject({
			status: 403,
		})
		await expect(controller.downloadContent(session, key)).rejects.toMatchObject({ status: 403 })
		await expect(controller.deleteFile(session, key)).rejects.toMatchObject({ status: 403 })
		await expect(
			controller.listFiles(session, "companies/company-a/payment-proofs/")
		).rejects.toMatchObject({ status: 403 })
		expect(storage.getPresignedDownloadUrl).not.toHaveBeenCalled()
		expect(storage.getFile).not.toHaveBeenCalled()
		expect(storage.deleteFile).not.toHaveBeenCalled()
		expect(storage.listFiles).not.toHaveBeenCalled()
	})
})
