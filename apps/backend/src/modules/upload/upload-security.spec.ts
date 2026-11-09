import { BadRequestException } from "@nestjs/common"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { StorageAccessService } from "./storage-access.service"
import {
	assertCompanyStorageKey,
	MAX_GENERATED_INVOICE_PDF_BYTES,
	MAX_UPLOAD_BYTES,
	maxStoredFileBytes,
	UploadBudget,
	validateUpload,
} from "./upload-policy"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	requireHomeActor: jest.fn(),
}))

const keyA = "companies/company-a/supplier-invoices/11111111-1111-4111-8111-111111111111.pdf"
const keyB = "companies/company-b/supplier-invoices/22222222-2222-4222-8222-222222222222.pdf"
const proofKey = keyA.replace("supplier-invoices", "payment-proofs")

it("allows larger generated PDFs only under the exact immutable document-key layout", () => {
	const id = "11111111-1111-4111-8111-111111111111"
	for (const kind of ["invoice", "payment-receipt", "refund-receipt"])
		expect(maxStoredFileBytes(`documents/company-a/42/${kind}/${id}.pdf`)).toBe(
			MAX_GENERATED_INVOICE_PDF_BYTES
		)
	for (const key of [
		`documents/company-a/42/other/${id}.pdf`,
		`documents/company-a/0/invoice/${id}.pdf`,
		`documents/company-a/42/invoice/not-a-uuid.pdf`,
		keyA,
	])
		expect(maxStoredFileBytes(key)).toBe(MAX_UPLOAD_BYTES)
})
function file(buffer: Buffer, mimetype: string) {
	return {
		buffer,
		mimetype,
		size: buffer.length,
		originalname: "../../arbitrary.html",
	} as Express.Multer.File
}

