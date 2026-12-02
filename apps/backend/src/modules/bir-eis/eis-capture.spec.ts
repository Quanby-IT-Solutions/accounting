import { capturePostedInvoiceForEis } from "./eis-capture"
import { enqueueEisSubmission } from "./eis-repository"

// Test-only module replacement exercises retained legacy mechanics, not standalone approval.
jest.mock("./eis-standalone-policy", () => ({ isStandaloneEisAuthorized: () => true }))
jest.mock("./eis-repository", () => ({ enqueueEisSubmission: jest.fn() }))
const source = {
	invoice: { id: 25, companyId: "company-a", documentNo: "000025" },
	seller: { registeredName: "Original Seller" },
	buyer: { name: "Original Buyer" },
}
beforeEach(() => jest.clearAllMocks())
it("captures source facts and queues using the same transaction without transmitting or exposing internal cost facts", async () => {
	const tx = { execute: jest.fn().mockResolvedValue({ rows: [source] }) }
	;(enqueueEisSubmission as jest.Mock).mockResolvedValue("queued-id")
	const line = {
		lineNo: 1,
		description: "Test item",
		quantity: "1.0000",
		unit: "EA",
		taxType: "vatable",
		revenueAmount: "100.00",
		outputVatAmount: "12.00",
		eisNetBase: "100.00",
		eisNetDiscount: "0.00",
		eisTaxSales: "100.00",
		eisDiscountCategory: "regular",
		cogsAmount: "private-cost",
		salesAccountId: 99,
	}
	await expect(capturePostedInvoiceForEis(tx, 25, [line])).resolves.toBe("queued-id")
	expect(enqueueEisSubmission).toHaveBeenCalledWith(
		tx,
		expect.objectContaining({
			companyId: "company-a",
			invoiceId: 25,
			documentNo: "000025",
			snapshot: expect.objectContaining({
				version: 1,
				profile: "cas-v2.1",
				invoice: source.invoice,
				seller: source.seller,
			}),
		})
	)
	const snapshot = (enqueueEisSubmission as jest.Mock).mock.calls[0]![1].snapshot
	expect(snapshot.lines[0]).not.toHaveProperty("cogsAmount")
	expect(snapshot.lines[0]).not.toHaveProperty("salesAccountId")
	expect(snapshot.lines[0].eisNetBase).toBe("100.00")
})
it("does not silently miss an unavailable posted source", async () => {
	const tx = { execute: jest.fn().mockResolvedValue({ rows: [] }) }
	await expect(capturePostedInvoiceForEis(tx, 25, [])).rejects.toThrow("EIS_POSTED_SOURCE_MISSING")
	expect(enqueueEisSubmission).not.toHaveBeenCalled()
})
it("propagates outbox failures to the caller's accounting transaction", async () => {
	const tx = { execute: jest.fn().mockResolvedValue({ rows: [source] }) }
	;(enqueueEisSubmission as jest.Mock).mockRejectedValue(new Error("EIS queue unavailable"))
	await expect(capturePostedInvoiceForEis(tx, 25, [])).rejects.toThrow("EIS queue unavailable")
})
