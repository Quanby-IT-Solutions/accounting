import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () => ({ salesInvoiceLines: {}, salesInvoices: {} }))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))

describe("VAT-exclusive invoice posting", () => {
	it.each([false, true])(
		"preserves vatInclusive=%s and the recorded additional VAT when recalculating stored lines",
		async vatInclusive => {
			const service = new SalesInvoiceOfficialReceiptService(
				{} as never,
				{} as never,
				{ captureInvoice: jest.fn() } as never
			)
			const line = {
				productServiceId: 1,
				unit: "PCS",
				description: "QREDITS",
				quantity: "10.0000",
				unitPrice: "100.00",
				discountAmount: "0.00",
				taxConfigId: 2,
				vatInclusive,
			}
			const query = {
				from: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				orderBy: jest.fn().mockResolvedValue([line]),
				limit: jest.fn().mockReturnThis(),
				for: jest
					.fn()
					.mockResolvedValue([
						{ id: 1, companyId: "company", status: "draft", additionalVat: "12.34" },
					]),
			}
			const tx = {
				// No paper serial or offline number is stored on this invoice.
				execute: jest.fn(async () => ({ rows: [] })),
				select: () => query,
			}
			Object.defineProperty(service, "db", {
				value: {
					transaction: (operation: (tx: unknown) => Promise<unknown>) => operation(tx),
				},
			})
			jest
				.spyOn(service as any, "getInvoiceRow")
				.mockResolvedValue({ id: 1, companyId: "company", status: "draft" })
			jest.spyOn(service, "assertInvoiceScope").mockResolvedValue(undefined)
			jest.spyOn(service as any, "assertPostingPreconditions").mockResolvedValue(undefined)
			const stop = new Error("Stop before database writes")
			const compute = jest.spyOn(service as any, "computeTotals").mockRejectedValue(stop)
			await expect(service.post(1)).rejects.toBe(stop)
			expect(compute).toHaveBeenCalledWith([line], "company", false, true, "12.34", tx)
		}
	)
})
