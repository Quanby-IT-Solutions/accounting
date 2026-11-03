import { BadRequestException, ServiceUnavailableException } from "@nestjs/common"

import { AccountsPayableService } from "./accounts-payable-ap.service"

const key = "companies/company-a/supplier-invoices/11111111-1111-4111-8111-111111111111.pdf"
const pdf = Buffer.from("%PDF-1.4 saved original")
const document = {
	attachmentKey: key,
	attachmentFileName: "supplier-original.pdf",
	attachmentMimeType: "application/pdf",
	attachmentSize: pdf.length,
}
function fixture(bytes: Buffer = pdf) {
	const service = Object.create(AccountsPayableService.prototype) as any
	service.storage = { getFile: jest.fn().mockResolvedValue(bytes) }
	return service
}

describe("purchase invoice original persistence", () => {
	it("confirms actual saved original bytes before linking the purchase record", async () => {
		const service = fixture()
		await expect(service.verifyInvoiceAttachment(document, "company-a")).resolves.toBeUndefined()
		expect(service.storage.getFile).toHaveBeenCalledWith(key, 5 * 1024 * 1024)
	})

	it("preserves the import/no-attachment path but refuses detached or incomplete metadata", async () => {
		const service = fixture()
		await expect(service.verifyInvoiceAttachment({}, "company-a")).resolves.toBeUndefined()
		for (const invalid of [
			{ attachmentFileName: "lost.pdf" },
			{ attachmentSize: 0 },
			{ ...document, attachmentFileName: "" },
			{ ...document, attachmentMimeType: undefined },
			{ ...document, attachmentSize: undefined },
			{ ...document, attachmentSize: 0 },
		])
			await expect(service.verifyInvoiceAttachment(invalid, "company-a")).rejects.toBeInstanceOf(
				BadRequestException
			)
		expect(service.storage.getFile).not.toHaveBeenCalled()
	})

	it("cannot substitute another company's document or a branding object", async () => {
		const service = fixture()
		await expect(
			service.verifyInvoiceAttachment(
				{ ...document, attachmentKey: key.replace("company-a", "company-b") },
				"company-a"
			)
		).rejects.toThrow()
		await expect(
			service.verifyInvoiceAttachment(
				{
					...document,
					attachmentKey: key.replace("supplier-invoices", "profile").replace(/\.pdf$/, ".png"),
				},
				"company-a"
			)
		).rejects.toThrow(/supplier invoice/)
		expect(service.storage.getFile).not.toHaveBeenCalled()
	})

	it("rejects wrong stored bytes, size and MIME instead of creating a broken attachment reference", async () => {
		await expect(
			fixture().verifyInvoiceAttachment(
				{ ...document, attachmentSize: pdf.length - 1 },
				"company-a"
			)
		).rejects.toThrow()
		await expect(
			fixture().verifyInvoiceAttachment(
				{ ...document, attachmentMimeType: "image/png" },
				"company-a"
			)
		).rejects.toThrow()
		await expect(
			fixture(Buffer.from("not a PDF")).verifyInvoiceAttachment(
				{ ...document, attachmentSize: 9 },
				"company-a"
			)
		).rejects.toThrow()
	})

	it("reports a missing original separately from a temporarily unavailable storage provider", async () => {
		const service = fixture()
		service.storage.getFile.mockRejectedValueOnce(Object.assign(new Error(), { name: "NoSuchKey" }))
		await expect(service.verifyInvoiceAttachment(document, "company-a")).rejects.toBeInstanceOf(
			BadRequestException
		)
		service.storage.getFile.mockRejectedValueOnce(new Error("provider unavailable"))
		await expect(service.verifyInvoiceAttachment(document, "company-a")).rejects.toBeInstanceOf(
			ServiceUnavailableException
		)
	})

	it("retains and validates the original TIFF produced by the scan selection", async () => {
		const bytes = Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0])
		const service = fixture(bytes)
		await expect(
			service.verifyInvoiceAttachment(
				{
					...document,
					attachmentKey: key.replace(/\.pdf$/, ".tif"),
					attachmentFileName: "scan.tiff",
					attachmentMimeType: "image/tiff",
					attachmentSize: bytes.length,
				},
				"company-a"
			)
		).resolves.toBeUndefined()
	})
})