describe("upload resource and content policy", () => {
	it("accepts actual supported bytes and rejects MIME-only or active content claims", () => {
		const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
		expect(validateUpload(file(png, "image/png"), "profile").extension).toBe("png")
		expect(() =>
			validateUpload(file(Buffer.from("<html><script>1</script>"), "image/png"), "profile")
		).toThrow()
		expect(() => validateUpload(file(png, "application/pdf"), "supplier-invoices")).toThrow()
		expect(() =>
			validateUpload(
				file(Buffer.from("%PDF-1.4 /OpenAction /JS(x)"), "application/pdf"),
				"supplier-invoices"
			)
		).toThrow()
		expect(() =>
			validateUpload(file(Buffer.from("%PDF-1.4"), "application/pdf"), "profile")
		).toThrow()
	})
	it("retains classic TIFF supplier originals while refusing TIFF branding or MIME-only claims", () => {
		for (const header of [
			[0x49, 0x49, 0x2a, 0, 8, 0, 0, 0],
			[0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8],
		]) {
			const original = file(Buffer.from(header), "image/tiff")
			expect(validateUpload(original, "supplier-invoices").extension).toBe("tif")
			expect(() => validateUpload(original, "profile")).toThrow()
			expect(() => validateUpload(original, "receipt-template-logos")).toThrow()
			expect(() => validateUpload(original, "signatures")).toThrow()
		}
		expect(() =>
			validateUpload(file(Buffer.from("not a TIFF"), "image/tiff"), "supplier-invoices")
		).toThrow()
		const tiffKey = keyA.replace(/\.pdf$/, ".tif")
		expect(assertCompanyStorageKey(tiffKey, "company-a")).toBe(tiffKey)
		expect(() =>
			assertCompanyStorageKey(tiffKey.replace("supplier-invoices", "profile"), "company-a")
		).toThrow()
	})
	it("bounds actual bytes even if a caller lies about size", () => {
		const large = file(Buffer.alloc(MAX_UPLOAD_BYTES + 1), "image/png")
		large.size = 1
		expect(() => validateUpload(large, "profile")).toThrow()
		expect(() => validateUpload(undefined, "profile")).toThrow(BadRequestException)
	})
	it("accepts a passive PDF for supplier certificates while excluding TIFF and active PDF content", () => {
		expect(
			validateUpload(
				file(Buffer.from("%PDF-1.4 certificate"), "application/pdf"),
				"supplier-documents"
			).extension
		).toBe("pdf")
		for (const original of [
			file(Buffer.from("%PDF-1.4 /JavaScript 1 0 R"), "application/pdf"),
			file(Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0]), "image/tiff"),
		])
			expect(() => validateUpload(original, "supplier-documents")).toThrow()
	})
	it("accepts original payment evidence bytes while retaining the ordinary 5 MB upload limit", () => {
		for (const [bytes, mime, extension] of [
			[Buffer.from("%PDF-1.4 transfer confirmation"), "application/pdf", "pdf"],
			[Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0]), "image/tiff", "tif"],
			[Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), "image/png", "png"],
		] as const)
			expect(validateUpload(file(bytes, mime), "payment-proofs").extension).toBe(extension)
		expect(maxStoredFileBytes(proofKey)).toBe(MAX_UPLOAD_BYTES)
		expect(() =>
			validateUpload(
				file(Buffer.from("%PDF-1.4 /Launch 1 0 R"), "application/pdf"),
				"payment-proofs"
			)
		).toThrow()
		expect(() =>
			validateUpload(file(Buffer.from("not a receipt"), "image/png"), "payment-proofs")
		).toThrow()
		expect(() =>
			validateUpload(file(Buffer.alloc(MAX_UPLOAD_BYTES + 1), "image/png"), "payment-proofs")
		).toThrow()
	})
	it("accepts only exact company payment-proof keys without opening adjacent folders or nested paths", () => {
		expect(assertCompanyStorageKey(proofKey, "company-a")).toBe(proofKey)
		for (const invalid of [
			proofKey.replace("company-a", "company-a2"),
			proofKey.replace("company-a", "company-b"),
			proofKey.replace("payment-proofs/", "payment-proofs-old/"),
			proofKey.replace("payment-proofs/", "payment-proofs/nested/"),
			proofKey.replace("payment-proofs/", "payment-proofs/../"),
			`${proofKey}%2f..`,
			`${proofKey}?download=1`,
		])
			expect(() => assertCompanyStorageKey(invalid, "company-a")).toThrow()
	})
	it.each([
		keyB,
		"companies/company-a2/supplier-invoices/11111111-1111-4111-8111-111111111111.pdf",
		`${keyA}/../x`,
		`${keyA}%2f..`,
		"profile/secret.png",
		"",
	])("denies foreign or ambiguous keys: %s", key => {
		expect(() => assertCompanyStorageKey(key, "company-a")).toThrow()
	})
	it("uses exact company namespace boundaries", () => {
		expect(assertCompanyStorageKey(keyA, "company-a")).toBe(keyA)
	})
	it("keeps signatures private even from another member of the same company", () => {
		const signature =
			"companies/company-a/users/user-a/signatures/11111111-1111-4111-8111-111111111111.png"
		expect(() => assertCompanyStorageKey(signature, "company-a", "user-b")).toThrow()
		expect(assertCompanyStorageKey(signature, "company-a", "user-a")).toBe(signature)
	})
	it("limits repeat uploads independently per company and expires budgets", () => {
		const budget = new UploadBudget()
		for (let i = 0; i < 20; i++) budget.consume("company-a", 1, 1000)
		expect(() => budget.consume("company-a", 1, 1000)).toThrow()
		expect(() => budget.consume("company-b", 1, 1000)).not.toThrow()
		expect(() => budget.consume("company-a", 1, 61000)).not.toThrow()
	})
})

