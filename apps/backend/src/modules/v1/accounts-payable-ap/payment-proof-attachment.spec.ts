import { BadRequestException, ServiceUnavailableException } from "@nestjs/common"

import { AccountsPayableService } from "./accounts-payable-ap.service"

const key = "companies/company-a/payment-proofs/11111111-1111-4111-8111-111111111111.pdf"
const pdf = Buffer.from("%PDF-1.4 payment confirmation")
const proof = {
	proofAttachmentKey: key,
	proofAttachmentFileName: "payment-confirmation.pdf",
	proofAttachmentMimeType: "application/pdf",
	proofAttachmentSize: pdf.length,
}

function fixture(bytes: Buffer = pdf) {
	const service = Object.create(AccountsPayableService.prototype) as any
	service.storage = { getFile: jest.fn().mockResolvedValue(bytes) }
	return service
}

describe("AP payment proof verification", () => {
	it("verifies the saved company-scoped bytes and returns normalized proof metadata", async () => {
		const service = fixture()
		await expect(
			service.verifyPaymentProofAttachment(
				{ ...proof, proofAttachmentFileName: " payment-confirmation.pdf " },
				"company-a"
			)
		).resolves.toEqual(proof)
		expect(service.storage.getFile).toHaveBeenCalledWith(key, 5 * 1024 * 1024)
	})

	it("keeps proof optional while rejecting detached or incomplete metadata", async () => {
		const service = fixture()
		await expect(service.verifyPaymentProofAttachment({}, "company-a")).resolves.toBeNull()
		for (const invalid of [
			{ proofAttachmentFileName: "missing.pdf" },
			{ proofAttachmentSize: 0 },
			{ ...proof, proofAttachmentFileName: " " },
			{ ...proof, proofAttachmentFileName: "bad\nname.pdf" },
			{ ...proof, proofAttachmentMimeType: undefined },
			{ ...proof, proofAttachmentSize: undefined },
			{ ...proof, proofAttachmentSize: 0 },
			{ ...proof, proofAttachmentSize: -1 },
			{ ...proof, proofAttachmentSize: 0.5 },
			{ ...proof, proofAttachmentSize: 5 * 1024 * 1024 + 1 },
		])
			await expect(
				service.verifyPaymentProofAttachment(invalid, "company-a")
			).rejects.toBeInstanceOf(BadRequestException)
		expect(service.storage.getFile).not.toHaveBeenCalled()
	})

	it("refuses another company's proof, other upload purposes, and path tricks before reading storage", async () => {
		const service = fixture()
		for (const proofAttachmentKey of [
			key.replace("company-a", "company-b"),
			key.replace("payment-proofs", "supplier-invoices"),
			key.replace("payment-proofs", "profile").replace(/\.pdf$/, ".png"),
			key.replace("payment-proofs/", "payment-proofs/../"),
			key.replace("payment-proofs/", "payment-proofs/%2e%2e/"),
		])
			await expect(
				service.verifyPaymentProofAttachment({ ...proof, proofAttachmentKey }, "company-a")
			).rejects.toThrow()
		expect(service.storage.getFile).not.toHaveBeenCalled()
	})

	it("rejects unsupported bytes, mismatched size/MIME and active PDF content", async () => {
		await expect(
			fixture().verifyPaymentProofAttachment(
				{ ...proof, proofAttachmentSize: pdf.length - 1 },
				"company-a"
			)
		).rejects.toThrow()
		await expect(
			fixture().verifyPaymentProofAttachment(
				{ ...proof, proofAttachmentMimeType: "image/png" },
				"company-a"
			)
		).rejects.toThrow()
		await expect(
			fixture(Buffer.from("not a PDF")).verifyPaymentProofAttachment(
				{ ...proof, proofAttachmentSize: 9 },
				"company-a"
			)
		).rejects.toThrow()
		const active = Buffer.from("%PDF-1.4 /OpenAction 1 0 R")
		await expect(
			fixture(active).verifyPaymentProofAttachment(
				{ ...proof, proofAttachmentSize: active.length },
				"company-a"
			)
		).rejects.toThrow("Active PDF")
	})

	it("distinguishes a missing proof from a temporary storage failure so the form can retry", async () => {
		const service = fixture()
		service.storage.getFile.mockRejectedValueOnce(Object.assign(new Error(), { name: "NoSuchKey" }))
		await expect(service.verifyPaymentProofAttachment(proof, "company-a")).rejects.toBeInstanceOf(
			BadRequestException
		)
		service.storage.getFile.mockRejectedValueOnce(new Error("provider unavailable"))
		await expect(service.verifyPaymentProofAttachment(proof, "company-a")).rejects.toBeInstanceOf(
			ServiceUnavailableException
		)
	})
})
