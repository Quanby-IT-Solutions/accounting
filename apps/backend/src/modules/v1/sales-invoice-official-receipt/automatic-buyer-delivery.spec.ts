import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Automatic delivery tests must never connect to a database.")
	}),
}))

it("automatically attempts delivery once when the posted PDF checkpoint is unavailable", async () => {
	const posted = {
		id: 5,
		companyId: "company-a",
		recordOrigin: "system_issued",
		postingStatus: "posted",
		buyerEmail: "buyer@example.test",
	}
	const deliverBuyerCopy = jest.fn(async () => ({ status: "sent", expiresAt: null }))
	const ensurePostedInvoicePdf = jest.fn().mockRejectedValue(new Error("Storage unavailable"))
	const service = Object.assign(Object.create(SalesInvoiceOfficialReceiptService.prototype), {
		db: { transaction: jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false) },
		getInvoiceRow: jest.fn().mockResolvedValue(posted),
		get: jest.fn().mockResolvedValue(posted),
		logger: { warn: jest.fn() },
		deliverBuyerCopy,
		documentArchive: { ensurePostedInvoicePdf },
	}) as SalesInvoiceOfficialReceiptService

	await expect(service.post(posted.id)).resolves.toEqual(posted)
	await expect(service.post(posted.id)).resolves.toEqual(posted)

	expect(ensurePostedInvoicePdf).toHaveBeenCalledWith(posted.companyId, posted.id, undefined)
	expect(deliverBuyerCopy).toHaveBeenCalledTimes(1)
	expect(deliverBuyerCopy).toHaveBeenCalledWith(posted.id, undefined, true)
})