describe("stored object ownership", () => {
	beforeEach(() =>
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ id: "user-a", companyId: "company-a" } as never)
	)
	function setup(references: Array<{ companyId: string | null }> = []) {
		const access = new StorageAccessService()
		const where = jest.fn().mockResolvedValue(references)
		Object.defineProperty(access, "db", { value: { select: () => ({ from: () => ({ where }) }) } })
		return { access, where }
	}
	it("denies a known foreign key for reads and deletes before any storage access", async () => {
		const { access, where } = setup()
		await expect(access.authorize(keyB, "user-a")).rejects.toThrow()
		await expect(access.authorize(keyB, "user-a", "delete")).rejects.toThrow()
		expect(where).not.toHaveBeenCalled()
	})
	it("authorizes current company keys without relying on request-supplied ownership", async () => {
		const { access } = setup()
		await expect(access.authorize(keyA, "user-a")).resolves.toMatchObject({
			companyId: "company-a",
		})
	})
	it("retains supplier originals before and after linking without changing profile deletion", async () => {
		const { access, where } = setup()
		await expect(access.authorize(keyA, "user-a", "delete")).rejects.toThrow(/retained/)
		await expect(access.authorize(keyA, "user-a")).resolves.toMatchObject({
			companyId: "company-a",
		})
		await expect(
			access.authorize(
				keyA.replace("supplier-invoices", "profile").replace(/\.pdf$/, ".png"),
				"user-a",
				"delete"
			)
		).resolves.toMatchObject({ companyId: "company-a" })
		expect(where).not.toHaveBeenCalled()
	})
	it("retains payment proofs and requires record-scoped reads even for members of their company", async () => {
		const { access, where } = setup()
		await expect(access.authorize(proofKey, "user-a")).rejects.toThrow(/payment records/)
		await expect(access.authorize(proofKey, "user-a", "delete")).rejects.toThrow(/payment records/)
		await expect(
			access.authorize(proofKey.replace("company-a", "company-b"), "user-a")
		).rejects.toThrow()
		expect(where).not.toHaveBeenCalled()
	})
	it("authorizes supplier certificate reads for their company and retains original certificate files", async () => {
		const { access } = setup()
		const key = keyA.replace("supplier-invoices", "supplier-documents")
		await expect(access.authorize(key, "user-a")).resolves.toMatchObject({ companyId: "company-a" })
		await expect(access.authorize(key, "user-a", "delete")).rejects.toThrow(/retained/)
		await expect(
			access.authorize(key.replace("company-a", "company-b"), "user-a")
		).rejects.toThrow()
	})
	it.each(
		[
			[],
			[{ companyId: "company-b" }],
			[{ companyId: "company-a" }, { companyId: "company-b" }],
			[{ companyId: null }],
		].map(references => ({ references }))
	)("rejects unowned, foreign or ambiguous legacy links", async ({ references }) => {
		const { access } = setup(references)
		await expect(access.authorize("supplier-invoices/old.pdf", "user-a")).rejects.toThrow()
	})
	it("permits a uniquely owned legacy invoice read, never a legacy delete", async () => {
		const { access } = setup([{ companyId: "company-a" }])
		await expect(access.authorize("supplier-invoices/old.pdf", "user-a")).resolves.toMatchObject({
			companyId: "company-a",
		})
		await expect(
			access.authorize("supplier-invoices/old.pdf", "user-a", "delete")
		).rejects.toThrow()
	})
	it("reads only persisted own-company generated invoice PDFs and prevents deletion", async () => {
		const key = "invoices/company-a/42/service-invoice.pdf"
		const { access } = setup([{ companyId: "company-a" }])
		await expect(access.authorize(key, "user-a")).resolves.toMatchObject({ companyId: "company-a" })
		await expect(access.authorize(key, "user-a", "delete")).rejects.toThrow()
		await expect(
			access.authorize("invoices/company-b/42/service-invoice.pdf", "user-a")
		).rejects.toThrow()
		await expect(setup().access.authorize(key, "user-a")).rejects.toThrow()
		await expect(
			setup([{ companyId: "company-b" }]).access.authorize(key, "user-a")
		).rejects.toThrow()
	})
})
